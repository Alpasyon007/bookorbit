package app.bookorbitpp.android.net;

import androidx.annotation.Nullable;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.ConnectException;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.cert.CertPathValidatorException;
import java.security.cert.CertificateException;
import javax.net.ssl.SSLException;
import org.json.JSONException;
import org.json.JSONObject;

/** Asks an address whether a BookOrbit server answers there, and which one. */
public final class ServerIdentity {

    public static final String CODE_UNREACHABLE = "unreachable";
    public static final String CODE_UNTRUSTED_CERTIFICATE = "untrusted_certificate";
    public static final String CODE_NOT_BOOKORBIT = "not_bookorbit";

    private static final int MAX_REDIRECTS = 3;
    private static final int MAX_BODY_BYTES = 64 * 1024;

    public static final class Result {

        /** Where the server answered, after any redirect to another origin (http to https, say). */
        public final String origin;
        public final String instanceId;

        Result(String origin, String instanceId) {
            this.origin = origin;
            this.instanceId = instanceId;
        }
    }

    public static final class Failure extends IOException {

        public final String code;

        Failure(String code, String message, @Nullable Throwable cause) {
            super(message, cause);
            this.code = code;
        }

        /** For an address typed without a scheme, the answer of a server that exists says more than a refused connection. */
        public boolean outranks(Failure other) {
            return rank(code) > rank(other.code);
        }

        private static int rank(String code) {
            return switch (code) {
                case CODE_NOT_BOOKORBIT -> 2;
                case CODE_UNTRUSTED_CERTIFICATE -> 1;
                default -> 0;
            };
        }
    }

    private ServerIdentity() {}

    public static Result fetch(String origin, String userAgent, int connectTimeoutMs, int readTimeoutMs) throws Failure {
        String current = origin;
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(AppUrls.join(current, AppUrls.IDENTITY_PATH)).openConnection();
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(connectTimeoutMs);
                connection.setReadTimeout(readTimeoutMs);
                connection.setUseCaches(false);
                connection.setRequestProperty("User-Agent", userAgent);
                connection.setRequestProperty("Accept", "application/json");
                int status = connection.getResponseCode();
                if (status >= 300 && status < 400) {
                    String next = redirectOrigin(current, connection.getHeaderField("Location"));
                    if (next == null) throw notBookOrbit(origin, null);
                    current = next;
                    continue;
                }
                if (status != 200) throw notBookOrbit(origin, null);
                String instanceId = readInstanceId(connection.getInputStream());
                if (instanceId == null) throw notBookOrbit(origin, null);
                return new Result(current, instanceId);
            } catch (Failure failure) {
                throw failure;
            } catch (SSLException secure) {
                if (isCertificateProblem(secure)) {
                    throw new Failure(
                        CODE_UNTRUSTED_CERTIFICATE,
                        host(origin) + " uses an HTTPS certificate this device does not trust.",
                        secure
                    );
                }
                throw new Failure(
                    CODE_UNREACHABLE,
                    "Could not open a secure connection to " + origin + ". Check whether the server uses http or https.",
                    secure
                );
            } catch (UnknownHostException unknown) {
                throw new Failure(CODE_UNREACHABLE, "Could not find " + host(origin) + ". Check the address and your connection.", unknown);
            } catch (SocketTimeoutException | ConnectException unreachable) {
                throw new Failure(
                    CODE_UNREACHABLE,
                    "Could not connect to " + origin + ". Check that the server is running and reachable from this device.",
                    unreachable
                );
            } catch (IOException | RuntimeException failed) {
                throw new Failure(CODE_UNREACHABLE, "Could not reach " + origin + ".", failed);
            } finally {
                if (connection != null) connection.disconnect();
            }
        }
        throw notBookOrbit(origin, null);
    }

    /** The origin a redirect of the identity route points to, when it is the same route elsewhere. */
    @Nullable
    static String redirectOrigin(String from, @Nullable String location) {
        if (location == null || location.isEmpty()) return null;
        String absolute;
        try {
            absolute = new URL(new URL(AppUrls.join(from, AppUrls.IDENTITY_PATH)), location).toString();
        } catch (IOException malformed) {
            return null;
        }
        AppUrls.Parts parts = AppUrls.split(absolute);
        if (parts == null || !parts.path.equals(AppUrls.IDENTITY_PATH)) return null;
        return parts.origin();
    }

    @Nullable
    private static String readInstanceId(InputStream input) throws IOException {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        try (InputStream in = input) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) != -1) {
                body.write(buffer, 0, read);
                if (body.size() > MAX_BODY_BYTES) return null;
            }
        }
        try {
            JSONObject json = new JSONObject(body.toString(StandardCharsets.UTF_8.name()));
            if (!"bookorbit".equalsIgnoreCase(json.optString("product"))) return null;
            String instanceId = json.optString("instanceId", "").trim();
            return instanceId.isEmpty() ? null : instanceId;
        } catch (JSONException notJson) {
            return null;
        }
    }

    private static boolean isCertificateProblem(Throwable error) {
        for (Throwable cause = error; cause != null; cause = cause.getCause()) {
            if (cause instanceof CertificateException || cause instanceof CertPathValidatorException) return true;
        }
        return false;
    }

    private static Failure notBookOrbit(String origin, @Nullable Throwable cause) {
        return new Failure(CODE_NOT_BOOKORBIT, origin + " is not a BookOrbit server, or it is too old to identify itself.", cause);
    }

    private static String host(String origin) {
        AppUrls.Parts parts = AppUrls.split(origin);
        return parts == null ? origin : parts.host;
    }
}
