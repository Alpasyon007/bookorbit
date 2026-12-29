package app.bookorbitpp.android;

import android.content.Intent;
import android.os.Bundle;
import android.view.ActionMode;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import app.bookorbitpp.android.audio.AudioPlaybackPlugin;
import app.bookorbitpp.android.audio.PlayerPlugin;
import app.bookorbitpp.android.back.BackPlugin;
import app.bookorbitpp.android.downloads.DownloadsPlugin;
import app.bookorbitpp.android.downloads.StorageAccess;
import app.bookorbitpp.android.downloads.WebDownloads;
import app.bookorbitpp.android.files.SharedFilesPlugin;
import app.bookorbitpp.android.net.ApiProxy;
import app.bookorbitpp.android.net.AppGlobalsScript;
import app.bookorbitpp.android.net.HttpPlugin;
import app.bookorbitpp.android.net.ServerConnection;
import app.bookorbitpp.android.net.StashStore;
import app.bookorbitpp.android.net.WebViewCookieHandler;
import app.bookorbitpp.android.offline.OfflineModule;
import app.bookorbitpp.android.offline.OfflinePlugin;
import app.bookorbitpp.android.selection.QuietSelection;
import app.bookorbitpp.android.selection.QuietSelectionPlugin;
import app.bookorbitpp.android.share.SharePlugin;
import app.bookorbitpp.android.signin.SignInFlow;
import app.bookorbitpp.android.text.TextRecognitionPlugin;
import app.bookorbitpp.android.update.AppUpdatePlugin;
import app.bookorbitpp.android.widget.WidgetIntents;
import app.bookorbitpp.android.widget.WidgetPlugin;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.CapConfig;

/** The bundled web client at the local origin; its {@code /api} calls are answered natively, from downloads or the server. */
public class MainActivity extends BridgeActivity implements StorageAccess.Host, QuietSelection.Host {

    // Registers an activity result launcher, which has to happen before the activity starts.
    private final StorageAccess storage = new StorageAccess(this);
    private final QuietSelection quietSelection = new QuietSelection();
    private final Runnable serverChanged = () -> runOnUiThread(this::refreshGlobals);
    private ServerConnection connection;
    private String appOrigin;
    private AppGlobalsScript globals;
    private SignInFlow signIn;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        OfflineModule.install(this);
        connection = ServerConnection.get(this);
        config = CapConfig.loadDefault(this);
        appOrigin = config.getAndroidScheme() + "://" + config.getHostname();
        connection.setAppOrigin(appOrigin);
        registerPlugin(ServerConfigPlugin.class);
        registerPlugin(HttpPlugin.class);
        registerPlugin(OfflinePlugin.class);
        registerPlugin(AudioPlaybackPlugin.class);
        registerPlugin(PlayerPlugin.class);
        registerPlugin(TextRecognitionPlugin.class);
        registerPlugin(SharePlugin.class);
        registerPlugin(DownloadsPlugin.class);
        registerPlugin(SharedFilesPlugin.class);
        registerPlugin(WidgetPlugin.class);
        registerPlugin(app.bookorbitpp.android.systembars.ImmersiveModePlugin.class);
        registerPlugin(QuietSelectionPlugin.class);
        registerPlugin(BackPlugin.class);
        registerPlugin(AppUpdatePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // No WebView on this device: Capacitor shows its own notice and there is nothing to wire up.
        if (bridge == null) return;
        // Capacitor's cookie plugin installed its own handler while the bridge loaded.
        WebViewCookieHandler.install();
        WebView webView = bridge.getWebView();
        connection.setUserAgent(webView.getSettings().getUserAgentString());
        webView.setDownloadListener(new WebDownloads(this, webView, storage, connection, appOrigin));
        signIn = new SignInFlow(this, bridge, connection, appOrigin);
        ApiProxy proxy = new ApiProxy(connection, StashStore.shared(getCacheDir()));
        bridge.setWebViewClient(new ShellWebViewClient(bridge, signIn, proxy, connection, globals, quietSelection, appOrigin));
        connection.addServerChangeListener(serverChanged);
        if (signIn.handleIntent(getIntent())) setIntent(new Intent(this, MainActivity.class).setAction(Intent.ACTION_MAIN));
        // A restored activity reloads its own page; the route belonged to the launch that created it.
        if (savedInstanceState == null) openRoute(getIntent());
    }

    /** The bridge loads the app as soon as it exists, so the global goes in first. */
    @Override
    protected void load() {
        WebView webView = findViewById(com.getcapacitor.android.R.id.webview);
        globals = new AppGlobalsScript(webView, connection, appOrigin, ServerConnection.appVersion(this));
        globals.install();
        super.load();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (connection != null) connection.probeSoon();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (signIn != null) signIn.handleIntent(intent);
        openRoute(intent);
    }

    @Override
    public void onDestroy() {
        if (connection != null) connection.removeServerChangeListener(serverChanged);
        super.onDestroy();
    }

    @Override
    public StorageAccess storageAccess() {
        return storage;
    }

    @Override
    public QuietSelection quietSelection() {
        return quietSelection;
    }

    /** Text selection in a reader starts without the system toolbar, so the reader's own menu shows. */
    @Override
    public ActionMode onWindowStartingActionMode(ActionMode.Callback callback, int type) {
        ActionMode quiet = quietSelection.startActionMode(this, callback, type);
        return quiet != null ? quiet : super.onWindowStartingActionMode(callback, type);
    }

    private void refreshGlobals() {
        if (globals != null && !isDestroyed()) globals.install();
    }

    /** A home-screen widget tap: the client route it names, at the app origin. */
    private void openRoute(Intent intent) {
        String route = WidgetIntents.route(intent);
        if (route != null && bridge != null) bridge.getWebView().loadUrl(appOrigin + route);
    }
}
