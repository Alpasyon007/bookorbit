package app.bookorbitpp.android;

import android.graphics.Bitmap;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import app.bookorbitpp.android.net.ApiProxy;
import app.bookorbitpp.android.net.AppGlobalsScript;
import app.bookorbitpp.android.net.AppUrls;
import app.bookorbitpp.android.net.ServerConnection;
import app.bookorbitpp.android.selection.QuietSelection;
import app.bookorbitpp.android.signin.SignInFlow;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

/**
 * Capacitor's client, with the app origin's {@code /api} answered by {@link ApiProxy}, main-frame
 * navigations moved between the app and the server, and OIDC sign-in navigations decided by
 * {@link SignInFlow}.
 */
final class ShellWebViewClient extends BridgeWebViewClient {

    private final SignInFlow signIn;
    private final ApiProxy proxy;
    private final ServerConnection connection;
    private final AppGlobalsScript globals;
    private final QuietSelection quietSelection;
    private final String appOrigin;

    ShellWebViewClient(Bridge bridge, SignInFlow signIn, ApiProxy proxy, ServerConnection connection, AppGlobalsScript globals, QuietSelection quietSelection, String appOrigin) {
        super(bridge);
        this.signIn = signIn;
        this.proxy = proxy;
        this.connection = connection;
        this.globals = globals;
        this.quietSelection = quietSelection;
        this.appOrigin = appOrigin;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        if (AppUrls.isAppApiUrl(request.getUrl().toString(), appOrigin)) return proxy.handle(request);
        return super.shouldInterceptRequest(view, request);
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        if (request.isForMainFrame()) {
            AppUrls.Navigation navigation = AppUrls.navigation(request.getUrl().toString(), appOrigin, connection.origin());
            switch (navigation.kind) {
                case CANCEL:
                    return true;
                case ALLOW:
                    return false;
                case REWRITE:
                    String target = navigation.target;
                    // Starting another navigation from inside this callback is unsafe.
                    view.post(() -> view.loadUrl(target));
                    return true;
                default:
                    break;
            }
        }
        Boolean decision = signIn.shouldOverride(request);
        return decision != null ? decision : super.shouldOverrideUrlLoading(view, request);
    }

    @Override
    public void onPageStarted(WebView view, String url, Bitmap favicon) {
        super.onPageStarted(view, url, favicon);
        globals.onPageStarted(url);
        quietSelection.reset();
        signIn.onPageStarted(url);
    }
}
