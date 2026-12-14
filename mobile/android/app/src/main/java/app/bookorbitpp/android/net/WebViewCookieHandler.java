package app.bookorbitpp.android.net;

import android.webkit.CookieManager;
import java.net.CookieHandler;
import java.net.URI;
import java.util.Collections;
import java.util.List;
import java.util.Map;

/**
 * Makes every HttpURLConnection in the app use the WebView's cookie jar, keyed by the request's own
 * URL. Capacitor installs a handler of its own while the bridge loads, which also files a server's
 * cookies under the app origin and adds a second Cookie header to requests that set one, so this
 * one is put back afterwards.
 */
public final class WebViewCookieHandler extends CookieHandler {

    private static final WebViewCookieHandler INSTANCE = new WebViewCookieHandler();

    private WebViewCookieHandler() {}

    public static void install() {
        if (CookieHandler.getDefault() != INSTANCE) CookieHandler.setDefault(INSTANCE);
    }

    @Override
    public Map<String, List<String>> get(URI uri, Map<String, List<String>> requestHeaders) {
        String cookies = CookieManager.getInstance().getCookie(uri.toString());
        if (cookies == null || cookies.isEmpty()) return Collections.emptyMap();
        return Collections.singletonMap("Cookie", Collections.singletonList(cookies));
    }

    @Override
    public void put(URI uri, Map<String, List<String>> responseHeaders) {
        CookieManager manager = null;
        String url = uri.toString();
        for (Map.Entry<String, List<String>> header : responseHeaders.entrySet()) {
            String name = header.getKey();
            if (name == null || !(name.equalsIgnoreCase("Set-Cookie") || name.equalsIgnoreCase("Set-Cookie2"))) continue;
            for (String value : header.getValue()) {
                if (manager == null) manager = CookieManager.getInstance();
                manager.setCookie(url, value);
            }
        }
        // Rotated refresh tokens must survive the process being killed right after.
        if (manager != null) manager.flush();
    }
}
