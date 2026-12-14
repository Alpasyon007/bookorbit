package app.bookorbitpp.android.offline;

/** One item in flight. Stopping it closes its response, which unblocks the worker's read. */
final class Transfer {

    final String jobId;
    final String url;
    private volatile boolean stopped;
    private volatile boolean deletePartial;
    private Gateway.Reply reply;

    Transfer(String jobId, String url) {
        this.jobId = jobId;
        this.url = url;
    }

    boolean stopped() {
        return stopped;
    }

    /** Whether the worker should delete the partial file when it winds down. */
    boolean deletePartial() {
        return deletePartial;
    }

    void stop(boolean deletePartialFile) {
        Gateway.Reply open;
        synchronized (this) {
            if (deletePartialFile) deletePartial = true;
            stopped = true;
            open = reply;
            reply = null;
        }
        if (open != null) open.close();
    }

    void attach(Gateway.Reply opened) {
        boolean closeNow;
        synchronized (this) {
            closeNow = stopped;
            if (!closeNow) reply = opened;
        }
        if (closeNow) opened.close();
    }

    synchronized void detach() {
        reply = null;
    }
}
