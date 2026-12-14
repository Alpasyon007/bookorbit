package app.bookorbitpp.android.offline;

import android.content.Context;
import android.util.Log;
import app.bookorbitpp.android.net.ServerConnection;
import java.io.IOException;
import java.io.InputStream;
import java.util.Map;

/** The download engine's view of {@link ServerConnection}. */
final class ConnectionGateway implements Gateway {

    private static final String TAG = "BookOrbitOffline";

    private final ServerConnection connection;

    ConnectionGateway(Context context) {
        this.connection = ServerConnection.get(context);
    }

    @Override
    public String instanceId() {
        try {
            return connection.instanceId();
        } catch (RuntimeException unavailable) {
            // Asked from WebView request threads: a failure here must not take the app down.
            return null;
        }
    }

    @Override
    public Reply get(String pathAndQuery, Map<String, String> headers) throws IOException {
        ServerConnection.Response response = connection.execute("GET", pathAndQuery, headers);
        return new Reply() {
            @Override
            public int status() {
                return response.status();
            }

            @Override
            public String header(String name) {
                return response.header(name);
            }

            @Override
            public InputStream body() throws IOException {
                return response.body();
            }

            @Override
            public long contentLength() {
                return response.contentLength();
            }

            @Override
            public void close() {
                response.close();
            }
        };
    }

    @Override
    public void watchReachability(Runnable onReachable) {
        try {
            connection.addReachabilityListener(reachable -> {
                if (reachable) onReachable.run();
            });
        } catch (RuntimeException unavailable) {
            Log.w(TAG, "[offline.reachability] [fail] errorClass=" + unavailable.getClass().getSimpleName() + " - reachability updates unavailable");
        }
    }

    @Override
    public void probeSoon() {
        try {
            connection.probeSoon();
        } catch (RuntimeException unavailable) {
            // The backoff timer retries anyway.
        }
    }
}
