package app.bookorbitpp.android.audio;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Bundle;
import android.util.Log;
import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.session.CommandButton;
import androidx.media3.session.DefaultMediaNotificationProvider;
import androidx.media3.session.MediaLibraryService;
import androidx.media3.session.MediaSession;
import androidx.media3.session.SessionCommand;
import app.bookorbitpp.android.MainActivity;
import app.bookorbitpp.android.R;
import app.bookorbitpp.android.offline.OfflineModule;
import com.google.common.collect.ImmutableList;
import com.google.common.util.concurrent.ListeningExecutorService;
import com.google.common.util.concurrent.MoreExecutors;
import java.util.concurrent.Executors;

/**
 * The audiobook engine's home: a media library service that owns the {@link AudioEngine}, its
 * media session, the playback notification and the Android Auto library. It keeps playing with
 * the app closed; the plugin, the car and the widget are all remote controls.
 */
@OptIn(markerClass = UnstableApi.class)
public class PlaybackService extends MediaLibraryService {

    /** The widget starts a book with this action and a {@code bookId} (long) extra. */
    public static final String ACTION_PLAY_BOOK = "app.bookorbitpp.android.action.PLAY_BOOK";
    public static final String EXTRA_BOOK_ID = "bookId";

    private static final String TAG = "BookOrbitAudio";
    private static final String CHANNEL_ID = "audiobook_playback";
    private static final int NOTIFICATION_ID = 1001;
    private static final int IO_THREADS = 3;

    private ListeningExecutorService io;
    private ListeningExecutorService art;
    private AudioEngine engine;
    private MediaLibrarySession session;
    private String buttonsKey = "";

    @Override
    public void onCreate() {
        super.onCreate();
        // Without the activity (car, widget) nothing else has opened the store the downloads are found in.
        OfflineModule.install(this);
        io = MoreExecutors.listeningDecorator(Executors.newFixedThreadPool(IO_THREADS));
        art = MoreExecutors.listeningDecorator(Executors.newFixedThreadPool(IO_THREADS));
        engine = new AudioEngine(this, io, new EngineHooks());
        session = new MediaLibrarySession.Builder(this, engine.sessionPlayer(), new LibraryCallback(this, engine, io, art))
            .setSessionActivity(openAppIntent())
            .build();

        DefaultMediaNotificationProvider notifications = new DefaultMediaNotificationProvider.Builder(this)
            .setChannelId(CHANNEL_ID)
            .setChannelName(R.string.audio_playback_channel)
            .setNotificationId(NOTIFICATION_ID)
            .build();
        notifications.setSmallIcon(R.drawable.ic_stat_audiobook);
        setMediaNotificationProvider(notifications);
        setShowNotificationForIdlePlayer(SHOW_NOTIFICATION_FOR_IDLE_PLAYER_NEVER);
        updateButtons();
    }

    @Nullable
    @Override
    public MediaLibrarySession onGetSession(MediaSession.ControllerInfo controllerInfo) {
        return session;
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        int result = super.onStartCommand(intent, flags, startId);
        if (intent != null && ACTION_PLAY_BOOK.equals(intent.getAction())) playBook(intent.getLongExtra(EXTRA_BOOK_ID, -1));
        return result;
    }

    @Override
    public void onDestroy() {
        engine.destroy();
        session.release();
        io.shutdown();
        art.shutdown();
        super.onDestroy();
    }

    /** The widget's play button: works with no activity, from the downloaded copy or the server. */
    private void playBook(long bookId) {
        if (bookId <= 0) return;
        Log.i(TAG, "[audio.play_book] [start] bookId=" + bookId + " - starting from the widget");
        holdForeground();
        engine.playBook(bookId, this::releaseForeground);
    }

    /**
     * A start from the widget may be a foreground-service start, which must show a notification
     * within seconds; loading the book can take longer, so a placeholder holds the slot that the
     * media notification then replaces.
     */
    @SuppressLint("InlinedApi") // ServiceCompat ignores the type below Android 10.
    private void holdForeground() {
        if (isPlaybackOngoing()) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null && manager.getNotificationChannel(CHANNEL_ID) == null) {
            manager.createNotificationChannel(new NotificationChannel(CHANNEL_ID, getString(R.string.audio_playback_channel), NotificationManager.IMPORTANCE_LOW));
        }
        Notification loading = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_audiobook)
            .setContentTitle(getString(R.string.audio_loading))
            .setContentIntent(openAppIntent())
            .setSilent(true)
            .setOngoing(true)
            .build();
        try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, loading, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } catch (RuntimeException refused) {
            Log.w(TAG, "[audio.play_book] [fail] errorClass=" + refused.getClass().getSimpleName() + " - foreground refused");
        }
    }

    private void releaseForeground() {
        if (isPlaybackOngoing()) return;
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        if (engine.book() == null) stopSelf();
    }

    /** Skip buttons take the previous/next slots (labelled with the listener's intervals); chapters and speed go in the overflow. */
    private void updateButtons() {
        if (session == null) return;
        long back = engine.skipBackMs();
        long forward = engine.skipForwardMs();
        String speed = SpeedSteps.label(engine.speed());
        String key = back + "/" + forward + "/" + speed;
        if (key.equals(buttonsKey)) return;
        buttonsKey = key;
        session.setMediaButtonPreferences(
            ImmutableList.of(
                new CommandButton.Builder(skipBackIcon(back))
                    .setPlayerCommand(Player.COMMAND_SEEK_BACK)
                    .setDisplayName(getString(R.string.audio_playback_skip_back))
                    .setSlots(CommandButton.SLOT_BACK)
                    .build(),
                new CommandButton.Builder(skipForwardIcon(forward))
                    .setPlayerCommand(Player.COMMAND_SEEK_FORWARD)
                    .setDisplayName(getString(R.string.audio_playback_skip_forward))
                    .setSlots(CommandButton.SLOT_FORWARD)
                    .build(),
                customButton(CommandButton.ICON_PREVIOUS, LibraryCallback.ACTION_PREVIOUS_CHAPTER, getString(R.string.audio_previous_chapter)),
                customButton(CommandButton.ICON_NEXT, LibraryCallback.ACTION_NEXT_CHAPTER, getString(R.string.audio_next_chapter)),
                customButton(CommandButton.ICON_PLAYBACK_SPEED, LibraryCallback.ACTION_SPEED, getString(R.string.audio_speed, speed))
            )
        );
    }

    private static CommandButton customButton(int icon, String action, String label) {
        return new CommandButton.Builder(icon)
            .setSessionCommand(new SessionCommand(action, Bundle.EMPTY))
            .setDisplayName(label)
            .setSlots(CommandButton.SLOT_OVERFLOW)
            .build();
    }

    private static int skipBackIcon(long ms) {
        return switch ((int) (ms / 1000)) {
            case 5 -> CommandButton.ICON_SKIP_BACK_5;
            case 10 -> CommandButton.ICON_SKIP_BACK_10;
            case 15 -> CommandButton.ICON_SKIP_BACK_15;
            case 30 -> CommandButton.ICON_SKIP_BACK_30;
            default -> CommandButton.ICON_SKIP_BACK;
        };
    }

    private static int skipForwardIcon(long ms) {
        return switch ((int) (ms / 1000)) {
            case 5 -> CommandButton.ICON_SKIP_FORWARD_5;
            case 10 -> CommandButton.ICON_SKIP_FORWARD_10;
            case 15 -> CommandButton.ICON_SKIP_FORWARD_15;
            case 30 -> CommandButton.ICON_SKIP_FORWARD_30;
            default -> CommandButton.ICON_SKIP_FORWARD;
        };
    }

    private PendingIntent openAppIntent() {
        Intent intent = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private final class EngineHooks implements AudioEngine.Hooks {

        @Override
        public void onButtonsChanged() {
            updateButtons();
        }

        @Override
        public void onStopped() {
            if (!isPlaybackOngoing()) stopSelf();
        }
    }
}
