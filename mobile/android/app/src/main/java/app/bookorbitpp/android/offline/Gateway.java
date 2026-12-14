package app.bookorbitpp.android.offline;

import java.io.IOException;
import java.io.InputStream;
import java.util.Map;

/** The server as the download engine needs it; kept apart from ServerConnection so the transfer logic runs on a plain JVM. */
interface Gateway {

    /** The current server's instance id, or null when it is not known. */
    String instanceId();

    /** An authenticated GET (cookies, one session refresh on 401). Throws when the server cannot be reached. */
    Reply get(String pathAndQuery, Map<String, String> headers) throws IOException;

    /** Calls back whenever the server is seen reachable again. */
    default void watchReachability(Runnable onReachable) {}

    /** Asks for a reachability check soon. */
    default void probeSoon() {}

    interface Reply extends AutoCloseable {
        int status();

        String header(String name);

        InputStream body() throws IOException;

        /** -1 when unknown. */
        long contentLength();

        @Override
        void close();
    }
}
