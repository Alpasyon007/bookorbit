package app.bookorbitpp.android.audio;

import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.C;
import androidx.media3.common.ForwardingSimpleBasePlayer;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.ExoPlayer;
import com.google.common.collect.ImmutableList;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;
import java.util.List;

/**
 * What the media session, notification, lock screen and car see: the book as one item whose
 * length and position are the current chapter's, titled with the book and subtitled with the
 * chapter. Previous and next skip back and forward; seeks land inside the chapter on the
 * whole-book timeline. The tracks underneath stay ExoPlayer's business.
 */
@OptIn(markerClass = UnstableApi.class)
final class BookSessionPlayer extends ForwardingSimpleBasePlayer {

    /** The engine's side of the presentation. Main thread. */
    interface Host {
        @Nullable
        PlayerSpec book();

        BookTimeline timeline();

        @Nullable
        byte[] artwork();

        long absolutePosition();

        long skipBackMs();

        long skipForwardMs();

        void skipBack();

        void skipForward();

        void seekAbsolute(long absoluteMs);

        /** A book the session resolved (car, playback resumption); false when the items are not one. */
        boolean loadFromSession(List<MediaItem> items);

        void onSessionStop();
    }

    private static final Commands COMMANDS = new Commands.Builder()
        .addAll(
            COMMAND_PLAY_PAUSE,
            COMMAND_PREPARE,
            COMMAND_STOP,
            COMMAND_SEEK_TO_DEFAULT_POSITION,
            COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM,
            COMMAND_SEEK_TO_PREVIOUS,
            COMMAND_SEEK_TO_NEXT,
            COMMAND_SEEK_TO_MEDIA_ITEM,
            COMMAND_SEEK_BACK,
            COMMAND_SEEK_FORWARD,
            COMMAND_SET_SPEED_AND_PITCH,
            COMMAND_GET_CURRENT_MEDIA_ITEM,
            COMMAND_GET_TIMELINE,
            COMMAND_GET_METADATA,
            COMMAND_SET_MEDIA_ITEM,
            COMMAND_CHANGE_MEDIA_ITEMS,
            COMMAND_GET_AUDIO_ATTRIBUTES,
            COMMAND_GET_VOLUME,
            COMMAND_SET_VOLUME,
            COMMAND_RELEASE
        )
        .build();

    private final Host host;
    private int presentedChapter = Integer.MIN_VALUE;
    private long presentedBook = -1;

    BookSessionPlayer(ExoPlayer player, Host host) {
        super(player);
        this.host = host;
    }

    /** Re-reads the book, its chapter and artwork. */
    void refresh() {
        invalidateState();
    }

    /** Whether the playhead has moved into another chapter than the one shown. */
    boolean chapterChanged() {
        PlayerSpec book = host.book();
        if (book == null) return false;
        return book.bookId() != presentedBook || host.timeline().chapterIndexAt(host.absolutePosition()) != presentedChapter;
    }

    @Override
    protected State getState() {
        State base = super.getState();
        State.Builder state = base.buildUpon().setAvailableCommands(COMMANDS);
        PlayerSpec book = host.book();
        if (book == null || base.timeline.isEmpty()) {
            presentedBook = -1;
            presentedChapter = Integer.MIN_VALUE;
            return state.build();
        }
        BookTimeline timeline = host.timeline();
        BookTimeline.Span span = timeline.spanAt(host.absolutePosition());
        long start = span.startMs();
        long length = span.endMs() == null ? C.TIME_UNSET : Math.max(0, span.endMs() - start);
        boolean moved = book.bookId() != presentedBook || span.index() != presentedChapter;
        presentedBook = book.bookId();
        presentedChapter = span.index();

        MediaItem item = new MediaItem.Builder().setMediaId(LibraryTree.bookMediaId(book.bookId())).setMediaMetadata(metadata(book, span)).build();
        MediaItemData data = new MediaItemData.Builder(LibraryTree.bookMediaId(book.bookId()))
            .setMediaItem(item)
            .setDurationUs(length == C.TIME_UNSET ? C.TIME_UNSET : length * 1000)
            .setIsSeekable(true)
            .build();
        state
            .setPlaylist(ImmutableList.of(data))
            .setCurrentMediaItemIndex(0)
            .setContentPositionMs(() -> inChapter(host.absolutePosition() - start, length))
            .setContentBufferedPositionMs(() -> inChapter(host.absolutePosition() - start, length))
            .setSeekBackIncrementMs(host.skipBackMs())
            .setSeekForwardIncrementMs(host.skipForwardMs());
        if (base.hasPositionDiscontinuity) {
            // A track change inside one chapter is no transition to anyone outside.
            int reason = base.positionDiscontinuityReason == DISCONTINUITY_REASON_AUTO_TRANSITION ? DISCONTINUITY_REASON_INTERNAL : base.positionDiscontinuityReason;
            state.setPositionDiscontinuity(reason, inChapter(host.absolutePosition() - start, length));
        } else if (moved) {
            state.setPositionDiscontinuity(DISCONTINUITY_REASON_INTERNAL, inChapter(host.absolutePosition() - start, length));
        }
        return state.build();
    }

    private MediaMetadata metadata(PlayerSpec book, BookTimeline.Span span) {
        String chapter = span.title() == null || span.title().isBlank() ? null : span.title();
        MediaMetadata.Builder metadata = new MediaMetadata.Builder()
            .setTitle(book.title())
            .setArtist(chapter != null ? chapter : book.authorLine())
            .setSubtitle(chapter)
            .setAlbumTitle(book.title())
            .setAlbumArtist(book.authorLine())
            .setMediaType(MediaMetadata.MEDIA_TYPE_AUDIO_BOOK)
            .setIsPlayable(true)
            .setIsBrowsable(false);
        byte[] artwork = host.artwork();
        if (artwork != null) metadata.setArtworkData(artwork, MediaMetadata.PICTURE_TYPE_FRONT_COVER);
        return metadata.build();
    }

    private static long inChapter(long positionMs, long lengthMs) {
        long position = Math.max(0, positionMs);
        return lengthMs == C.TIME_UNSET ? position : Math.min(position, lengthMs);
    }

    @Override
    protected ListenableFuture<?> handleSeek(int mediaItemIndex, long positionMs, @Player.Command int seekCommand) {
        switch (seekCommand) {
            case COMMAND_SEEK_BACK, COMMAND_SEEK_TO_PREVIOUS, COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM -> host.skipBack();
            case COMMAND_SEEK_FORWARD, COMMAND_SEEK_TO_NEXT, COMMAND_SEEK_TO_NEXT_MEDIA_ITEM -> host.skipForward();
            default -> {
                long start = host.timeline().spanAt(host.absolutePosition()).startMs();
                host.seekAbsolute(positionMs == C.TIME_UNSET ? start : start + Math.max(0, positionMs));
            }
        }
        return Futures.immediateVoidFuture();
    }

    @Override
    protected ListenableFuture<?> handleSetMediaItems(List<MediaItem> mediaItems, int startIndex, long startPositionMs) {
        host.loadFromSession(mediaItems);
        return Futures.immediateVoidFuture();
    }

    @Override
    protected ListenableFuture<?> handleAddMediaItems(int index, List<MediaItem> mediaItems) {
        host.loadFromSession(mediaItems);
        return Futures.immediateVoidFuture();
    }

    @Override
    protected ListenableFuture<?> handleStop() {
        host.onSessionStop();
        return super.handleStop();
    }
}
