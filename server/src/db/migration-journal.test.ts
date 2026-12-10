import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

type MigrationJournalEntry = {
  idx: number;
  version: string;
  when: number;
  tag: string;
  breakpoints: boolean;
};

type MigrationJournal = {
  version: string;
  dialect: string;
  entries: MigrationJournalEntry[];
};

const migrationsDirUrl = new URL('./migrations/', import.meta.url);
const journalPath = fileURLToPath(new URL('./meta/_journal.json', migrationsDirUrl));
const migrationsDir = fileURLToPath(migrationsDirUrl);

function readJournal(): MigrationJournal {
  return JSON.parse(readFileSync(journalPath, 'utf8')) as MigrationJournal;
}

function migrationPrefix(idx: number): string {
  return idx.toString().padStart(4, '0');
}

describe('Drizzle migration journal', () => {
  it('keeps snapshot ancestry intact through upstream 3.12', () => {
    const snapshots = readJournal().entries.map(
      ({ idx }) =>
        JSON.parse(readFileSync(new URL(`./meta/${migrationPrefix(idx)}_snapshot.json`, migrationsDirUrl), 'utf8')) as { id: string; prevId: string },
    );
    expect(new Set(snapshots.map(({ id }) => id)).size).toBe(snapshots.length);
    for (let i = 162; i < snapshots.length; i += 1) expect(snapshots[i].prevId).toBe(snapshots[i - 1].id);
  });

  it('keeps the exact SQL hashes used by the published fork compatibility bridge', () => {
    const hash = (tag: string) =>
      createHash('sha256')
        .update(readFileSync(new URL(`./${tag}.sql`, migrationsDirUrl), 'utf8').replace(/\r\n/g, '\n'))
        .digest('hex');
    expect(hash('0162_add_book_editions')).toBe('0c618adbfba9f624017406a6b266cd8c4d401aba91dd2db816eb287a72059a14');
    expect(hash('legacy/0171_bulk_story_guides')).toBe('040743c9f0a43c2f2fda13780a55d1395c694b4839f193b48d61fd2a385d9924');
  });

  it('keeps migration timestamps strictly increasing in journal order', () => {
    const journal = readJournal();

    for (let i = 0; i < journal.entries.length; i += 1) {
      const entry = journal.entries[i];
      const previous = journal.entries[i - 1];
      const prefix = migrationPrefix(i);

      expect(entry.idx).toBe(i);
      expect(entry.tag.startsWith(`${prefix}_`)).toBe(true);
      expect(Number.isSafeInteger(entry.when)).toBe(true);
      expect(entry.when).toBeGreaterThan(0);
      expect(existsSync(fileURLToPath(new URL(`./${entry.tag}.sql`, migrationsDirUrl)))).toBe(true);
      expect(existsSync(fileURLToPath(new URL(`./meta/${prefix}_snapshot.json`, migrationsDirUrl)))).toBe(true);

      if (previous) {
        expect(entry.when, `${entry.tag} must have a later journal timestamp than ${previous.tag}`).toBeGreaterThan(previous.when);
      }
    }
  });

  it('keeps the journal in sync with migration SQL files', () => {
    const journalTags = readJournal().entries.map((entry) => entry.tag);
    const fileTags = readdirSync(migrationsDir)
      .filter((file) => file.endsWith('.sql'))
      .map((file) => basename(file, '.sql'))
      .sort();

    expect(journalTags).toEqual(fileTags);
    expect(new Set(journalTags).size).toBe(journalTags.length);
  });
});
