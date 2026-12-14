package app.bookorbitpp.android.offline;

/** A request the offline store refuses; the message and code go back to the web client. */
final class OfflineException extends Exception {

    private static final long serialVersionUID = 1L;

    final String code;

    OfflineException(String code, String message) {
        super(message);
        this.code = code;
    }

    static OfflineException noServer() {
        return new OfflineException("NO_SERVER", "No server is selected");
    }

    static OfflineException unknownJob() {
        return new OfflineException("NOT_FOUND", "Unknown download");
    }

    static OfflineException storage() {
        return new OfflineException("STORAGE", "The download could not be written to storage");
    }
}
