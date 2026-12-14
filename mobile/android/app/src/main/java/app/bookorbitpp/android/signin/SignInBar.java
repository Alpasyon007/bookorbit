package app.bookorbitpp.android.signin;

import android.app.Activity;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.content.ContextCompat;
import app.bookorbitpp.android.R;

/**
 * A strip above an identity provider's page. The WebView has no address bar, so this names the site
 * the password goes to, and offers the way out: the system browser or back to the server.
 */
final class SignInBar {

    interface Actions {
        void openInBrowser();

        void cancel();
    }

    private final Activity activity;
    private final WebView webView;
    private final Actions actions;
    private LinearLayout bar;
    private TextView host;

    SignInBar(Activity activity, WebView webView, Actions actions) {
        this.activity = activity;
        this.webView = webView;
        this.actions = actions;
    }

    void show(String hostName) {
        if (bar == null) bar = build();
        host.setText(activity.getString(R.string.signin_bar_host, hostName == null ? "" : hostName));
        if (bar.getParent() != null) return;
        ViewGroup parent = (ViewGroup) webView.getParent();
        if (parent == null) return;
        parent.addView(bar, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        bar.post(() -> setWebViewTop(bar.getParent() == null ? 0 : bar.getHeight()));
    }

    void hide() {
        if (bar == null || bar.getParent() == null) return;
        ((ViewGroup) bar.getParent()).removeView(bar);
        setWebViewTop(0);
    }

    boolean isShowing() {
        return bar != null && bar.getParent() != null;
    }

    private void setWebViewTop(int px) {
        if (!(webView.getLayoutParams() instanceof ViewGroup.MarginLayoutParams params)) return;
        if (params.topMargin == px) return;
        params.topMargin = px;
        webView.setLayoutParams(params);
    }

    private LinearLayout build() {
        int pad = dp(8);
        LinearLayout row = new LinearLayout(activity);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(12), pad / 2, pad / 2, pad / 2);
        row.setBackgroundColor(ContextCompat.getColor(activity, R.color.signin_bar_background));
        row.setElevation(dp(4));
        // Taps must not fall through to the page underneath.
        row.setClickable(true);

        ImageView lock = new ImageView(activity);
        lock.setImageResource(R.drawable.ic_signin_lock);
        lock.setImportantForAccessibility(ImageView.IMPORTANT_FOR_ACCESSIBILITY_NO);
        row.addView(lock, new LinearLayout.LayoutParams(dp(18), dp(18)));

        host = new TextView(activity);
        host.setTextColor(ContextCompat.getColor(activity, R.color.signin_bar_text));
        host.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        host.setSingleLine(true);
        host.setEllipsize(TextUtils.TruncateAt.MIDDLE);
        LinearLayout.LayoutParams hostParams = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        hostParams.setMarginStart(dp(10));
        row.addView(host, hostParams);

        Button browser = new Button(activity, null, android.R.attr.borderlessButtonStyle);
        browser.setText(R.string.signin_bar_browser);
        browser.setAllCaps(false);
        browser.setTextColor(ContextCompat.getColor(activity, R.color.signin_bar_action));
        browser.setOnClickListener((view) -> actions.openInBrowser());
        row.addView(browser, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(48)));

        ImageButton close = new ImageButton(activity, null, android.R.attr.borderlessButtonStyle);
        close.setImageResource(R.drawable.ic_signin_close);
        close.setContentDescription(activity.getString(R.string.signin_bar_cancel));
        close.setOnClickListener((view) -> actions.cancel());
        row.addView(close, new LinearLayout.LayoutParams(dp(48), dp(48)));
        return row;
    }

    private int dp(int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }
}
