package app.bookorbitpp.android.audio;

import android.os.Looper;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.SimpleBasePlayer;
import androidx.media3.common.util.UnstableApi;
import com.google.common.collect.ImmutableList;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;

/**
 * A player that plays nothing itself: the WebView's audio element does. It mirrors what the web
 * player reports so the media session can show it, and turns session commands into requests for
 * the web player.
 */
@OptIn(markerClass = UnstableApi.class)
final class RemotePlayer extends SimpleBasePlayer {

    private static final Commands COMMANDS = new Commands.Builder()
        .addAll(
            COMMAND_PLAY_PAUSE,
            COMMAND_PREPARE,
            COMMAND_STOP,
            COMMAND_SEEK_BACK,
            COMMAND_SEEK_FORWARD,
            COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM,
            COMMAND_SEEK_TO_PREVIOUS,
            COMMAND_SEEK_TO_NEXT,
            COMMAND_SET_SPEED_AND_PITCH,
            COMMAND_GET_CURRENT_MEDIA_ITEM,
            COMMAND_GET_METADATA,
            COMMAND_GET_TIMELINE,
            COMMAND_GET_AUDIO_ATTRIBUTES,
            COMMAND_RELEASE
        )
        .build();

    private static final AudioAttributes SPEECH = new AudioAttributes.Builder()
        .setUsage(C.USAGE_MEDIA)
        .setContentType(C.AUDIO_CONTENT_TYPE_SPEECH)
        .build();

    RemotePlayer(Looper looper) {
        super(looper);
    }

    /** Re-reads the bridge; called whenever the web player reports something new. */
    void refresh() {
        invalidateState();
    }

    @Override
    protected State getState() {
        PlaybackSnapshot snapshot = PlaybackBridge.snapshot();
        State.Builder state = new State.Builder().setAvailableCommands(COMMANDS).setAudioAttributes(SPEECH);
        if (snapshot == null) {
            return state.setPlaylist(ImmutableList.of()).setPlaybackState(STATE_IDLE).build();
        }

        MediaMetadata.Builder metadata = new MediaMetadata.Builder()
            .setTitle(snapshot.title)
            .setArtist(snapshot.artist)
            .setAlbumTitle(snapshot.album)
            .setMediaType(MediaMetadata.MEDIA_TYPE_AUDIO_BOOK_CHAPTER)
            .setIsPlayable(true)
            .setIsBrowsable(false);
        byte[] artwork = PlaybackBridge.artwork();
        if (artwork != null) metadata.setArtworkData(artwork, MediaMetadata.PICTURE_TYPE_FRONT_COVER);

        MediaItem item = new MediaItem.Builder().setMediaId(snapshot.mediaId).setMediaMetadata(metadata.build()).build();
        MediaItemData itemData = new MediaItemData.Builder(snapshot.mediaId)
            .setMediaItem(item)
            .setDurationUs(snapshot.durationMs > 0 ? snapshot.durationMs * 1000 : C.TIME_UNSET)
            .setIsSeekable(true)
            .build();

        long position = snapshot.currentPositionMs();
        return state
            .setPlaylist(ImmutableList.of(itemData))
            .setCurrentMediaItemIndex(0)
            .setPlaybackState(STATE_READY)
            .setPlayWhenReady(snapshot.playing, PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST)
            .setPlaybackParameters(new PlaybackParameters(snapshot.speed))
            .setContentPositionMs(
                snapshot.playing ? PositionSupplier.getExtrapolating(position, snapshot.speed) : PositionSupplier.getConstant(position)
            )
            .setSeekBackIncrementMs(snapshot.skipBackMs)
            .setSeekForwardIncrementMs(snapshot.skipForwardMs)
            .build();
    }

    @Override
    protected ListenableFuture<?> handleSetPlayWhenReady(boolean playWhenReady) {
        PlaybackSnapshot snapshot = PlaybackBridge.snapshot();
        if (snapshot != null && snapshot.playing != playWhenReady) {
            PlaybackBridge.assume(snapshot.withPlaying(playWhenReady));
            PlaybackBridge.send(PlaybackBridge.Command.of(playWhenReady ? "play" : "pause"));
        }
        return Futures.immediateVoidFuture();
    }

    @Override
    protected ListenableFuture<?> handlePrepare() {
        return Futures.immediateVoidFuture();
    }

    @Override
    protected ListenableFuture<?> handleStop() {
        PlaybackSnapshot snapshot = PlaybackBridge.snapshot();
        if (snapshot != null) {
            PlaybackBridge.assume(snapshot.withPlaying(false));
            PlaybackBridge.send(PlaybackBridge.Command.of("pause"));
        }
        return Futures.immediateVoidFuture();
    }

    @Override
    protected ListenableFuture<?> handleRelease() {
        return Futures.immediateVoidFuture();
    }

    @Override
    protected ListenableFuture<?> handleSetPlaybackParameters(PlaybackParameters playbackParameters) {
        PlaybackBridge.send(PlaybackBridge.Command.speed(playbackParameters.speed));
        return Futures.immediateVoidFuture();
    }

    @Override
    protected ListenableFuture<?> handleSeek(int mediaItemIndex, long positionMs, @Command int seekCommand) {
        PlaybackSnapshot snapshot = PlaybackBridge.snapshot();
        if (snapshot == null) return Futures.immediateVoidFuture();
        PlaybackBridge.Command command;
        long expected;
        switch (seekCommand) {
            case COMMAND_SEEK_BACK:
            case COMMAND_SEEK_TO_PREVIOUS:
            case COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM:
                // Audiobooks have no tracks a listener thinks of; "previous" on a headset means rewind.
                command = PlaybackBridge.Command.of("skipBack");
                expected = snapshot.currentPositionMs() - snapshot.skipBackMs;
                break;
            case COMMAND_SEEK_FORWARD:
            case COMMAND_SEEK_TO_NEXT:
            case COMMAND_SEEK_TO_NEXT_MEDIA_ITEM:
                command = PlaybackBridge.Command.of("skipForward");
                expected = snapshot.currentPositionMs() + snapshot.skipForwardMs;
                break;
            default:
                if (positionMs == C.TIME_UNSET) return Futures.immediateVoidFuture();
                command = PlaybackBridge.Command.seekTo(positionMs);
                expected = positionMs;
                break;
        }
        PlaybackBridge.assume(snapshot.withPosition(expected));
        PlaybackBridge.send(command);
        return Futures.immediateVoidFuture();
    }
}
