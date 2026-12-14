package app.bookorbitpp.android.audio;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import androidx.annotation.MainThread;
import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import app.bookorbitpp.android.net.ServerConnection;
import com.google.common.util.concurrent.FutureCallback;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;
import com.google.common.util.concurrent.ListeningExecutorService;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * The audiobook engine: one ExoPlayer playing a book's tracks, the sleep timer, places for progress
 * sync and the widget broadcast. Owned by {@link PlaybackService}; remote controls (the plugin,
 * the session) reach it on the main thread through {@link #current()}.
 */
@MainThread
@OptIn(markerClass = UnstableApi.class)
final class AudioEngine implements BookSessionPlayer.Host {

    /** What the service does about the engine's changes. */
    interface Hooks {
        /** Skip intervals or speed changed: the notification and car buttons follow. */
        void onButtonsChanged();

        /** The book was released; the service may stop. */
        void onStopped();
    }

    private static final String TAG = "BookOrbitAudio";
    private static final long TICK_MS = 1_000;
    private static final AudioAttributes SPEECH = new AudioAttributes.Builder()
        .setUsage(C.USAGE_MEDIA)
        .setContentType(C.AUDIO_CONTENT_TYPE_SPEECH)
        .build();

    @Nullable
    private static AudioEngine current;

    private final Context context;
    private final ServerConnection connection;
    private final ListeningExecutorService io;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final AudioPrefs prefs;
    private final Covers covers;
    private final BookResolver resolver;
    private final ProgressSync sync;
    private final ExoPlayer exo;
    private final BookSessionPlayer sessionPlayer;
    private final SleepTimer sleep = new SleepTimer();
    private final Runnable tick = this::tick;
    private final Runnable seekSettled = this::recordPlace;
    private final Runnable sleepCheck = this::checkSleepTimer;
    private final Hooks hooks;

    @Nullable
    private PlayerSpec book;

    private BookTimeline timeline = new BookTimeline(List.of(), List.of());

    @Nullable
    private byte[] artwork;

    private long skipBackMs;
    private long skipForwardMs;
    /** Something was heard, or the listener moved, since the last place was recorded. */
    private boolean dirty;
    /** The next seek is the engine's own (a load) and is not the listener moving. */
    private boolean quietSeek;
    private boolean ticking;
    private long lastWriteAt;
    private long lastBroadcastAt;
    private int generation;

    AudioEngine(Context context, ListeningExecutorService io, Hooks hooks) {
        this.context = context.getApplicationContext();
        this.io = io;
        this.hooks = hooks;
        connection = ServerConnection.get(this.context);
        prefs = new AudioPrefs(this.context);
        ApiReader reader = new ApiReader(connection);
        covers = new Covers(reader);
        resolver = new BookResolver(reader, prefs);
        sync = ProgressSync.get(this.context);
        skipBackMs = prefs.skipBackMs();
        skipForwardMs = prefs.skipForwardMs();
        exo = new ExoPlayer.Builder(this.context)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(TrackDataSource.factory(this.context, connection)))
            .setAudioAttributes(SPEECH, /* handleAudioFocus= */ true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build();
        exo.setPlaybackParameters(new PlaybackParameters(prefs.speed()));
        exo.addListener(new ExoListener());
        sessionPlayer = new BookSessionPlayer(exo, this);
        current = this;
        sync.flushSoon();
    }

    @Nullable
    static AudioEngine current() {
        return current;
    }

    Player sessionPlayer() {
        return sessionPlayer;
    }

    // Remote control API

    PlayerState load(PlayerSpec spec) {
        long started = SystemClock.elapsedRealtime();
        boolean same = book != null && book.sameTracks(spec) && exo.getMediaItemCount() == spec.tracks().size();
        if (!same && book != null) recordPlace();
        boolean coverChanged = book == null || !same || !Objects.equals(book.coverPath(), spec.coverPath());
        book = spec;
        prefs.setLastBook(spec);
        prefs.setTracked(spec.bookId(), spec.syncProgress());
        prefs.setSkips(spec.skipBackMs(), spec.skipForwardMs());
        skipBackMs = spec.skipBackMs();
        skipForwardMs = spec.skipForwardMs();
        BookTimeline next = new BookTimeline(spec.tracks(), spec.chapters());
        if (same) learnCurrentDuration(next);
        timeline = next;
        if (!same) {
            generation++;
            List<MediaItem> items = new ArrayList<>(spec.tracks().size());
            for (PlayerSpec.Track track : spec.tracks()) {
                items.add(new MediaItem.Builder().setMediaId(track.assetId()).setUri(TrackDataSource.uriFor(connection, track.url())).build());
            }
            exo.setMediaItems(items, spec.startIndex(), spec.startPositionMs());
            exo.prepare();
            dirty = false;
            lastWriteAt = SystemClock.elapsedRealtime();
        } else if (!exo.isPlaying() && !atPlace(spec.startIndex(), spec.startPositionMs())) {
            quietSeek = true;
            exo.seekTo(spec.startIndex(), spec.startPositionMs());
        }
        if (coverChanged) {
            artwork = null;
            loadArtwork(spec);
        }
        exo.setPlaybackParameters(new PlaybackParameters(spec.speed()));
        exo.setVolume(spec.volume());
        if (spec.syncProgress()) sync.begin(spec.bookId(), spec.manifestRevision(), spec.baseRevision());
        if (spec.autoplay()) play();
        else if (!same) exo.setPlayWhenReady(false);
        Log.i(
            TAG,
            "[audio.load] [end] bookId=" + spec.bookId() + " durationMs=" + (SystemClock.elapsedRealtime() - started) + " tracks=" +
            spec.tracks().size() + " reused=" + same + " autoplay=" + spec.autoplay() + " - book loaded"
        );
        sessionPlayer.refresh();
        hooks.onButtonsChanged();
        broadcast();
        emitState();
        return state();
    }

    /** Resolves and plays a book with no view around (widget, car); {@code onFailure} runs on the main thread. */
    void playBook(long bookId, Runnable onFailure) {
        if (book != null && book.bookId() == bookId) {
            play();
            return;
        }
        Futures.addCallback(
            resolve(bookId),
            new FutureCallback<>() {
                @Override
                public void onSuccess(PlayerSpec spec) {
                    load(spec);
                }

                @Override
                public void onFailure(Throwable failed) {
                    Log.w(TAG, "[audio.play_book] [fail] bookId=" + bookId + " errorClass=" + failed.getClass().getSimpleName() + " - book not started");
                    onFailure.run();
                }
            },
            handler::post
        );
    }

    ListenableFuture<PlayerSpec> resolve(long bookId) {
        return io.submit(() -> resolver.resolve(bookId));
    }

    void play() {
        if (book == null) return;
        int state = exo.getPlaybackState();
        if (state == Player.STATE_IDLE) exo.prepare();
        if (state == Player.STATE_ENDED) {
            quietSeek = true;
            exo.seekTo(0, 0);
        }
        exo.play();
    }

    void pause() {
        exo.pause();
    }

    void seekTo(int index, long positionMs) {
        if (book == null) return;
        exo.seekTo(Math.max(0, Math.min(index, exo.getMediaItemCount() - 1)), Math.max(0, positionMs));
    }

    void setSpeed(float speed) {
        exo.setPlaybackParameters(new PlaybackParameters(PlayerSpec.clampSpeed(speed)));
    }

    void setVolume(float volume) {
        exo.setVolume(Math.max(0f, Math.min(1f, volume)));
    }

    void setSkipIntervals(long backMs, long forwardMs) {
        skipBackMs = Math.max(PlayerSpec.MIN_SKIP_MS, backMs);
        skipForwardMs = Math.max(PlayerSpec.MIN_SKIP_MS, forwardMs);
        prefs.setSkips(skipBackMs, skipForwardMs);
        sessionPlayer.refresh();
        hooks.onButtonsChanged();
    }

    void sleepAfter(long durationMs, long rewindMs) {
        sleep.startDuration(SystemClock.elapsedRealtime(), durationMs, rewindMs);
        sleepChanged();
    }

    void sleepAtChapterEnd(long chapterEndMs, long rewindMs) {
        sleep.startEndOfChapter(chapterEndMs, rewindMs);
        sleepChanged();
    }

    void sleepOff() {
        sleep.off();
        sleepChanged();
    }

    void extendSleep(long addMs) {
        if (sleep.extend(addMs)) sleepChanged();
    }

    /** Sends the place and releases the book. */
    void stop() {
        PlayerSpec stopped = book;
        if (stopped == null) return;
        recordPlace();
        long position = absolutePosition();
        Long total = timeline.totalMs();
        release(false);
        NowPlaying.send(context, stopped, false, position, total == null ? 0 : total);
        Log.i(TAG, "[audio.stop] [end] bookId=" + stopped.bookId() + " - book released");
        sessionPlayer.refresh();
        emitState();
        hooks.onStopped();
    }

    PlayerState state() {
        long now = System.currentTimeMillis();
        float speed = exo.getPlaybackParameters().speed;
        if (book == null || exo.getMediaItemCount() == 0) return PlayerState.idle(speed, exo.getVolume(), now);
        int index = exo.getCurrentMediaItemIndex();
        long position = Math.max(0, exo.getCurrentPosition());
        Long duration = timeline.trackDuration(index);
        if (duration == null && exo.getDuration() != C.TIME_UNSET) duration = exo.getDuration();
        int playbackState = exo.getPlaybackState();
        PlaybackException error = exo.getPlayerError();
        return new PlayerState(
            book.bookId(),
            index,
            position,
            duration,
            playingIntent(),
            playbackState == Player.STATE_BUFFERING,
            speed,
            exo.getVolume(),
            sleep.remainingMs(SystemClock.elapsedRealtime()),
            error == null ? null : error.getErrorCodeName(),
            now
        );
    }

    float speed() {
        return exo.getPlaybackParameters().speed;
    }

    /** Called when the service goes away: the place is sent, the player released. */
    void destroy() {
        PlayerSpec playing = book;
        if (playing != null) {
            recordPlace();
            Long total = timeline.totalMs();
            NowPlaying.send(context, playing, false, absolutePosition(), total == null ? 0 : total);
        }
        release(true);
        handler.removeCallbacksAndMessages(null);
        sessionPlayer.release();
        if (current == this) current = null;
        PlayerEvents.state(PlayerState.idle(1f, 1f, System.currentTimeMillis()));
    }

    // Session host

    @Nullable
    @Override
    public PlayerSpec book() {
        return book;
    }

    @Override
    public BookTimeline timeline() {
        return timeline;
    }

    @Nullable
    @Override
    public byte[] artwork() {
        return artwork;
    }

    @Override
    public long absolutePosition() {
        if (book == null || exo.getMediaItemCount() == 0) return 0;
        return timeline.absolute(exo.getCurrentMediaItemIndex(), Math.max(0, exo.getCurrentPosition()));
    }

    @Override
    public long skipBackMs() {
        return skipBackMs;
    }

    @Override
    public long skipForwardMs() {
        return skipForwardMs;
    }

    @Override
    public void skipBack() {
        seekAbsolute(absolutePosition() - skipBackMs);
    }

    @Override
    public void skipForward() {
        seekAbsolute(absolutePosition() + skipForwardMs);
    }

    @Override
    public void seekAbsolute(long absoluteMs) {
        if (book == null) return;
        BookTimeline.Place place = timeline.locate(timeline.clamp(absoluteMs));
        exo.seekTo(place.index(), place.positionMs());
    }

    @Override
    public boolean loadFromSession(List<MediaItem> items) {
        if (items.size() != 1) return false;
        MediaItem item = items.get(0);
        Object tag = item.localConfiguration == null ? null : item.localConfiguration.tag;
        if (tag instanceof PlayerSpec spec) {
            load(spec);
            return true;
        }
        return book != null && book.bookId() == LibraryTree.bookId(item.mediaId);
    }

    @Override
    public void onSessionStop() {
        recordPlace();
    }

    void previousChapter() {
        seekAbsolute(timeline.previousChapterTarget(absolutePosition()));
    }

    void nextChapter() {
        Long target = timeline.nextChapterTarget(absolutePosition());
        if (target != null) seekAbsolute(target);
    }

    void cycleSpeed() {
        setSpeed(SpeedSteps.next(speed()));
    }

    // Internals

    private void release(boolean releasing) {
        handler.removeCallbacks(seekSettled);
        handler.removeCallbacks(sleepCheck);
        handler.removeCallbacks(tick);
        ticking = false;
        sleep.off();
        if (!releasing) {
            exo.stop();
            exo.clearMediaItems();
        }
        book = null;
        artwork = null;
        timeline = new BookTimeline(List.of(), List.of());
        dirty = false;
        generation++;
    }

    /** Hands the place to progress sync if the listener heard or moved anything since the last one. */
    private void recordPlace() {
        handler.removeCallbacks(seekSettled);
        lastWriteAt = SystemClock.elapsedRealtime();
        PlayerSpec current = book;
        if (current == null || !dirty || !current.syncProgress() || exo.getMediaItemCount() == 0) return;
        dirty = false;
        int index = exo.getCurrentMediaItemIndex();
        long position = Math.max(0, exo.getCurrentPosition());
        Long duration = timeline.trackDuration(index);
        if (duration != null) position = Math.min(position, duration);
        long absolute = timeline.absolute(index, position);
        Long total = timeline.totalMs();
        Double percentage = total == null || total <= 0 ? null : Math.min(100.0, absolute * 100.0 / total);
        sync.record(current.bookId(), current.manifestRevision(), current.tracks().get(index).assetId(), position, percentage);
    }

    private boolean playingIntent() {
        int state = exo.getPlaybackState();
        return exo.getPlayWhenReady() &&
            exo.getPlaybackSuppressionReason() == Player.PLAYBACK_SUPPRESSION_REASON_NONE &&
            state != Player.STATE_ENDED &&
            state != Player.STATE_IDLE;
    }

    private boolean atPlace(int index, long positionMs) {
        return exo.getCurrentMediaItemIndex() == index && Math.abs(exo.getCurrentPosition() - positionMs) < 1_000;
    }

    private void learnCurrentDuration(BookTimeline target) {
        long duration = exo.getDuration();
        if (duration != C.TIME_UNSET) target.learnTrackDuration(exo.getCurrentMediaItemIndex(), duration);
    }

    private void loadArtwork(PlayerSpec spec) {
        String path = spec.coverPath();
        if (path == null) return;
        int expected = generation;
        io.execute(() -> {
            byte[] bytes = covers.load(path, Covers.PLAYER_PX);
            handler.post(() -> {
                if (expected != generation || book == null || book.bookId() != spec.bookId()) return;
                artwork = bytes;
                sessionPlayer.refresh();
            });
        });
    }

    private void sleepChanged() {
        scheduleSleepCheck();
        updateTicker();
        emitState();
    }

    private void scheduleSleepCheck() {
        handler.removeCallbacks(sleepCheck);
        long delay = sleep.nextCheckDelay(SystemClock.elapsedRealtime(), absolutePosition(), speed(), exo.isPlaying());
        if (delay >= 0) handler.postDelayed(sleepCheck, delay);
    }

    private void checkSleepTimer() {
        long absolute = absolutePosition();
        if (!sleep.due(SystemClock.elapsedRealtime(), absolute)) {
            scheduleSleepCheck();
            return;
        }
        PlayerSpec current = book;
        boolean wasPlaying = exo.getPlayWhenReady();
        long rest = timeline.clamp(sleep.restingPosition(absolute));
        sleep.off();
        if (current != null && wasPlaying) {
            // Seek first: the pause then records the place the listener will come back to.
            seekAbsolute(rest);
            exo.pause();
        }
        updateTicker();
        if (current != null) PlayerEvents.sleepTimerFired(current.bookId());
        emitState();
    }

    private void tick() {
        ticking = false;
        long now = SystemClock.elapsedRealtime();
        if (sessionPlayer.chapterChanged()) sessionPlayer.refresh();
        if (exo.isPlaying()) {
            dirty = true;
            if (SyncPolicy.periodicDue(now, lastWriteAt, true)) recordPlace();
            if (now - lastBroadcastAt >= SyncPolicy.PERIODIC_MS) broadcast();
        }
        emitState();
        updateTicker();
    }

    private void updateTicker() {
        boolean wanted = book != null && (playingIntent() || sleep.mode() == SleepTimer.Mode.DURATION);
        if (wanted && !ticking) {
            ticking = true;
            handler.postDelayed(tick, TICK_MS);
        } else if (!wanted && ticking) {
            ticking = false;
            handler.removeCallbacks(tick);
        }
    }

    private void broadcast() {
        PlayerSpec current = book;
        if (current == null) return;
        lastBroadcastAt = SystemClock.elapsedRealtime();
        Long total = timeline.totalMs();
        NowPlaying.send(context, current, playingIntent(), absolutePosition(), total == null ? 0 : total);
    }

    private void emitState() {
        PlayerEvents.state(state());
    }

    private final class ExoListener implements Player.Listener {

        @Override
        public void onEvents(Player player, Player.Events events) {
            if (book != null && events.contains(Player.EVENT_PLAYBACK_STATE_CHANGED) && exo.getPlaybackState() == Player.STATE_READY) {
                if (timeline.learnTrackDuration(exo.getCurrentMediaItemIndex(), exo.getDuration())) sessionPlayer.refresh();
            }
            updateTicker();
            emitState();
        }

        @Override
        public void onIsPlayingChanged(boolean isPlaying) {
            if (isPlaying) dirty = true;
            scheduleSleepCheck();
        }

        @Override
        public void onPlayWhenReadyChanged(boolean playWhenReady, int reason) {
            if (book == null) return;
            if (!playWhenReady) recordPlace();
            broadcast();
        }

        @Override
        public void onMediaItemTransition(@Nullable MediaItem mediaItem, int reason) {
            PlayerSpec current = book;
            if (current == null || reason != Player.MEDIA_ITEM_TRANSITION_REASON_AUTO) return;
            PlayerEvents.trackChanged(current.bookId(), exo.getCurrentMediaItemIndex());
            recordPlace();
        }

        @Override
        public void onPlaybackStateChanged(int playbackState) {
            PlayerSpec current = book;
            if (current == null || playbackState != Player.STATE_ENDED) return;
            recordPlace();
            PlayerEvents.ended(current.bookId());
            broadcast();
        }

        @Override
        public void onPositionDiscontinuity(Player.PositionInfo oldPosition, Player.PositionInfo newPosition, int reason) {
            if (book == null || reason != Player.DISCONTINUITY_REASON_SEEK) return;
            if (quietSeek) {
                quietSeek = false;
            } else {
                dirty = true;
                handler.removeCallbacks(seekSettled);
                handler.postDelayed(seekSettled, SyncPolicy.SEEK_SETTLE_MS);
            }
            sleep.retarget(timeline.chapterEndAt(absolutePosition()));
            scheduleSleepCheck();
        }

        @Override
        public void onPlaybackParametersChanged(PlaybackParameters parameters) {
            prefs.setSpeed(parameters.speed);
            scheduleSleepCheck();
            hooks.onButtonsChanged();
        }
    }
}
