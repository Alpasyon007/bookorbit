package app.bookorbitpp.android.offline;

/** Why a job failed, as the web client names it. */
enum JobFailure {
    STORAGE("storage"),
    NETWORK("network"),
    SERVER("server"),
    AUTH("auth"),
    UNSUPPORTED("unsupported");

    final String wire;

    JobFailure(String wire) {
        this.wire = wire;
    }

    static JobFailure fromWire(String value) {
        if (value == null) return null;
        for (JobFailure failure : values()) {
            if (failure.wire.equals(value)) return failure;
        }
        return null;
    }
}
