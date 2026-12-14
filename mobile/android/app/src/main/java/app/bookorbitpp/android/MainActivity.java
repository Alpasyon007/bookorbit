package app.bookorbitpp.android;

import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import app.bookorbitpp.android.audio.AudioPlaybackPlugin;
import app.bookorbitpp.android.downloads.DownloadsPlugin;
import app.bookorbitpp.android.downloads.StorageAccess;
import app.bookorbitpp.android.downloads.WebDownloads;
import app.bookorbitpp.android.files.SharedFilesPlugin;
import app.bookorbitpp.android.share.SharePlugin;
import app.bookorbitpp.android.signin.SignInFlow;
import app.bookorbitpp.android.text.TextRecognitionPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity implements StorageAccess.Host {

    /** The server's service worker answers this from its cached app shell, so it opens without a connection. */
    private static final String OFFLINE_START_PATH = "/downloads?bookorbit-offline=1";

    // Registers an activity result launcher, which has to happen before the activity starts.
    private final StorageAccess storage = new StorageAccess(this);
    private SignInFlow signIn;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(ServerConfigPlugin.class);
        registerPlugin(AudioPlaybackPlugin.class);
        registerPlugin(TextRecognitionPlugin.class);
        registerPlugin(SharePlugin.class);
        registerPlugin(DownloadsPlugin.class);
        registerPlugin(SharedFilesPlugin.class);
        // Without a saved server the bundled connect screen loads instead.
        String server = ServerStore.current(this);
        if (server != null) config = ServerStore.configFor(this, server, isOffline() ? OFFLINE_START_PATH : null);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // No WebView on this device: Capacitor shows its own notice and there is nothing to wire up.
        if (bridge == null) return;
        bridge.getWebView().setDownloadListener(new WebDownloads(this, bridge.getWebView(), storage, server));
        if (server == null) return;
        signIn = new SignInFlow(this, bridge, server);
        bridge.setWebViewClient(new ShellWebViewClient(bridge, signIn));
        if (signIn.handleIntent(getIntent())) setIntent(new Intent(this, MainActivity.class).setAction(Intent.ACTION_MAIN));
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (signIn != null) signIn.handleIntent(intent);
    }

    private boolean isOffline() {
        ConnectivityManager connectivity = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        Network network = connectivity == null ? null : connectivity.getActiveNetwork();
        NetworkCapabilities capabilities = network == null ? null : connectivity.getNetworkCapabilities(network);
        // INTERNET, not VALIDATED: a server on a LAN without internet access is still reachable.
        return capabilities == null || !capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    @Override
    public StorageAccess storageAccess() {
        return storage;
    }
}
