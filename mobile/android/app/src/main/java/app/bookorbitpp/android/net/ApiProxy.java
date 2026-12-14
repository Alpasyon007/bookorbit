package app.bookorbitpp.android.net;

import android.os.SystemClock;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import androidx.annotation.Nullable;
import app.bookorbitpp.android.offline.OfflineLookup;
import app.bookorbitpp.android.offline.StoredResource;
import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Answers the bundled app's {@code /api} requests: from the offline store when a download has the
 * resource, otherwise from the server, with the session cookies kept natively.
 */
public final class ApiProxy {

    /** Receives upload progress of large stashed bodies; the {@code BookOrbitHttp} plugin turns it into events. */
    public interface UploadProgressListener {
        void onUploadProgress(String stashId, long sent, long total);
    }

    private static final String TAG = "BookOrbitPP";
    private static final long PROGRESS_MIN_BYTES = 256 * 1024;
    private static final long PROGRESS_STEP_BYTES = 64 * 1024;
    private static final long PROGRESS_STEP_MS = 100;
    /** Proxied calls include slow server work (bulk edits, metadata refresh); the page decides when to give up. */
    private static final int READ_TIMEOUT_MS = 5 * 60_000;
    private static final String OFFLINE_BODY = "{\"statusCode\":503,\"message\":\"offline\"}";

    private static volatile UploadProgressListener progressListener;

    private final ServerConnection connection;
    private final StashStore stashes;

    public ApiProxy(ServerConnection connection, StashStore stashes) {
        this.connection = connection;
        this.stashes = stashes;
    }

    public static void setUploadProgressListener(@Nullable UploadProgressListener listener) {
        progressListener = listener;
    }

    public static void clearUploadProgressListener(UploadProgressListener listener) {
        if (progressListener == listener) progressListener = null;
    }

    public WebResourceResponse handle(WebResourceRequest request) {
        String method = request.getMethod() == null ? "GET" : request.getMethod().toUpperCase(Locale.ROOT);
        String pathAndQuery = AppUrls.pathAndQuery(request.getUrl().toString());
        Map<String, String> headers = request.getRequestHeaders() == null ? Collections.emptyMap() : request.getRequestHeaders();
        if (pathAndQuery == null) return json(400, "{\"statusCode\":400,\"message\":\"bad request\"}", false);
        try {
            if (method.equals("GET") || method.equals("HEAD")) return read(method, pathAndQuery, headers);
            return write(method, pathAndQuery, headers);
        } catch (RuntimeException failed) {
            Log.w(TAG, "[net.proxy] [fail] method=" + method + " errorClass=" + failed.getClass().getSimpleName() + " - proxy request failed");
            return json(502, "{\"statusCode\":502,\"message\":\"proxy failed\"}", false);
        }
    }

    private WebResourceResponse read(String method, String pathAndQuery, Map<String, String> headers) {
        StoredResource stored = lookup(pathAndQuery);
        if (stored != null && stored.preferLocal) return LocalResponses.file(stored, method, HeaderRules.get(headers, "Range"));
        HttpURLConnection response;
        int status;
        try {
            response = forward(method, pathAndQuery, headers, null, null);
            status = response.getResponseCode();
        } catch (IOException unreachable) {
            return stored != null ? LocalResponses.snapshot(stored, method) : offline(method);
        }
        // A reverse proxy in front of a stopped server answers for it.
        if (stored != null && (status == 502 || status == 503 || status == 504)) {
            ServerConnection.release(response);
            return LocalResponses.snapshot(stored, method);
        }
        return toResponse(response, status, method);
    }

    private WebResourceResponse write(String method, String pathAndQuery, Map<String, String> headers) {
        String stashId = HeaderRules.get(headers, HeaderRules.STASH_HEADER);
        StashStore.Stash stash = null;
        if (stashId != null) {
            stash = stashes.take(stashId);
            if (stash == null) return json(400, "{\"statusCode\":400,\"message\":\"request body missing\"}", false);
        }
        try {
            ServerConnection.Progress progress = stash != null && stash.length() > PROGRESS_MIN_BYTES ? progressFor(stashId) : null;
            HttpURLConnection response = forward(method, pathAndQuery, headers, stash, progress);
            return toResponse(response, response.getResponseCode(), method);
        } catch (IOException unreachable) {
            return offline(method);
        } finally {
            if (stash != null) stash.close();
        }
    }

    private HttpURLConnection forward(
        String method,
        String pathAndQuery,
        Map<String, String> pageHeaders,
        @Nullable RequestBody body,
        @Nullable ServerConnection.Progress progress
    ) throws IOException {
        String url = connection.urlFor(pathAndQuery);
        if (url == null) throw new ServerConnection.NoServerException();
        Map<String, String> headers = HeaderRules.requestHeaders(pageHeaders);
        int readTimeout = HeaderRules.acceptsEventStream(pageHeaders) ? 0 : READ_TIMEOUT_MS;
        if (AppUrls.isRefresh(pathAndQuery)) return connection.exchangeRefresh(method, url, headers, body, readTimeout);
        return connection.exchange(method, url, headers, body, readTimeout, progress);
    }

    @Nullable
    private static StoredResource lookup(String pathAndQuery) {
        try {
            StoredResource stored = OfflineLookup.Holder.get().find(pathAndQuery);
            return stored != null && stored.file != null && stored.file.isFile() ? stored : null;
        } catch (RuntimeException failed) {
            Log.w(TAG, "[net.offline_lookup] [fail] errorClass=" + failed.getClass().getSimpleName() + " - offline lookup failed");
            return null;
        }
    }

    private static WebResourceResponse toResponse(HttpURLConnection response, int status, String method) {
        if (status >= 300 && status < 400) {
            ServerConnection.release(response);
            return json(502, "{\"statusCode\":502,\"message\":\"unexpected redirect\"}", false);
        }
        String[] type = HeaderRules.contentType(response.getContentType());
        Map<String, String> headers = HeaderRules.responseHeaders(response.getHeaderFields());
        InputStream body;
        if (method.equals("HEAD")) {
            ServerConnection.release(response);
            body = new ByteArrayInputStream(new byte[0]);
        } else {
            try {
                body = new Released(ServerConnection.bodyOf(response, status), response);
            } catch (IOException failed) {
                response.disconnect();
                return json(502, "{\"statusCode\":502,\"message\":\"proxy failed\"}", false);
            }
        }
        return new WebResourceResponse(type[0], type[1], status, HeaderRules.reasonPhrase(status, safeMessage(response)), headers, body);
    }

    @Nullable
    private static String safeMessage(HttpURLConnection response) {
        try {
            return response.getResponseMessage();
        } catch (IOException ignored) {
            return null;
        }
    }

    @Nullable
    private ServerConnection.Progress progressFor(String stashId) {
        UploadProgressListener listener = progressListener;
        if (listener == null) return null;
        long[] last = { 0, 0 };
        return (sent, total) -> {
            long now = SystemClock.uptimeMillis();
            if (sent < total && (sent - last[0] < PROGRESS_STEP_BYTES || now - last[1] < PROGRESS_STEP_MS)) return;
            last[0] = sent;
            last[1] = now;
            listener.onUploadProgress(stashId, sent, total);
        };
    }

    private static WebResourceResponse offline(String method) {
        return json(503, OFFLINE_BODY, true, method);
    }

    static WebResourceResponse json(int status, String body, boolean offline) {
        return json(status, body, offline, "GET");
    }

    private static WebResourceResponse json(int status, String body, boolean offline, String method) {
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Cache-Control", "no-store");
        if (offline) headers.put(HeaderRules.OFFLINE_HEADER, "1");
        byte[] bytes = method.equals("HEAD") ? new byte[0] : body.getBytes(StandardCharsets.UTF_8);
        return new WebResourceResponse(
            "application/json",
            "utf-8",
            status,
            HeaderRules.reasonPhrase(status, null),
            headers,
            new ByteArrayInputStream(bytes)
        );
    }

    /** The response body; closing it hands the connection back, or drops it when the body was cut short. */
    private static final class Released extends FilterInputStream {

        private final HttpURLConnection connection;

        Released(InputStream input, HttpURLConnection connection) {
            super(input);
            this.connection = connection;
        }

        @Override
        public void close() throws IOException {
            try {
                super.close();
            } catch (IOException failed) {
                connection.disconnect();
            }
        }
    }
}
