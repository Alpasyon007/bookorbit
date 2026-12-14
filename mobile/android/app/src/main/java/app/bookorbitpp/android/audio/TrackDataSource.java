package app.bookorbitpp.android.audio;

import android.content.Context;
import android.net.Uri;
import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DataSpec;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.HttpDataSource;
import androidx.media3.datasource.ResolvingDataSource;
import androidx.media3.datasource.TransferListener;
import app.bookorbitpp.android.net.ServerConnection;
import app.bookorbitpp.android.net.WebViewCookieHandler;
import app.bookorbitpp.android.offline.OfflineLookup;
import app.bookorbitpp.android.offline.StoredResource;
import java.io.IOException;
import java.util.List;
import java.util.Map;

/**
 * Track URLs are the client's same-origin paths. A downloaded track plays from its file; anything
 * else streams from the server with the WebView's cookies (through the app's cookie handler) and
 * user agent, refreshing the session once when the server answers 401.
 */
@OptIn(markerClass = UnstableApi.class)
final class TrackDataSource {

    private static final int CONNECT_TIMEOUT_MS = 15_000;
    private static final int READ_TIMEOUT_MS = 60_000;

    private TrackDataSource() {}

    static DataSource.Factory factory(Context context, ServerConnection connection) {
        DataSource.Factory http = () -> new Refreshing(
            new DefaultHttpDataSource.Factory()
                .setUserAgent(connection.userAgent())
                .setConnectTimeoutMs(CONNECT_TIMEOUT_MS)
                .setReadTimeoutMs(READ_TIMEOUT_MS)
                .setAllowCrossProtocolRedirects(true)
                .createDataSource(),
            connection
        );
        return new ResolvingDataSource.Factory(new DefaultDataSource.Factory(context, http), (spec) -> resolve(spec, connection));
    }

    /** The app-origin URI of a same-origin path, which {@link #resolve} turns into a file or the server's URL. */
    static Uri uriFor(ServerConnection connection, String path) {
        return Uri.parse(connection.appOrigin() + path);
    }

    private static DataSpec resolve(DataSpec spec, ServerConnection connection) throws IOException {
        Uri uri = spec.uri;
        if (!"http".equals(uri.getScheme()) && !"https".equals(uri.getScheme())) return spec;
        String path = uri.getEncodedPath() == null ? "/" : uri.getEncodedPath();
        String pathAndQuery = uri.getEncodedQuery() == null ? path : path + "?" + uri.getEncodedQuery();
        StoredResource stored = OfflineLookup.Holder.get().find(pathAndQuery);
        if (stored != null && stored.file.isFile()) return spec.withUri(Uri.fromFile(stored.file));
        String url = connection.urlFor(pathAndQuery);
        if (url == null) throw new IOException("The track is not downloaded and no server is chosen");
        return spec.withUri(Uri.parse(url));
    }

    /** Server requests: one session refresh and retry on 401, and reachability for the rest of the app. */
    private static final class Refreshing implements HttpDataSource {

        private final HttpDataSource delegate;
        private final ServerConnection connection;

        Refreshing(HttpDataSource delegate, ServerConnection connection) {
            this.delegate = delegate;
            this.connection = connection;
        }

        @Override
        public long open(DataSpec dataSpec) throws HttpDataSourceException {
            // Capacitor may have put its own cookie handler back; the WebView's jar holds the session.
            WebViewCookieHandler.install();
            try {
                long length = openOnce(dataSpec);
                connection.markReachable();
                return length;
            } catch (InvalidResponseCodeException refused) {
                connection.markReachable();
                if (refused.responseCode != 401 || !connection.refreshSession()) throw refused;
                delegate.close();
                return openOnce(dataSpec);
            }
        }

        private long openOnce(DataSpec dataSpec) throws HttpDataSourceException {
            try {
                return delegate.open(dataSpec);
            } catch (InvalidResponseCodeException refused) {
                throw refused;
            } catch (HttpDataSourceException unreachable) {
                if (unreachable.type == HttpDataSourceException.TYPE_OPEN) connection.markUnreachable();
                throw unreachable;
            }
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws HttpDataSourceException {
            return delegate.read(buffer, offset, length);
        }

        @Override
        public void addTransferListener(TransferListener transferListener) {
            delegate.addTransferListener(transferListener);
        }

        @Nullable
        @Override
        public Uri getUri() {
            return delegate.getUri();
        }

        @Override
        public Map<String, List<String>> getResponseHeaders() {
            return delegate.getResponseHeaders();
        }

        @Override
        public void close() throws HttpDataSourceException {
            delegate.close();
        }

        @Override
        public void setRequestProperty(String name, String value) {
            delegate.setRequestProperty(name, value);
        }

        @Override
        public void clearRequestProperty(String name) {
            delegate.clearRequestProperty(name);
        }

        @Override
        public void clearAllRequestProperties() {
            delegate.clearAllRequestProperties();
        }

        @Override
        public int getResponseCode() {
            return delegate.getResponseCode();
        }
    }
}
