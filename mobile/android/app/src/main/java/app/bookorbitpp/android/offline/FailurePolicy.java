package app.bookorbitpp.android.offline;

/** How a transfer's outcome changes its item and job. */
final class FailurePolicy {

    /** What one attempt at an item came to. */
    enum Verdict {
        STORED,
        /** Unreachable, dropped connection, or a gateway/overload status: wait for the server. */
        AWAY,
        /** Another 5xx: the server answered but could not serve the item. */
        SERVER_ERROR,
        /** 401 even after the session refresh. */
        AUTH,
        /** 404 or 410. */
        GONE,
        /** Any other 4xx. */
        REJECTED,
        /** The phone's storage is full or cannot be written. */
        STORAGE,
        /** Cancelled, removed or replaced while in flight. */
        STOPPED,
    }

    enum Effect {
        COMPLETE,
        SKIP,
        WAIT,
        FAIL,
        NONE,
    }

    static final class Step {

        final Effect effect;
        final JobFailure failure;

        private Step(Effect effect, JobFailure failure) {
            this.effect = effect;
            this.failure = failure;
        }
    }

    /** A 5xx that keeps coming back while the server is otherwise up stops being worth waiting for. */
    static final int MAX_SERVER_ERRORS = 6;

    private FailurePolicy() {}

    static Verdict forStatus(int status) {
        if (status >= 200 && status < 300) return Verdict.STORED;
        if (status == 401) return Verdict.AUTH;
        if (status == 404 || status == 410) return Verdict.GONE;
        if (status == 408 || status == 429 || status == 502 || status == 503 || status == 504) return Verdict.AWAY;
        if (status >= 500) return Verdict.SERVER_ERROR;
        return Verdict.REJECTED;
    }

    /** @param serverErrors consecutive server errors for this item, including this one */
    static Step resolve(Verdict verdict, boolean optional, int serverErrors) {
        switch (verdict) {
            case STORED:
                return new Step(Effect.COMPLETE, null);
            case AWAY:
                return new Step(Effect.WAIT, null);
            case SERVER_ERROR:
                if (serverErrors < MAX_SERVER_ERRORS) return new Step(Effect.WAIT, null);
                return optional ? new Step(Effect.SKIP, null) : new Step(Effect.FAIL, JobFailure.SERVER);
            case AUTH:
                return new Step(Effect.FAIL, JobFailure.AUTH);
            case GONE:
            case REJECTED:
                return optional ? new Step(Effect.SKIP, null) : new Step(Effect.FAIL, JobFailure.SERVER);
            case STORAGE:
                return new Step(Effect.FAIL, JobFailure.STORAGE);
            case STOPPED:
            default:
                return new Step(Effect.NONE, null);
        }
    }
}
