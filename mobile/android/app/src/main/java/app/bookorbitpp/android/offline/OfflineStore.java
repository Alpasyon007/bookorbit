package app.bookorbitpp.android.offline;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import java.util.ArrayList;
import java.util.List;

/** The download index: jobs and their items, every row scoped to a server instance. */
final class OfflineStore extends SQLiteOpenHelper {

    private static final String NAME = "offline.db";
    private static final int VERSION = 1;

    record JobRow(String instance, String id, long bookId, String kind, String title, JobState state, JobFailure failure, long createdAt) {}

    record ItemRow(
        String instance,
        String jobId,
        String url,
        String requestUrl,
        int position,
        boolean binary,
        boolean optional,
        int state,
        int serverErrors,
        Long bytesTotal,
        long bytesDone,
        String contentType,
        String validator,
        String file,
        long storedAt
    ) {}

    interface TotalsVisitor {
        void visit(String jobId, String url, boolean binary, int state, boolean optional, long bytesDone, Long bytesTotal);
    }

    interface CompleteVisitor {
        void visit(String jobId, String url, String file, String contentType, long size, boolean binary, long storedAt);
    }

    private static final String ITEM_COLUMNS =
        "instance_id, job_id, url, request_url, position, is_binary, optional, state, server_errors, bytes_total, bytes_done, content_type, validator, file, stored_at";

    OfflineStore(Context context) {
        super(context.getApplicationContext(), NAME, null, VERSION);
        setWriteAheadLoggingEnabled(true);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL(
            "CREATE TABLE jobs (instance_id TEXT NOT NULL, id TEXT NOT NULL, book_id INTEGER NOT NULL, kind TEXT NOT NULL, " +
            "title TEXT NOT NULL, state TEXT NOT NULL, failure TEXT, created_at INTEGER NOT NULL, PRIMARY KEY (instance_id, id))"
        );
        db.execSQL(
            "CREATE TABLE items (instance_id TEXT NOT NULL, job_id TEXT NOT NULL, url TEXT NOT NULL, request_url TEXT NOT NULL, " +
            "position INTEGER NOT NULL, is_binary INTEGER NOT NULL, optional INTEGER NOT NULL, state INTEGER NOT NULL, " +
            "server_errors INTEGER NOT NULL DEFAULT 0, bytes_total INTEGER, bytes_done INTEGER NOT NULL DEFAULT 0, " +
            "content_type TEXT, validator TEXT, file TEXT NOT NULL, stored_at INTEGER NOT NULL DEFAULT 0, " +
            "PRIMARY KEY (instance_id, job_id, url))"
        );
        db.execSQL("CREATE INDEX items_by_url ON items (instance_id, url)");
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        // Version 1 is the first schema.
    }

    void inTransaction(Runnable work) {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            work.run();
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
    }

    // Jobs

    JobRow job(String instance, String id) {
        try (Cursor c = db().query("jobs", null, "instance_id = ? AND id = ?", new String[] { instance, id }, null, null, null)) {
            return c.moveToFirst() ? jobRow(c) : null;
        }
    }

    /** Newest first. */
    List<JobRow> jobs(String instance) {
        return jobsWhere("instance_id = ?", new String[] { instance }, "created_at DESC");
    }

    /** Jobs that may transfer now, oldest first. */
    List<JobRow> runnableJobs(String instance) {
        return jobsWhere(
            "instance_id = ? AND state IN (?, ?)",
            new String[] { instance, JobState.QUEUED.wire, JobState.RUNNING.wire },
            "created_at ASC"
        );
    }

    List<JobRow> activeJobs(String instance) {
        return jobsWhere(
            "instance_id = ? AND state IN (?, ?, ?)",
            new String[] { instance, JobState.QUEUED.wire, JobState.RUNNING.wire, JobState.WAITING.wire },
            "created_at ASC"
        );
    }

    void saveJob(JobRow job) {
        ContentValues values = new ContentValues();
        values.put("instance_id", job.instance());
        values.put("id", job.id());
        values.put("book_id", job.bookId());
        values.put("kind", job.kind());
        values.put("title", job.title());
        values.put("state", job.state().wire);
        values.put("failure", job.failure() == null ? null : job.failure().wire);
        values.put("created_at", job.createdAt());
        db().insertWithOnConflict("jobs", null, values, SQLiteDatabase.CONFLICT_REPLACE);
    }

    void setJobState(String instance, String id, JobState state, JobFailure failure) {
        ContentValues values = new ContentValues();
        values.put("state", state.wire);
        values.put("failure", failure == null ? null : failure.wire);
        db().update("jobs", values, "instance_id = ? AND id = ?", new String[] { instance, id });
    }

    /** After a restart nothing is in flight, on any server. */
    void requeueInterrupted() {
        ContentValues values = new ContentValues();
        values.put("state", JobState.QUEUED.wire);
        db().update("jobs", values, "state IN (?, ?)", new String[] { JobState.RUNNING.wire, JobState.WAITING.wire });
    }

    void deleteJob(String instance, String id) {
        inTransaction(() -> {
            db().delete("items", "instance_id = ? AND job_id = ?", new String[] { instance, id });
            db().delete("jobs", "instance_id = ? AND id = ?", new String[] { instance, id });
        });
    }

    // Items

    List<ItemRow> items(String instance, String jobId) {
        return itemsWhere("instance_id = ? AND job_id = ?", new String[] { instance, jobId }, "position ASC", null);
    }

    List<ItemRow> pendingItems(String instance, String jobId, int limit) {
        return itemsWhere(
            "instance_id = ? AND job_id = ? AND state = " + ItemState.PENDING,
            new String[] { instance, jobId },
            "position ASC",
            Integer.toString(limit)
        );
    }

    ItemRow item(String instance, String jobId, String url) {
        List<ItemRow> rows = itemsWhere("instance_id = ? AND job_id = ? AND url = ?", new String[] { instance, jobId, url }, null, "1");
        return rows.isEmpty() ? null : rows.get(0);
    }

    /** Another job's complete copy of the URL, used when the job that was serving it goes away. */
    ItemRow completeCopy(String instance, String url, String excludingJob) {
        List<ItemRow> rows = itemsWhere(
            "instance_id = ? AND url = ? AND job_id != ? AND state = " + ItemState.COMPLETE,
            new String[] { instance, url, excludingJob },
            "stored_at DESC",
            "1"
        );
        return rows.isEmpty() ? null : rows.get(0);
    }

    /** Jobs that store the URL as JSON, in any state. */
    List<String> jobsWithJson(String instance, String url) {
        List<String> ids = new ArrayList<>();
        try (
            Cursor c = db().rawQuery(
                "SELECT DISTINCT job_id FROM items WHERE instance_id = ? AND url = ? AND is_binary = 0",
                new String[] { instance, url }
            )
        ) {
            while (c.moveToNext()) ids.add(c.getString(0));
        }
        return ids;
    }

    long pendingCount(String instance, String jobId) {
        try (
            Cursor c = db().rawQuery(
                "SELECT COUNT(*) FROM items WHERE instance_id = ? AND job_id = ? AND state = " + ItemState.PENDING,
                new String[] { instance, jobId }
            )
        ) {
            return c.moveToFirst() ? c.getLong(0) : 0;
        }
    }

    void saveItem(ItemRow item) {
        ContentValues values = new ContentValues();
        values.put("instance_id", item.instance());
        values.put("job_id", item.jobId());
        values.put("url", item.url());
        values.put("request_url", item.requestUrl());
        values.put("position", item.position());
        values.put("is_binary", item.binary() ? 1 : 0);
        values.put("optional", item.optional() ? 1 : 0);
        values.put("state", item.state());
        values.put("server_errors", item.serverErrors());
        values.put("bytes_total", item.bytesTotal());
        values.put("bytes_done", item.bytesDone());
        values.put("content_type", item.contentType());
        values.put("validator", item.validator());
        values.put("file", item.file());
        values.put("stored_at", item.storedAt());
        db().insertWithOnConflict("items", null, values, SQLiteDatabase.CONFLICT_REPLACE);
    }

    void deleteItem(String instance, String jobId, String url) {
        db().delete("items", "instance_id = ? AND job_id = ? AND url = ?", new String[] { instance, jobId, url });
    }

    /** What a resume needs, saved before the first byte is written. */
    void saveResponse(String instance, String jobId, String url, Long total, String validator, String contentType) {
        ContentValues values = new ContentValues();
        if (total != null) values.put("bytes_total", total);
        values.put("validator", validator);
        values.put("content_type", contentType);
        updatePending(instance, jobId, url, values);
    }

    void savePartial(String instance, String jobId, String url, long bytesDone, int serverErrors) {
        ContentValues values = new ContentValues();
        values.put("bytes_done", bytesDone);
        values.put("server_errors", serverErrors);
        updatePending(instance, jobId, url, values);
    }

    int nextPosition(String instance, String jobId) {
        try (Cursor c = db().rawQuery("SELECT MAX(position) FROM items WHERE instance_id = ? AND job_id = ?", new String[] { instance, jobId })) {
            return c.moveToFirst() && !c.isNull(0) ? c.getInt(0) + 1 : 0;
        }
    }

    void completeItem(String instance, String jobId, String url, long size, String contentType, String validator, long storedAt) {
        ContentValues values = new ContentValues();
        values.put("state", ItemState.COMPLETE);
        values.put("bytes_done", size);
        values.put("bytes_total", size);
        values.put("content_type", contentType);
        values.put("validator", validator);
        values.put("server_errors", 0);
        values.put("stored_at", storedAt);
        updateItem(instance, jobId, url, values);
    }

    void skipItem(String instance, String jobId, String url) {
        ContentValues values = new ContentValues();
        values.put("state", ItemState.SKIPPED);
        values.put("bytes_done", 0);
        values.put("server_errors", 0);
        updateItem(instance, jobId, url, values);
    }

    /** Pending items start over: their partial files are gone. */
    void forgetPartials(String instance, String jobId) {
        ContentValues values = new ContentValues();
        values.put("bytes_done", 0);
        values.putNull("validator");
        values.put("server_errors", 0);
        db().update(
            "items",
            values,
            "instance_id = ? AND job_id = ? AND state = " + ItemState.PENDING,
            new String[] { instance, jobId }
        );
    }

    void clearServerErrors(String instance, String jobId) {
        ContentValues values = new ContentValues();
        values.put("server_errors", 0);
        db().update("items", values, "instance_id = ? AND job_id = ?", new String[] { instance, jobId });
    }

    /** Streams the size columns of every item of the server, or of one job, grouped by job. */
    void scanTotals(String instance, String jobId, TotalsVisitor visitor) {
        String where = jobId == null ? "instance_id = ?" : "instance_id = ? AND job_id = ?";
        String[] args = jobId == null ? new String[] { instance } : new String[] { instance, jobId };
        try (
            Cursor c = db().query("items", new String[] { "job_id", "url", "is_binary", "state", "optional", "bytes_done", "bytes_total" }, where, args, null, null, "job_id")
        ) {
            while (c.moveToNext()) {
                visitor.visit(c.getString(0), c.getString(1), c.getInt(2) == 1, c.getInt(3), c.getInt(4) == 1, c.getLong(5), c.isNull(6) ? null : c.getLong(6));
            }
        }
    }

    void scanComplete(String instance, CompleteVisitor visitor) {
        try (
            Cursor c = db().query(
                "items",
                new String[] { "job_id", "url", "file", "content_type", "bytes_done", "is_binary", "stored_at" },
                "instance_id = ? AND state = " + ItemState.COMPLETE,
                new String[] { instance },
                null,
                null,
                "stored_at ASC"
            )
        ) {
            while (c.moveToNext()) {
                visitor.visit(c.getString(0), c.getString(1), c.getString(2), c.getString(3), c.getLong(4), c.getInt(5) == 1, c.getLong(6));
            }
        }
    }

    private SQLiteDatabase db() {
        return getWritableDatabase();
    }

    private void updateItem(String instance, String jobId, String url, ContentValues values) {
        db().update("items", values, "instance_id = ? AND job_id = ? AND url = ?", new String[] { instance, jobId, url });
    }

    /** A late update from a stopped transfer must not touch an item that has since been completed or replaced. */
    private void updatePending(String instance, String jobId, String url, ContentValues values) {
        db().update(
            "items",
            values,
            "instance_id = ? AND job_id = ? AND url = ? AND state = " + ItemState.PENDING,
            new String[] { instance, jobId, url }
        );
    }

    private List<JobRow> jobsWhere(String where, String[] args, String order) {
        List<JobRow> rows = new ArrayList<>();
        try (Cursor c = db().query("jobs", null, where, args, null, null, order)) {
            while (c.moveToNext()) rows.add(jobRow(c));
        }
        return rows;
    }

    private List<ItemRow> itemsWhere(String where, String[] args, String order, String limit) {
        List<ItemRow> rows = new ArrayList<>();
        try (Cursor c = db().rawQuery(
            "SELECT " + ITEM_COLUMNS + " FROM items WHERE " + where + (order == null ? "" : " ORDER BY " + order) + (limit == null ? "" : " LIMIT " + limit),
            args
        )) {
            while (c.moveToNext()) {
                rows.add(
                    new ItemRow(
                        c.getString(0),
                        c.getString(1),
                        c.getString(2),
                        c.getString(3),
                        c.getInt(4),
                        c.getInt(5) == 1,
                        c.getInt(6) == 1,
                        c.getInt(7),
                        c.getInt(8),
                        c.isNull(9) ? null : c.getLong(9),
                        c.getLong(10),
                        c.getString(11),
                        c.getString(12),
                        c.getString(13),
                        c.getLong(14)
                    )
                );
            }
        }
        return rows;
    }

    private static JobRow jobRow(Cursor c) {
        return new JobRow(
            c.getString(c.getColumnIndexOrThrow("instance_id")),
            c.getString(c.getColumnIndexOrThrow("id")),
            c.getLong(c.getColumnIndexOrThrow("book_id")),
            c.getString(c.getColumnIndexOrThrow("kind")),
            c.getString(c.getColumnIndexOrThrow("title")),
            JobState.fromWire(c.getString(c.getColumnIndexOrThrow("state"))),
            JobFailure.fromWire(c.getString(c.getColumnIndexOrThrow("failure"))),
            c.getLong(c.getColumnIndexOrThrow("created_at"))
        );
    }
}
