package app.bookorbitpp.android.signin;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.SystemClock;
import android.webkit.WebBackForwardList;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.webkit.WebViewFeature;
import app.bookorbitpp.android.R;
import app.bookorbitpp.android.net.ServerConnection;
import com.getcapacitor.Bridge;
import java.util.Locale;

/**
 * Keeps an OIDC sign-in inside the app. Capacitor sends every navigation off the app to the system
 * browser, where the provider's redirect back to the server lands without the PKCE verifier the
 * bundled client left in the WebView's session storage. Here a navigation that is an authorization
 * request returning to this server stays in the WebView, and so does the rest of the provider's flow
 * until it returns; the server's callback page is then opened on the app origin instead (see
 * {@code ShellWebViewClient}), where that session storage lives.
 *
 * Capacitor only exposes its bridge to the app origin (web message listener and document-start
 * script), so the provider's pages never reach the native plugins; on a WebView too old for that, the
 * old behaviour stays. Providers that refuse embedded WebViews (Google) and anyone who prefers it get
 * the flow in a Custom Tab instead; the browser copy of the server's callback page then hands the
 * code back through {@link SignInUrls#RESUME_SCHEME}, and the callback finishes here in the WebView.
 */
public final class SignInFlow implements SignInBar.Actions {

    private static final long IDLE_TIMEOUT_MS = 30 * 60_000L;
    private static final long HANDOFF_TTL_MS = 15 * 60_000L;
    private static final String PREFS = "bookorbitpp.signin";
    private static final String KEY_HANDOFF_SERVER = "handoffServer";
    private static final String KEY_HANDOFF_UNTIL = "handoffUntil";

    private final AppCompatActivity activity;
    private final Bridge bridge;
    private final ServerConnection connection;
    private final String appOrigin;
    private final SignInBar bar;
    private final OnBackPressedCallback back = new OnBackPressedCallback(false) {
        @Override
        public void handleOnBackPressed() {
            stepBack();
        }
    };

    private String startUrl;
    private long activeUntil;

    public SignInFlow(AppCompatActivity activity, Bridge bridge, ServerConnection connection, String appOrigin) {
        this.activity = activity;
        this.bridge = bridge;
        this.connection = connection;
        this.appOrigin = appOrigin;
        this.bar = new SignInBar(activity, bridge.getWebView(), this);
        activity.getOnBackPressedDispatcher().addCallback(activity, back);
    }

    /** True to cancel the navigation, false to load it in the WebView, null to leave it to Capacitor. */
    public Boolean shouldOverride(WebResourceRequest request) {
        Uri url = request.getUrl();
        String scheme = url.getScheme() == null ? "" : url.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https")) return null;
        String raw = url.toString();
        if (isHome(raw)) {
            if (isActive()) end();
            return null;
        }
        if (!isActive()) {
            if (!request.isForMainFrame() || !returnsHome(raw) || !bridgeIsolated()) return null;
            startUrl = raw;
        }
        activeUntil = SystemClock.elapsedRealtime() + IDLE_TIMEOUT_MS;
        if (request.isForMainFrame() && SignInUrls.blocksEmbeddedBrowsers(url.getHost())) {
            openInBrowser();
            return true;
        }
        if (request.isForMainFrame()) show(url.getHost());
        return false;
    }

    public void onPageStarted(String url) {
        if (!isActive()) {
            if (bar.isShowing()) end();
            return;
        }
        if (isHome(url)) end();
        else show(Uri.parse(url).getHost());
    }

    /** Finishes a sign-in handed to the browser; true when the intent was that callback. */
    public boolean handleIntent(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return false;
        Uri data = intent.getData();
        if (data == null || !SignInUrls.RESUME_SCHEME.equals(data.getScheme()) || !SignInUrls.RESUME_HOST.equals(data.getHost())) {
            return false;
        }
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return true;
        boolean expected = takeHandoff();
        String target = SignInUrls.resumeUrl(appOrigin, data.getEncodedQuery());
        if (expected && target != null) bridge.getWebView().loadUrl(target);
        else Toast.makeText(activity, R.string.signin_resume_unexpected, Toast.LENGTH_LONG).show();
        return true;
    }

    @Override
    public void openInBrowser() {
        String url = startUrl;
        end();
        if (url == null) return;
        // Also reached from inside a navigation callback, where starting another navigation is unsafe.
        bridge.getWebView().post(this::returnToApp);
        prefs()
            .edit()
            .putString(KEY_HANDOFF_SERVER, currentServer())
            .putLong(KEY_HANDOFF_UNTIL, System.currentTimeMillis() + HANDOFF_TTL_MS)
            .apply();
        try {
            new CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(activity, Uri.parse(url));
            Toast.makeText(activity, R.string.signin_continue_in_browser, Toast.LENGTH_LONG).show();
        } catch (ActivityNotFoundException noBrowser) {
            Toast.makeText(activity, R.string.signin_no_browser, Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public void cancel() {
        end();
        returnToApp();
    }

    private boolean isActive() {
        return startUrl != null && SystemClock.elapsedRealtime() < activeUntil;
    }

    /** The app's own pages and the server's: a sign-in that reaches either has ended. */
    private boolean isHome(String url) {
        String server = connection.origin();
        return SignInUrls.isSameOrigin(url, appOrigin) || (server != null && SignInUrls.isSameOrigin(url, server));
    }

    private boolean returnsHome(String url) {
        String server = connection.origin();
        return (server != null && SignInUrls.isSignInRequest(url, server)) || SignInUrls.isSignInRequest(url, appOrigin);
    }

    private String currentServer() {
        String server = connection.origin();
        return server == null ? "" : server;
    }

    private void show(String host) {
        bar.show(host);
        back.setEnabled(true);
    }

    private void end() {
        startUrl = null;
        activeUntil = 0;
        bar.hide();
        back.setEnabled(false);
    }

    private void stepBack() {
        WebView web = bridge.getWebView();
        if (web.canGoBack()) web.goBack();
        else cancel();
    }

    /** Back to the page the sign-in started from (login or account settings), keeping its session storage. */
    private void returnToApp() {
        WebView web = bridge.getWebView();
        WebBackForwardList history = web.copyBackForwardList();
        for (int index = history.getCurrentIndex(); index >= 0; index--) {
            if (SignInUrls.isSameOrigin(history.getItemAtIndex(index).getUrl(), appOrigin)) {
                if (index != history.getCurrentIndex()) web.goBackOrForward(index - history.getCurrentIndex());
                return;
            }
        }
        web.loadUrl(appOrigin + "/");
    }

    private boolean takeHandoff() {
        SharedPreferences prefs = prefs();
        boolean pending =
            currentServer().equals(prefs.getString(KEY_HANDOFF_SERVER, null)) && System.currentTimeMillis() < prefs.getLong(KEY_HANDOFF_UNTIL, 0);
        prefs.edit().remove(KEY_HANDOFF_SERVER).remove(KEY_HANDOFF_UNTIL).apply();
        return pending;
    }

    /** Mirrors Capacitor's MessageHandler: without a web message listener the bridge is open to every page. */
    private boolean bridgeIsolated() {
        return WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) && !bridge.getConfig().isUsingLegacyBridge();
    }

    private SharedPreferences prefs() {
        return activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
