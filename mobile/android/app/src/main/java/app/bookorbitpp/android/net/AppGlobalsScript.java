package app.bookorbitpp.android.net;

import android.webkit.WebView;
import androidx.annotation.MainThread;
import androidx.annotation.Nullable;
import androidx.webkit.ScriptHandler;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.Collections;

/**
 * {@code window.__BOOKORBITPP__}, set before any of the bundled app's scripts run, so the client
 * knows the server and its instance from its first line. Replaced whenever the server changes; the
 * client reloads after choosing another server.
 */
public final class AppGlobalsScript {

    private final WebView webView;
    private final ServerConnection connection;
    private final String appOrigin;
    private final String appVersion;

    @Nullable
    private ScriptHandler handler;

    public AppGlobalsScript(WebView webView, ServerConnection connection, String appOrigin, String appVersion) {
        this.webView = webView;
        this.connection = connection;
        this.appOrigin = appOrigin;
        this.appVersion = appVersion;
    }

    @MainThread
    public void install() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
        if (handler != null) handler.remove();
        handler = WebViewCompat.addDocumentStartJavaScript(webView, currentScript(), Collections.singleton(appOrigin));
    }

    /** Without document-start scripts, the next best moment; the client reads the global lazily. */
    @MainThread
    public void onPageStarted(@Nullable String url) {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
        if (AppUrls.sameOrigin(url, appOrigin)) webView.evaluateJavascript(currentScript(), null);
    }

    private String currentScript() {
        return script(connection.origin(), connection.instanceId(), appVersion);
    }

    static String script(@Nullable String server, @Nullable String instanceId, @Nullable String appVersion) {
        return (
            "window.__BOOKORBITPP__={\"server\":" +
            quote(server) +
            ",\"instanceId\":" +
            quote(instanceId) +
            ",\"appVersion\":" +
            quote(appVersion == null ? "" : appVersion) +
            "};"
        );
    }

    /** A JSON string literal, also safe inside a script: no raw line separators or {@code </}. */
    static String quote(@Nullable String value) {
        if (value == null) return "null";
        StringBuilder out = new StringBuilder(value.length() + 2).append('"');
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                case '<' -> out.append("\\u003c");
                case ' ' -> out.append("\\u2028");
                case ' ' -> out.append("\\u2029");
                default -> {
                    if (c < 0x20) out.append(String.format("\\u%04x", (int) c));
                    else out.append(c);
                }
            }
        }
        return out.append('"').toString();
    }
}
