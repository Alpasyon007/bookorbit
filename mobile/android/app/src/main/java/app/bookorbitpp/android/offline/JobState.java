package app.bookorbitpp.android.offline;

/** A download job's state, as the web client names it. */
enum JobState {
    QUEUED("queued"),
    RUNNING("running"),
    WAITING("waiting"),
    /** Part of the client contract; the engine itself never pauses a job. */
    PAUSED("paused"),
    COMPLETE("complete"),
    FAILED("failed"),
    CANCELLED("cancelled");

    final String wire;

    JobState(String wire) {
        this.wire = wire;
    }

    static JobState fromWire(String value) {
        for (JobState state : values()) {
            if (state.wire.equals(value)) return state;
        }
        return QUEUED;
    }

    /** Has work left that the engine will pick up on its own. */
    boolean isActive() {
        return this == QUEUED || this == RUNNING || this == WAITING;
    }

    /** May hand items to the transfer workers right now. */
    boolean isRunnable() {
        return this == QUEUED || this == RUNNING;
    }

    boolean canCancel() {
        return this != COMPLETE && this != CANCELLED;
    }

    boolean canResume() {
        return this == FAILED || this == CANCELLED || this == PAUSED || this == WAITING;
    }

    /** After a restart nothing is in flight: running and waiting jobs get another try. */
    JobState afterRestart() {
        return this == RUNNING || this == WAITING ? QUEUED : this;
    }

    /** A job whose every item is on disk (or skipped) is complete; anything else waits for the workers. */
    static JobState afterEnqueue(boolean everyItemDone) {
        return everyItemDone ? COMPLETE : QUEUED;
    }

    /** When the server is away, jobs that would run wait for it instead. */
    JobState whenServerAway() {
        return isRunnable() ? WAITING : this;
    }

    JobState whenServerBack() {
        return this == WAITING ? QUEUED : this;
    }
}
