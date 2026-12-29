package app.bookorbitpp.android.update;

/** Why an update stopped. The names are what the web client translates, see {@code update-plugin.ts}. */
enum UpdateFailure {
    INVALID,
    BUSY,
    CANCELLED,
    UNREACHABLE,
    SIGNED_OUT,
    GONE,
    SERVER_ERROR,
    STORAGE,
    /** The file is not the one the server described, or not an Android package. */
    CORRUPT,
    OTHER_APP,
    OTHER_KEY,
    NOT_NEWER,
    ANDROID_TOO_OLD,
    BLOCKED,
    FAILED,
}
