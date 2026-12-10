import type { MigrationMeta } from 'drizzle-orm/migrator';
import type { Pool } from 'pg';

import { dropUnreleasedMigrationRows, prepareLegacyStoryGuideBulkRuns, reconcileMigrationLedgerTimestamps } from './migration-ledger-compatibility';

const migrations = [
  { hash: 'first', folderMillis: 100 },
  { hash: 'second', folderMillis: 200 },
] as const satisfies readonly Pick<MigrationMeta, 'folderMillis' | 'hash'>[];

function createPool(tableName: string | null, ledgerRows: Array<{ id: number; hash: string; createdAt: string }> = []) {
  const query = vi.fn((statement: string) => {
    if (statement.includes('to_regclass')) return Promise.resolve({ rows: [{ tableName }] });
    if (statement.includes('SELECT id, hash')) return Promise.resolve({ rows: ledgerRows });
    if (statement.startsWith('UPDATE') || statement.startsWith('DELETE')) return Promise.resolve({ rows: [], rowCount: 1 });
    return Promise.resolve({ rows: [], rowCount: 0 });
  });
  const release = vi.fn();
  const pool = { connect: vi.fn(() => Promise.resolve({ query, release })) } as unknown as Pick<Pool, 'connect'>;
  return { pool, query, release };
}

describe('reconcileMigrationLedgerTimestamps', () => {
  const storyGuidesHash = '040743c9f0a43c2f2fda13780a55d1395c694b4839f193b48d61fd2a385d9924';
  const editionsHash = '0c618adbfba9f624017406a6b266cd8c4d401aba91dd2db816eb287a72059a14';
  const forkMigrations = [
    { hash: editionsHash, folderMillis: 1795337203892 },
    { hash: storyGuidesHash, folderMillis: 1796120000000 },
  ];

  it('keeps the published fork record but exposes the older upstream editions migration', async () => {
    const { pool, query } = createPool('drizzle.__drizzle_migrations', [{ id: 163, hash: storyGuidesHash, createdAt: '1795387151139' }]);
    await reconcileMigrationLedgerTimestamps(pool, forkMigrations);
    expect(query).toHaveBeenCalledWith('UPDATE drizzle.__drizzle_migrations SET created_at = $1 WHERE id = $2 AND hash = $3 AND created_at <> $1', [
      1794947035400,
      163,
      storyGuidesHash,
    ]);
    expect(query.mock.calls.some(([statement]) => statement.startsWith('DELETE'))).toBe(false);
  });

  it('exposes upstream 0171 for both published duplicate fork hashes', async () => {
    const { pool, query } = createPool('drizzle.__drizzle_migrations', [
      { id: 163, hash: storyGuidesHash, createdAt: '1796108648622' },
      { id: 164, hash: editionsHash, createdAt: '1795337203892' },
      { id: 173, hash: storyGuidesHash, createdAt: '1796120000000' },
    ]);
    await expect(reconcileMigrationLedgerTimestamps(pool, forkMigrations)).resolves.toEqual({ repairedRows: 2 });
    expect(query).toHaveBeenCalledWith('UPDATE drizzle.__drizzle_migrations SET created_at = $1 WHERE id = $2 AND hash = $3 AND created_at <> $1', [
      1795921933964,
      163,
      storyGuidesHash,
    ]);
  });

  it('does nothing before Drizzle has created its ledger table', async () => {
    const { pool, query, release } = createPool(null);

    await expect(reconcileMigrationLedgerTimestamps(pool, migrations)).resolves.toEqual({ repairedRows: 0 });
    expect(query).toHaveBeenCalledTimes(4);
    expect(query).toHaveBeenNthCalledWith(1, 'BEGIN');
    expect(query).toHaveBeenLastCalledWith('COMMIT');
    expect(release).toHaveBeenCalledOnce();
  });

  it('repairs timestamps only when an applied migration hash is known and mismatched', async () => {
    const { pool, query } = createPool('drizzle.__drizzle_migrations', [
      { id: 7, hash: 'first', createdAt: '50' },
      { id: 8, hash: 'second', createdAt: '200' },
      { id: 9, hash: 'unknown', createdAt: '25' },
    ]);

    await expect(reconcileMigrationLedgerTimestamps(pool, migrations)).resolves.toEqual({ repairedRows: 1 });
    expect(query).toHaveBeenCalledWith('UPDATE drizzle.__drizzle_migrations SET created_at = $1 WHERE id = $2 AND hash = $3 AND created_at <> $1', [
      100,
      7,
      'first',
    ]);
    expect(query.mock.calls.filter(([statement]) => statement.startsWith('UPDATE'))).toHaveLength(1);
  });

  it('rolls back and releases the client when reconciliation fails', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockRejectedValueOnce(new Error('ledger unavailable'))
      .mockResolvedValueOnce({ rows: [] });
    const release = vi.fn();
    const pool = { connect: vi.fn(() => Promise.resolve({ query, release })) } as unknown as Pick<Pool, 'connect'>;

    await expect(reconcileMigrationLedgerTimestamps(pool, migrations)).rejects.toThrow('ledger unavailable');
    expect(query).toHaveBeenLastCalledWith('ROLLBACK');
    expect(release).toHaveBeenCalledOnce();
  });
});

describe('dropUnreleasedMigrationRows', () => {
  const unreleasedIdentity = '1ec15e36d30f9bf4e79f92cb59eb461e5f76f53f43293d1b08a15253f22f35cf';

  it('drops the unreleased identity record so release migrations recorded before it still run', async () => {
    const { pool, query, release } = createPool('drizzle.__drizzle_migrations');

    await expect(dropUnreleasedMigrationRows(pool, migrations)).resolves.toEqual({ removedRows: 1 });
    expect(query).toHaveBeenCalledWith('DELETE FROM drizzle.__drizzle_migrations WHERE hash = ANY($1::text[])', [[unreleasedIdentity]]);
    expect(query).toHaveBeenLastCalledWith('COMMIT');
    expect(release).toHaveBeenCalledOnce();
  });

  it('does nothing before Drizzle has created its ledger table', async () => {
    const { pool, query } = createPool(null);

    await expect(dropUnreleasedMigrationRows(pool, migrations)).resolves.toEqual({ removedRows: 0 });
    expect(query.mock.calls.some(([statement]) => statement.startsWith('DELETE'))).toBe(false);
  });

  it('keeps a record the current journal owns', async () => {
    const { pool } = createPool('drizzle.__drizzle_migrations');

    await expect(dropUnreleasedMigrationRows(pool, [...migrations, { hash: unreleasedIdentity }])).resolves.toEqual({ removedRows: 0 });
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it('rolls back and releases the client when the drop fails', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockRejectedValueOnce(new Error('ledger unavailable'))
      .mockResolvedValueOnce({ rows: [] });
    const release = vi.fn();
    const pool = { connect: vi.fn(() => Promise.resolve({ query, release })) } as unknown as Pick<Pool, 'connect'>;

    await expect(dropUnreleasedMigrationRows(pool, migrations)).rejects.toThrow('ledger unavailable');
    expect(query).toHaveBeenLastCalledWith('ROLLBACK');
    expect(release).toHaveBeenCalledOnce();
  });
});

describe('prepareLegacyStoryGuideBulkRuns', () => {
  it('maps legacy runs transactionally while retaining the original kind guard', async () => {
    const query = vi.fn((sql: string) => {
      if (sql.includes('to_regclass')) return { rows: [{ tableName: 'bulk_runs' }] };
      if (sql.startsWith('SELECT 1')) return { rows: [{ exists: 1 }] };
      if (sql.includes('pg_get_constraintdef'))
        return { rows: [{ definition: "CHECK ((kind = ANY (ARRAY['book-move', 'book-build-story-guides'])))" }] };
      return { rows: [], rowCount: 2 };
    });
    const release = vi.fn();
    const pool = { connect: vi.fn(() => ({ query, release })) } as unknown as Pick<Pool, 'connect'>;
    await prepareLegacyStoryGuideBulkRuns(pool);
    expect(query).toHaveBeenCalledWith(
      "ALTER TABLE bulk_runs ADD CONSTRAINT bulk_runs_kind_chk CHECK (((kind = ANY (ARRAY['book-move', 'book-build-story-guides']))) OR kind = 'book-story-guide')",
    );
    expect(query).toHaveBeenCalledWith("UPDATE bulk_runs SET kind = 'book-story-guide' WHERE kind = 'book-build-story-guides'");
    expect(query).toHaveBeenLastCalledWith('COMMIT');
    expect(release).toHaveBeenCalledOnce();
  });
  it('does not scan bulk history once the canonical native guard is installed', async () => {
    const query = vi.fn((sql: string) => {
      if (sql.includes('to_regclass')) return { rows: [{ tableName: 'bulk_runs' }] };
      if (sql.includes('pg_get_constraintdef')) return { rows: [{ definition: "CHECK (kind IN ('book-story-guide', 'book-move'))" }] };
      return { rows: [] };
    });
    const pool = { connect: vi.fn(() => ({ query, release: vi.fn() })) } as unknown as Pick<Pool, 'connect'>;
    await prepareLegacyStoryGuideBulkRuns(pool);
    expect(query.mock.calls.some(([sql]) => /FROM bulk_runs|UPDATE bulk_runs|ALTER TABLE bulk_runs/.test(sql))).toBe(false);
  });

  it('rolls back a failed conversion and preserves the original guard', async () => {
    const query = vi.fn((sql: string) => {
      if (sql.includes('to_regclass')) return { rows: [{ tableName: 'bulk_runs' }] };
      if (sql.includes('pg_get_constraintdef')) return { rows: [{ definition: "CHECK (kind = 'book-build-story-guides')" }] };
      if (sql.startsWith('UPDATE')) throw new Error('conversion failed');
      return { rows: [] };
    });
    const release = vi.fn();
    const pool = { connect: vi.fn(() => ({ query, release })) } as unknown as Pick<Pool, 'connect'>;
    await expect(prepareLegacyStoryGuideBulkRuns(pool)).rejects.toThrow('conversion failed');
    expect(query).toHaveBeenLastCalledWith('ROLLBACK');
    expect(release).toHaveBeenCalledOnce();
  });

  it('does nothing on a fresh database', async () => {
    const { pool, query } = createPool(null);
    await prepareLegacyStoryGuideBulkRuns(pool);
    expect(query.mock.calls.some(([sql]) => sql.startsWith('ALTER') || sql.startsWith('UPDATE'))).toBe(false);
  });
});
