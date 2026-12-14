package app.bookorbitpp.android;

import android.graphics.Bitmap;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import app.bookorbitpp.android.signin.SignInFlow;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

/** Capacitor's client, with OIDC sign-in navigations decided by {@link SignInFlow} first. */
final class ShellWebViewClient extends BridgeWebViewClient {

    private final SignInFlow signIn;

    ShellWebViewClient(Bridge bridge, SignInFlow signIn) {
        super(bridge);
        this.signIn = signIn;
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Boolean decision = signIn.shouldOverride(request);
        return decision != null ? decision : super.shouldOverrideUrlLoading(view, request);
    }

    @Override
    public void onPageStarted(WebView view, String url, Bitmap favicon) {
        super.onPageStarted(view, url, favicon);
        signIn.onPageStarted(url);
    }
}
