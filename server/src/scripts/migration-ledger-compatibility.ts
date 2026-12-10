import type { MigrationMeta } from 'drizzle-orm/migrator';
import type { Pool } from 'pg';

import { sanitizeLogValue } from '../common/utils/log-sanitize.utils';

type CompatibilityResult = {
  repairedRows: number;
};

/**
 * Ledger rows written by builds that never shipped. Drizzle applies only migrations newer than the
 * newest recorded one, so a row recorded after release migrations its build never had hides those
 * migrations for good. A hash belongs here only when a released migration recreates its effect
 * idempotently, which makes dropping the row safe.
 */
const UNRELEASED_MIGRATION_HASHES = [
  // `server_identity`, created by local connection-address builds before
  // 0112_add_server_connection_identity, which creates the same table if it is missing.
  '1ec15e36d30f9bf4e79f92cb59eb461e5f76f53f43293d1b08a15253f22f35cf',
] as const;

export async function dropUnreleasedMigrationRows(
  pool: Pick<Pool, 'connect'>,
  migrations: readonly Pick<MigrationMeta, 'hash'>[],
): Promise<{ removedRows: number }> {
  const known = new Set(migrations.map((migration) => migration.hash));
  const hashes = UNRELEASED_MIGRATION_HASHES.filter((hash) => !known.has(hash));
  if (hashes.length === 0) return { removedRows: 0 };

  const client = await pool.connect();
  const startedAt = Date.now();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('bookorbit'), hashtext('migration-ledger-compatibility'))`);
    const table = await client.query<{ tableName: string | null }>(`SELECT to_regclass('drizzle.__drizzle_migrations')::text AS "tableName"`);
    if (table.rows[0]?.tableName === null || table.rows.length === 0) {
      await client.query('COMMIT');
      return { removedRows: 0 };
    }
    const removed = await client.query(`DELETE FROM drizzle.__drizzle_migrations WHERE hash = ANY($1::text[])`, [hashes]);
    await client.query('COMMIT');
    const removedRows = removed.rowCount ?? 0;
    if (removedRows > 0) {
      console.warn(
        `[db.migration-ledger-compatibility] [end] durationMs=${Date.now() - startedAt} removed=${removedRows} - unreleased migration records dropped`,
      );
    }
    return { removedRows };
  } catch (error) {
    await client.query('ROLLBACK');
    const errorClass = error instanceof Error ? error.name : typeof error;
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      `[db.migration-ledger-compatibility] [fail] durationMs=${Date.now() - startedAt} errorClass=${errorClass} error="${sanitizeLogValue(message)}" - unreleased migration records could not be dropped`,
    );
    throw error;
  } finally {
    client.release();
  }
}

type LedgerRow = {
  id: number;
  hash: string;
  createdAt: string;
};

export async function prepareLegacyStoryGuideBulkRuns(pool: Pick<Pool, 'connect'>): Promise<void> {
  const client = await pool.connect();
  const startedAt = Date.now();
  let updatedRows: number | undefined;
  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('bookorbit'), hashtext('migration-ledger-compatibility'))`);
    const table = await client.query<{ tableName: string | null }>(`SELECT to_regclass('public.bulk_runs')::text AS "tableName"`);
    if (table.rows[0]?.tableName) {
      const constraint = await client.query<{ definition: string }>(
        `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid = 'bulk_runs'::regclass AND conname = 'bulk_runs_kind_chk'`,
      );
      const definition = constraint.rows[0]?.definition;
      if (definition?.includes('book-build-story-guides')) {
        if (!definition?.startsWith('CHECK (')) throw new Error('Missing bulk run kind guard during legacy upgrade');
        console.log('[db.story-guide-bulk-compatibility] [start] - converting legacy Story Guide bulk runs');
        await client.query(`ALTER TABLE bulk_runs DROP CONSTRAINT bulk_runs_kind_chk`);
        await client.query(`ALTER TABLE bulk_runs ADD CONSTRAINT bulk_runs_kind_chk CHECK (${definition.slice(6)} OR kind = 'book-story-guide')`);
        const updated = await client.query(`UPDATE bulk_runs SET kind = 'book-story-guide' WHERE kind = 'book-build-story-guides'`);
        updatedRows = updated.rowCount ?? 0;
      }
    }
    await client.query('COMMIT');
    if (updatedRows !== undefined) {
      console.log(
        `[db.story-guide-bulk-compatibility] [end] durationMs=${Date.now() - startedAt} updated=${updatedRows} - legacy bulk runs use native Story Guide workers`,
      );
    }
  } catch (error) {
    await client.query('ROLLBACK');
    console.error(
      `[db.story-guide-bulk-compatibility] [fail] durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.name : typeof error} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - legacy bulk run upgrade failed`,
    );
    throw error;
  } finally {
    client.release();
  }
}

export async function reconcileMigrationLedgerTimestamps(
  pool: Pick<Pool, 'connect'>,
  migrations: readonly Pick<MigrationMeta, 'folderMillis' | 'hash'>[],
): Promise<CompatibilityResult> {
  const client = await pool.connect();
  const startedAt = Date.now();

  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('bookorbit'), hashtext('migration-ledger-compatibility'))`);
    const table = await client.query<{ tableName: string | null }>(`SELECT to_regclass('drizzle.__drizzle_migrations')::text AS "tableName"`);
    if (table.rows[0]?.tableName === null || table.rows.length === 0) {
      await client.query('COMMIT');
      return { repairedRows: 0 };
    }

    const expectedTimestamps = new Map(migrations.map((migration) => [migration.hash, migration.folderMillis]));
    const ledger = await client.query<LedgerRow>(`
      SELECT id, hash, created_at::text AS "createdAt"
      FROM drizzle.__drizzle_migrations
      ORDER BY id
    `);

    // Published fork 0162 and 0171 share a hash but each masks an earlier upstream migration.
    const storyGuidesHash = '040743c9f0a43c2f2fda13780a55d1395c694b4839f193b48d61fd2a385d9924';
    const editionsHash = '0c618adbfba9f624017406a6b266cd8c4d401aba91dd2db816eb287a72059a14';
    expectedTimestamps.set(storyGuidesHash, ledger.rows.some((row) => row.hash === editionsHash) ? 1795921933964 : 1794947035400);

    let repairedRows = 0;
    for (const row of ledger.rows) {
      const expected = expectedTimestamps.get(row.hash);
      if (expected === undefined || row.createdAt === String(expected)) continue;
      const updated = await client.query(`UPDATE drizzle.__drizzle_migrations SET created_at = $1 WHERE id = $2 AND hash = $3 AND created_at <> $1`, [
        expected,
        row.id,
        row.hash,
      ]);
      repairedRows += updated.rowCount ?? 0;
    }

    await client.query('COMMIT');
    if (repairedRows > 0) {
      console.warn(
        `[db.migration-ledger-compatibility] [end] durationMs=${Date.now() - startedAt} repaired=${repairedRows} - applied migration timestamps reconciled`,
      );
    }
    return { repairedRows };
  } catch (error) {
    await client.query('ROLLBACK');
    const errorClass = error instanceof Error ? error.name : typeof error;
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      `[db.migration-ledger-compatibility] [fail] durationMs=${Date.now() - startedAt} errorClass=${errorClass} error="${sanitizeLogValue(message)}" - applied migration timestamps could not be reconciled`,
    );
    throw error;
  } finally {
    client.release();
  }
}
