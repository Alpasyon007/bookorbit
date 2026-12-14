package app.bookorbitpp.android.downloads;

import android.app.Activity;
import android.net.Uri;
import android.util.Base64;
import android.webkit.DownloadListener;
import android.webkit.URLUtil;
import android.webkit.WebView;
import app.bookorbitpp.android.FileNames;
import app.bookorbitpp.android.net.AppUrls;
import app.bookorbitpp.android.net.ServerConnection;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * The WebView ignores downloads unless someone listens. http(s) files go to the system
 * DownloadManager with the session cookies, from the server: the app origin's {@code /api} exists
 * only inside the WebView. data: URLs are decoded here; a blob: URL can only be read by the page that
 * made it, so the web client's download helper is asked to send it over.
 */
public final class WebDownloads implements DownloadListener {

    private static final String DEFAULT_NAME = "download";

    private final Activity activity;
    private final WebView webView;
    private final StorageAccess storage;
    private final ServerConnection connection;
    private final String appOrigin;
    private final Executor io = Executors.newSingleThreadExecutor();

    public WebDownloads(Activity activity, WebView webView, StorageAccess storage, ServerConnection connection, String appOrigin) {
        this.activity = activity;
        this.webView = webView;
        this.storage = storage;
        this.connection = connection;
        this.appOrigin = appOrigin;
    }

    @Override
    public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
        String scheme = Uri.parse(url).getScheme();
        switch (scheme == null ? "" : scheme.toLowerCase(Locale.ROOT)) {
            case "http", "https" -> enqueue(url, userAgent, contentDisposition, mimeType);
            case "blob" -> handToPage(url);
            case "data" -> storage.whenWritable(() -> io.execute(() -> saveDataUrl(url)), () -> DownloadNotices.failed(activity));
            default -> DownloadNotices.failed(activity);
        }
    }

    private void enqueue(String url, String userAgent, String contentDisposition, String mimeType) {
        String target = AppUrls.toServerUrl(url, appOrigin, connection.origin());
        // Bundled files and API links without a server have nowhere to be downloaded from.
        if (target == null || AppUrls.sameOrigin(target, appOrigin)) {
            DownloadNotices.failed(activity);
            return;
        }
        String suggested = FileNames.fromContentDisposition(contentDisposition);
        if (suggested == null) suggested = URLUtil.guessFileName(target, contentDisposition, mimeType);
        String name = PublicDownloads.withExtension(FileNames.sanitize(suggested, DEFAULT_NAME), mimeType);
        storage.whenWritable(
            () -> {
                try {
                    PublicDownloads.enqueue(activity, target, name, mimeType, userAgent);
                    DownloadNotices.started(activity, name);
                } catch (RuntimeException refused) {
                    DownloadNotices.failed(activity);
                }
            },
            () -> DownloadNotices.failed(activity)
        );
    }

    private void handToPage(String url) {
        if (!AppUrls.sameOrigin(webView.getUrl(), appOrigin)) {
            DownloadNotices.failed(activity);
            return;
        }
        String script =
            "(function(u){var d=window.__bookorbitppDownloads;if(!d||typeof d.saveUrl!=='function')return false;d.saveUrl(u);return true})(" +
            JSONObject.quote(url) +
            ")";
        webView.evaluateJavascript(script, (result) -> {
            if (!"true".equals(result)) DownloadNotices.failed(activity);
        });
    }

    private void saveDataUrl(String url) {
        int comma = url.indexOf(',');
        if (comma < 0) {
            DownloadNotices.failed(activity);
            return;
        }
        String meta = url.substring("data:".length(), comma);
        boolean base64 = meta.toLowerCase(Locale.ROOT).endsWith(";base64");
        String mimeType = meta.contains(";") ? meta.substring(0, meta.indexOf(';')) : meta;
        if (mimeType.isEmpty()) mimeType = "text/plain";
        PublicDownloads.Target target = null;
        try {
            String payload = url.substring(comma + 1);
            byte[] bytes = base64 ? Base64.decode(payload, Base64.DEFAULT) : Uri.decode(payload).getBytes(StandardCharsets.UTF_8);
            String name = PublicDownloads.withExtension(DEFAULT_NAME, mimeType);
            target = PublicDownloads.create(activity, name, mimeType);
            target.output().write(bytes);
            Uri saved = target.publish();
            DownloadNotices.saved(activity, target.name(), saved, PublicDownloads.mimeType(name, mimeType));
        } catch (IOException | RuntimeException failed) {
            if (target != null) target.discard();
            DownloadNotices.failed(activity);
        }
    }
}
