package app.bookorbitpp.android.net;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.SystemClock;
import android.util.Log;
import android.webkit.CookieManager;
import androidx.annotation.Nullable;
import app.bookorbitpp.android.ServerStore;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

/**
 * The chosen server, seen from native code: its address, authenticated requests with the WebView's
 * cookies, the serialized session refresh and whether it is reachable.
 */
public final class ServerConnection {

    public interface ReachabilityListener {
        void onReachabilityChanged(boolean reachable);
    }

    /** An executed request. Close it when done. */
    public interface Response extends AutoCloseable {
        int status();

        @Nullable
        String header(String name);

        InputStream body() throws IOException;

        /** -1 when unknown. */
        long contentLength();

        @Override
        void close();
    }

    public interface Progress {
        void onProgress(long sent, long total);
    }

    /** No server has been chosen. */
    public static final class NoServerException extends IOException {

        NoServerException() {
            super("No server chosen");
        }
    }

    /** Refused without trying: the server failed moments ago and another request is already finding out whether it is back. */
    public static final class UnreachableException extends IOException {

        UnreachableException() {
            super("Server unreachable");
        }
    }

    public static final String USER_AGENT_TOKEN = "BookOrbitPP-Android";
    public static final String DEFAULT_APP_ORIGIN = "http://localhost";
    public static final int READ_TIMEOUT_MS = 60_000;

    private static final String TAG = "BookOrbitPP";
    private static final int CONNECT_TIMEOUT_MS = 15_000;
    private static final int CONNECT_TIMEOUT_UNREACHABLE_MS = 4_000;
    private static final int PROBE_TIMEOUT_MS = 8_000;
    private static final int MAX_REDIRECTS = 10;
    private static final long FAIL_FAST_MS = 3_000;
    private static final long PROBE_DEBOUNCE_MS = 750;
    private static final long RETRY_MIN_MS = 15_000;
    private static final long RETRY_MAX_MS = 120_000;
    private static final int BUFFER_BYTES = 64 * 1024;

    private static ServerConnection instance;

    private final Context context;
    private final ScheduledExecutorService scheduler;
    private final List<ReachabilityListener> listeners = new CopyOnWriteArrayList<>();
    private final List<Runnable> serverListeners = new CopyOnWriteArrayList<>();
    /** Refresh tokens rotate: two refreshes presenting the same one would end the session. */
    private final Object refreshLock = new Object();
    private final AtomicLong refreshGeneration = new AtomicLong();
    private final Object stateLock = new Object();

    private volatile String origin;
    private volatile String instanceId;
    private volatile String appOrigin = DEFAULT_APP_ORIGIN;
    private volatile String userAgent;

    // Guarded by stateLock.
    private boolean reachable;
    private boolean confirmed;
    private boolean trialInFlight;
    private long lastFailureAt = Long.MIN_VALUE / 2;
    private long retryDelayMs = RETRY_MIN_MS;
    private ScheduledFuture<?> pendingProbe;
    private long pendingProbeAt;

    private ServerConnection(Context context) {
        this.context = context.getApplicationContext();
        this.origin = ServerStore.current(this.context);
        this.instanceId = ServerStore.instanceId(this.context, origin);
        this.reachable = origin != null;
        this.scheduler = Executors.newSingleThreadScheduledExecutor((task) -> {
            Thread thread = new Thread(task, "bookorbitpp-server");
            thread.setDaemon(true);
            return thread;
        });
        WebViewCookieHandler.install();
        watchNetwork();
        probeSoon();
    }

    public static synchronized ServerConnection get(Context context) {
        if (instance == null) instance = new ServerConnection(context);
        return instance;
    }

    @Nullable
    public String origin() {
        return origin;
    }

    @Nullable
    public String instanceId() {
        return instanceId;
    }

    @Nullable
    public String urlFor(String pathAndQuery) {
        String current = origin;
        return current == null ? null : AppUrls.join(current, pathAndQuery);
    }

    /** The bundled app's origin, {@code http://localhost} unless the Capacitor config says otherwise. */
    public String appOrigin() {
        return appOrigin;
    }

    public void setAppOrigin(String appOrigin) {
        this.appOrigin = appOrigin;
    }

    /** An app-origin API URL ({@code http://localhost/api/...}) as a server URL, other URLs unchanged; null for an API URL without a server. */
    @Nullable
    public String resolveAppUrl(@Nullable String url) {
        return AppUrls.toServerUrl(url, appOrigin, origin);
    }

    /** Takes the WebView's own user agent, so the server sees the same device for page and native requests. */
    public void setUserAgent(@Nullable String webViewUserAgent) {
        if (webViewUserAgent == null || webViewUserAgent.trim().isEmpty()) return;
        userAgent = webViewUserAgent.contains(USER_AGENT_TOKEN) ? webViewUserAgent : webViewUserAgent + " " + USER_AGENT_TOKEN;
    }

    public String userAgent() {
        String current = userAgent;
        if (current != null) return current;
        return "Mozilla/5.0 (Linux; Android " + Build.VERSION.RELEASE + ") " + USER_AGENT_TOKEN + "/" + appVersion(context);
    }

    @SuppressWarnings("deprecation")
    public static String appVersion(Context context) {
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            return info.versionName == null ? "" : info.versionName;
        } catch (PackageManager.NameNotFoundException missing) {
            return "";
        }
    }

    /** Makes {@code url} the current server. Changing only the address of the same instance keeps the session. */
    public void select(String url, String newInstanceId) {
        String previous = origin;
        String previousId = instanceId;
        ServerStore.select(context, url, newInstanceId);
        if (previous != null && !previous.equals(url) && newInstanceId.equals(previousId)) carrySession(previous, url);
        origin = url;
        instanceId = newInstanceId;
        boolean changed;
        synchronized (stateLock) {
            changed = !reachable;
            reachable = true;
            confirmed = true;
            retryDelayMs = RETRY_MIN_MS;
        }
        if (changed) notifyReachability(true);
        fireServerChanged();
    }

    /** Drops an address from the recent list; forgetting the current one leaves the app without a server. */
    public void forget(String url) {
        ServerStore.forget(context, url);
        if (!url.equals(origin)) return;
        origin = null;
        instanceId = null;
        boolean changed;
        synchronized (stateLock) {
            changed = reachable;
            reachable = false;
            confirmed = false;
        }
        if (changed) notifyReachability(false);
        fireServerChanged();
    }

    /** Called on any thread after the server or its instance id changed. */
    public void addServerChangeListener(Runnable listener) {
        serverListeners.add(listener);
    }

    public void removeServerChangeListener(Runnable listener) {
        serverListeners.remove(listener);
    }

    /** An authenticated connection, not yet connected. Redirects are followed by HttpURLConnection's own rules. */
    public HttpURLConnection open(String method, String pathAndQuery, Map<String, String> headers) throws IOException {
        return openUrl(method, requireUrl(pathAndQuery), headers, READ_TIMEOUT_MS);
    }

    /** Like {@link #open} for an absolute URL. A read timeout of 0 waits forever. */
    public HttpURLConnection openUrl(String method, String url, @Nullable Map<String, String> headers, int readTimeoutMs) throws IOException {
        WebViewCookieHandler.install();
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setRequestMethod(method);
        connection.setConnectTimeout(connectTimeout());
        connection.setReadTimeout(readTimeoutMs);
        connection.setUseCaches(false);
        connection.setRequestProperty("User-Agent", userAgent());
        if (headers != null) {
            for (Map.Entry<String, String> header : headers.entrySet()) {
                if (header.getKey() != null && header.getValue() != null) connection.setRequestProperty(header.getKey(), header.getValue());
            }
        }
        return connection;
    }

    public Response execute(String method, String pathAndQuery, Map<String, String> headers) throws IOException {
        return execute(method, pathAndQuery, headers, null);
    }

    /**
     * For native requests. A 401 refreshes the session once and retries; reachability is updated
     * either way.
     */
    public Response execute(String method, String pathAndQuery, Map<String, String> headers, @Nullable RequestBody body) throws IOException {
        String url = requireUrl(pathAndQuery);
        if (AppUrls.isRefresh(pathAndQuery)) {
            HttpURLConnection refresh = exchangeRefresh(method, url, headers, body, READ_TIMEOUT_MS);
            return new ConnectionResponse(refresh, refresh.getResponseCode());
        }
        long generation = refreshGeneration.get();
        HttpURLConnection connection = exchange(method, url, headers, body, READ_TIMEOUT_MS, null);
        int status = connection.getResponseCode();
        if (status == 401 && refreshAfter(generation)) {
            release(connection);
            connection = exchange(method, url, headers, body, READ_TIMEOUT_MS, null);
            status = connection.getResponseCode();
        }
        return new ConnectionResponse(connection, status);
    }

    /** {@code POST /api/v1/auth/refresh} with the stored cookies, serialized with every other refresh. True on 2xx. */
    public boolean refreshSession() {
        synchronized (refreshLock) {
            return refreshLocked();
        }
    }

    /** Refreshes unless another refresh finished since {@code seenGeneration}, which already did the job. */
    boolean refreshAfter(long seenGeneration) {
        synchronized (refreshLock) {
            if (refreshGeneration.get() != seenGeneration) return true;
            return refreshLocked();
        }
    }

    /** A refresh the page asked for, under the same lock as native ones. */
    HttpURLConnection exchangeRefresh(String method, String url, @Nullable Map<String, String> headers, @Nullable RequestBody body, int readTimeoutMs)
        throws IOException {
        synchronized (refreshLock) {
            HttpURLConnection connection = exchange(method, url, headers, body, readTimeoutMs, null);
            int status = connection.getResponseCode();
            if (status >= 200 && status < 300) refreshGeneration.incrementAndGet();
            return connection;
        }
    }

    private boolean refreshLocked() {
        String url = urlFor(AppUrls.REFRESH_PATH);
        if (url == null) return false;
        HttpURLConnection connection = null;
        try {
            connection = exchange("POST", url, Collections.emptyMap(), null, READ_TIMEOUT_MS, null);
            int status = connection.getResponseCode();
            release(connection);
            if (status < 200 || status >= 300) return false;
            refreshGeneration.incrementAndGet();
            return true;
        } catch (IOException failed) {
            return false;
        }
    }

    /**
     * Sends a request and reads the response headers. Redirects are followed here, since a
     * WebResourceResponse cannot be a 3xx; a 307 or 308 sends the body again.
     */
    HttpURLConnection exchange(
        String method,
        String url,
        @Nullable Map<String, String> headers,
        @Nullable RequestBody body,
        int readTimeoutMs,
        @Nullable Progress progress
    ) throws IOException {
        boolean trial = beginAttempt();
        boolean answered = false;
        try {
            String currentMethod = method.toUpperCase(Locale.ROOT);
            String currentUrl = url;
            RequestBody currentBody = body;
            Map<String, String> currentHeaders = headers == null ? Collections.emptyMap() : headers;
            for (int hop = 0; ; hop++) {
                HttpURLConnection connection = openUrl(currentMethod, currentUrl, currentHeaders, readTimeoutMs);
                connection.setInstanceFollowRedirects(false);
                int status;
                String location;
                try {
                    writeBody(connection, currentMethod, currentBody, progress);
                    status = connection.getResponseCode();
                    answered = true;
                    location = status >= 300 && status < 400 ? connection.getHeaderField("Location") : null;
                } catch (IOException | RuntimeException failed) {
                    connection.disconnect();
                    throw failed;
                }
                String next = location == null || hop >= MAX_REDIRECTS ? null : resolve(currentUrl, location);
                if (next == null) return connection;
                release(connection);
                boolean keepsMethod = status == 307 || status == 308 || currentMethod.equals("GET") || currentMethod.equals("HEAD");
                if (!keepsMethod) {
                    currentMethod = "GET";
                    currentBody = null;
                    currentHeaders = withoutBodyHeaders(currentHeaders);
                }
                if (!AppUrls.sameOrigin(next, currentUrl)) currentHeaders = withoutHeader(currentHeaders, "Authorization");
                currentUrl = next;
            }
        } finally {
            endAttempt(trial, answered);
        }
    }

    public boolean isReachable() {
        synchronized (stateLock) {
            return reachable;
        }
    }

    public void addReachabilityListener(ReachabilityListener listener) {
        listeners.add(listener);
    }

    public void removeReachabilityListener(ReachabilityListener listener) {
        listeners.remove(listener);
    }

    public void markReachable() {
        if (origin == null) return;
        boolean changed;
        synchronized (stateLock) {
            changed = !reachable;
            reachable = true;
            confirmed = true;
            retryDelayMs = RETRY_MIN_MS;
        }
        if (changed) notifyReachability(true);
    }

    public void markUnreachable() {
        boolean changed;
        long retryIn;
        synchronized (stateLock) {
            changed = reachable;
            reachable = false;
            confirmed = false;
            lastFailureAt = SystemClock.elapsedRealtime();
            retryIn = retryDelayMs;
        }
        if (changed) notifyReachability(false);
        if (origin != null) scheduleProbe(retryIn);
    }

    /** Re-checks the server shortly; repeated calls collapse into one check. */
    public void probeSoon() {
        scheduleProbe(PROBE_DEBOUNCE_MS);
    }

    /** Checks the server now, on the calling thread. */
    public boolean probeNow() {
        String current = origin;
        if (current == null) return false;
        try {
            ServerIdentity.Result identity = ServerIdentity.fetch(current, userAgent(), Math.min(connectTimeout(), PROBE_TIMEOUT_MS), PROBE_TIMEOUT_MS);
            if (current.equals(origin) && !identity.instanceId.equals(instanceId)) {
                ServerStore.setInstanceId(context, current, identity.instanceId);
                instanceId = identity.instanceId;
                fireServerChanged();
            }
            markReachable();
            return true;
        } catch (ServerIdentity.Failure failure) {
            if (!current.equals(origin)) return false;
            synchronized (stateLock) {
                if (!reachable) retryDelayMs = Math.min(retryDelayMs * 2, RETRY_MAX_MS);
            }
            markUnreachable();
            return false;
        }
    }

    private void scheduleProbe(long delayMs) {
        synchronized (stateLock) {
            long now = SystemClock.elapsedRealtime();
            long at = now + delayMs;
            // A probe that is already due may be the one asking for the next.
            boolean waiting = pendingProbe != null && !pendingProbe.isDone() && pendingProbeAt > now;
            if (waiting && pendingProbeAt <= at) return;
            if (waiting) pendingProbe.cancel(false);
            pendingProbeAt = at;
            pendingProbe = scheduler.schedule(this::probeNow, delayMs, TimeUnit.MILLISECONDS);
        }
    }

    /** While the server is unreachable only one request at a time finds out whether it is back; the rest fail at once. */
    private boolean beginAttempt() throws IOException {
        synchronized (stateLock) {
            if (reachable) return false;
            if (trialInFlight || SystemClock.elapsedRealtime() - lastFailureAt < FAIL_FAST_MS) throw new UnreachableException();
            trialInFlight = true;
            return true;
        }
    }

    private void endAttempt(boolean trial, boolean answered) {
        if (trial) {
            synchronized (stateLock) {
                trialInFlight = false;
            }
        }
        if (answered) markReachable();
        else markUnreachable();
    }

    private int connectTimeout() {
        synchronized (stateLock) {
            return reachable && confirmed ? CONNECT_TIMEOUT_MS : CONNECT_TIMEOUT_UNREACHABLE_MS;
        }
    }

    private String requireUrl(String pathAndQuery) throws NoServerException {
        String url = urlFor(pathAndQuery);
        if (url == null) throw new NoServerException();
        return url;
    }

    private void watchNetwork() {
        ConnectivityManager connectivity = context.getSystemService(ConnectivityManager.class);
        if (connectivity == null) return;
        try {
            connectivity.registerDefaultNetworkCallback(
                new ConnectivityManager.NetworkCallback() {
                    @Override
                    public void onAvailable(Network network) {
                        probeSoon();
                    }

                    @Override
                    public void onLost(Network network) {
                        probeSoon();
                    }
                }
            );
        } catch (RuntimeException refused) {
            Log.w(TAG, "[server.watch_network] [fail] errorClass=" + refused.getClass().getSimpleName() + " - network changes not watched");
        }
    }

    private void notifyReachability(boolean now) {
        Log.i(TAG, "[server.reachability] [end] reachable=" + now + " - reachability changed");
        for (ReachabilityListener listener : listeners) {
            try {
                listener.onReachabilityChanged(now);
            } catch (RuntimeException failed) {
                Log.w(TAG, "[server.reachability] [fail] errorClass=" + failed.getClass().getSimpleName() + " - listener failed");
            }
        }
    }

    private void fireServerChanged() {
        for (Runnable listener : serverListeners) {
            try {
                listener.run();
            } catch (RuntimeException failed) {
                Log.w(TAG, "[server.change] [fail] errorClass=" + failed.getClass().getSimpleName() + " - listener failed");
            }
        }
    }

    /**
     * The same server under a new address: its session cookies are copied over, so the account
     * stays signed in. The server rewrites them with their real lifetimes at the next refresh.
     */
    private static void carrySession(String from, String to) {
        try {
            CookieManager cookies = CookieManager.getInstance();
            String jar = cookies.getCookie(AppUrls.join(from, AppUrls.REFRESH_PATH));
            if (jar == null || jar.isEmpty()) return;
            String secure = to.startsWith("https:") ? "; Secure" : "";
            for (String pair : jar.split(";")) {
                String cookie = pair.trim();
                if (cookie.startsWith("refresh_token=")) {
                    cookies.setCookie(to, cookie + "; Path=/api/v1/auth; Max-Age=2592000; HttpOnly; SameSite=Strict" + secure);
                } else if (cookie.startsWith("access_token=")) {
                    cookies.setCookie(to, cookie + "; Path=/api; Max-Age=900; HttpOnly; SameSite=Lax" + secure);
                }
            }
            cookies.flush();
        } catch (RuntimeException failed) {
            Log.w(TAG, "[server.carry_session] [fail] errorClass=" + failed.getClass().getSimpleName() + " - session not carried over");
        }
    }

    private static void writeBody(HttpURLConnection connection, String method, @Nullable RequestBody body, @Nullable Progress progress)
        throws IOException {
        if (body == null) {
            if (method.equals("POST") || method.equals("PUT") || method.equals("PATCH")) {
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(0L);
                connection.getOutputStream().close();
            }
            return;
        }
        long total = body.length();
        connection.setDoOutput(true);
        // Without a fixed length HttpURLConnection buffers the whole body before sending it.
        connection.setFixedLengthStreamingMode(total);
        try (OutputStream output = connection.getOutputStream(); InputStream input = body.open()) {
            byte[] buffer = new byte[BUFFER_BYTES];
            long sent = 0;
            int read;
            while ((read = input.read(buffer)) != -1) {
                output.write(buffer, 0, read);
                sent += read;
                if (progress != null) progress.onProgress(sent, total);
            }
        }
    }

    @Nullable
    private static String resolve(String base, String location) {
        try {
            String next = new URL(new URL(base), location).toString();
            return AppUrls.split(next) == null ? null : next;
        } catch (IOException malformed) {
            return null;
        }
    }

    private static Map<String, String> withoutBodyHeaders(Map<String, String> headers) {
        Map<String, String> kept = new LinkedHashMap<>();
        for (Map.Entry<String, String> header : headers.entrySet()) {
            if (header.getKey() == null || header.getKey().toLowerCase(Locale.ROOT).startsWith("content-")) continue;
            kept.put(header.getKey(), header.getValue());
        }
        return kept;
    }

    private static Map<String, String> withoutHeader(Map<String, String> headers, String dropped) {
        Map<String, String> kept = new LinkedHashMap<>();
        for (Map.Entry<String, String> header : headers.entrySet()) {
            if (header.getKey() != null && !header.getKey().equalsIgnoreCase(dropped)) kept.put(header.getKey(), header.getValue());
        }
        return kept;
    }

    static InputStream bodyOf(HttpURLConnection connection, int status) throws IOException {
        InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
        return stream != null ? stream : new ByteArrayInputStream(new byte[0]);
    }

    /** Ends a response without reading it, keeping the connection for reuse where the stack can. */
    static void release(HttpURLConnection connection) {
        try {
            InputStream stream = connection.getErrorStream();
            if (stream == null) stream = connection.getInputStream();
            stream.close();
        } catch (IOException | RuntimeException failed) {
            connection.disconnect();
        }
    }

    private static final class ConnectionResponse implements Response {

        private final HttpURLConnection connection;
        private final int status;
        private InputStream body;

        ConnectionResponse(HttpURLConnection connection, int status) {
            this.connection = connection;
            this.status = status;
        }

        @Override
        public int status() {
            return status;
        }

        @Nullable
        @Override
        public String header(String name) {
            return connection.getHeaderField(name);
        }

        @Override
        public synchronized InputStream body() throws IOException {
            if (body == null) body = bodyOf(connection, status);
            return body;
        }

        @Override
        public long contentLength() {
            return connection.getContentLengthLong();
        }

        /** Also drops the socket, so cancelling a stalled download ends now rather than at the read timeout. */
        @Override
        public synchronized void close() {
            connection.disconnect();
        }
    }
}
