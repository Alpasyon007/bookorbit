package app.bookorbitpp.android.audio;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.core.content.ContextCompat;
import androidx.core.content.IntentCompat;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.session.LibraryResult;
import androidx.media3.session.MediaConstants;
import androidx.media3.session.MediaLibraryService.LibraryParams;
import androidx.media3.session.MediaLibraryService.MediaLibrarySession;
import androidx.media3.session.MediaSession;
import androidx.media3.session.SessionCommand;
import androidx.media3.session.SessionCommands;
import androidx.media3.session.SessionError;
import androidx.media3.session.SessionResult;
import app.bookorbitpp.android.R;
import app.bookorbitpp.android.net.ServerConnection;
import com.google.common.collect.ImmutableList;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;
import com.google.common.util.concurrent.ListeningExecutorService;
import com.google.common.util.concurrent.MoreExecutors;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * The session's answers to controllers: Android Auto's library (Continue listening, Downloaded),
 * playing a chosen book, playback resumption, the chapter and speed buttons, and headset keys.
 */
@OptIn(markerClass = UnstableApi.class)
final class LibraryCallback implements MediaLibrarySession.Callback {

    static final String ACTION_PREVIOUS_CHAPTER = "app.bookorbitpp.audio.PREVIOUS_CHAPTER";
    static final String ACTION_NEXT_CHAPTER = "app.bookorbitpp.audio.NEXT_CHAPTER";
    static final String ACTION_SPEED = "app.bookorbitpp.audio.SPEED";

    /** How long a list waits for its covers; slower ones are left out rather than holding up the car. */
    private static final long COVERS_WAIT_MS = 4_000;
    private static final String BOOK_URI = "bookorbitpp-book://";
    /** Android Auto on a phone, and the media app of Android Automotive. */
    private static final Set<String> CAR_PACKAGES = Set.of("com.google.android.projection.gearhead", "com.android.car.media");

    private final Context context;
    private final AudioEngine engine;
    private final ServerConnection connection;
    private final ListeningExecutorService io;
    private final ListeningExecutorService art;
    private final LibrarySource source;
    private final Covers covers;
    private final AudioPrefs prefs;
    /** Books listed lately, for {@link #onGetItem}. */
    private final Map<Long, LibraryTree.Book> listed = new ConcurrentHashMap<>();

    LibraryCallback(Context context, AudioEngine engine, ListeningExecutorService io, ListeningExecutorService art) {
        this.context = context.getApplicationContext();
        this.engine = engine;
        this.io = io;
        this.art = art;
        this.connection = ServerConnection.get(this.context);
        ApiReader reader = new ApiReader(connection);
        this.source = new LibrarySource(this.context, reader);
        this.covers = new Covers(reader);
        this.prefs = new AudioPrefs(this.context);
    }

    /**
     * Trusted controllers (this app, the system UI) and the car get every command plus the chapter
     * and speed buttons; Media3 may not count Android Auto as trusted, and read-only commands would
     * leave it unable to play. Any other app gets Media3's read-only defaults.
     */
    @Override
    public MediaSession.ConnectionResult onConnect(MediaSession session, MediaSession.ControllerInfo controller) {
        if (!controller.isTrusted() && !CAR_PACKAGES.contains(controller.getPackageName())) {
            return new MediaSession.ConnectionResult.AcceptedResultBuilder(session, controller).build();
        }
        SessionCommands commands = MediaSession.ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS
            .buildUpon()
            .add(new SessionCommand(ACTION_PREVIOUS_CHAPTER, Bundle.EMPTY))
            .add(new SessionCommand(ACTION_NEXT_CHAPTER, Bundle.EMPTY))
            .add(new SessionCommand(ACTION_SPEED, Bundle.EMPTY))
            .build();
        return new MediaSession.ConnectionResult.AcceptedResultBuilder()
            .setAvailablePlayerCommands(MediaSession.ConnectionResult.DEFAULT_PLAYER_COMMANDS)
            .setAvailableSessionCommands(commands)
            .build();
    }

    @Override
    public ListenableFuture<SessionResult> onCustomCommand(
        MediaSession session,
        MediaSession.ControllerInfo controller,
        SessionCommand customCommand,
        Bundle args
    ) {
        switch (customCommand.customAction) {
            case ACTION_PREVIOUS_CHAPTER -> engine.previousChapter();
            case ACTION_NEXT_CHAPTER -> engine.nextChapter();
            case ACTION_SPEED -> engine.cycleSpeed();
            default -> {
                return Futures.immediateFuture(new SessionResult(SessionError.ERROR_NOT_SUPPORTED));
            }
        }
        return Futures.immediateFuture(new SessionResult(SessionResult.RESULT_SUCCESS));
    }

    /** Headset and car next/previous skip by the listener's intervals; tracks and chapters mean nothing to a listener there. */
    @Override
    public boolean onMediaButtonEvent(MediaSession session, MediaSession.ControllerInfo controllerInfo, Intent intent) {
        KeyEvent event = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_KEY_EVENT, KeyEvent.class);
        if (event == null || engine.book() == null) return false;
        int code = event.getKeyCode();
        boolean next = code == KeyEvent.KEYCODE_MEDIA_NEXT || code == KeyEvent.KEYCODE_MEDIA_SKIP_FORWARD;
        boolean previous = code == KeyEvent.KEYCODE_MEDIA_PREVIOUS || code == KeyEvent.KEYCODE_MEDIA_SKIP_BACKWARD;
        if (!next && !previous) return false;
        if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
            if (next) engine.skipForward();
            else engine.skipBack();
        }
        return true;
    }

    @Override
    public ListenableFuture<LibraryResult<MediaItem>> onGetLibraryRoot(
        MediaLibrarySession session,
        MediaSession.ControllerInfo browser,
        @Nullable LibraryParams params
    ) {
        Bundle extras = new Bundle();
        extras.putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_PLAYABLE, MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_GRID_ITEM);
        extras.putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_BROWSABLE, MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM);
        LibraryParams rootParams = new LibraryParams.Builder().setExtras(extras).build();
        return Futures.immediateFuture(LibraryResult.ofItem(folder(LibraryTree.ROOT), rootParams));
    }

    @Override
    public ListenableFuture<LibraryResult<MediaItem>> onGetItem(MediaLibrarySession session, MediaSession.ControllerInfo browser, String mediaId) {
        if (LibraryTree.ROOT.equals(mediaId) || LibraryTree.isCategory(mediaId)) return Futures.immediateFuture(LibraryResult.ofItem(folder(mediaId), null));
        LibraryTree.Book book = listed.get(LibraryTree.bookId(mediaId));
        if (book == null) return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_BAD_VALUE));
        return io.submit(() -> LibraryResult.ofItem(playable(book, covers.load(book.coverPath(), Covers.BROWSE_PX)), null));
    }

    @Override
    public ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> onGetChildren(
        MediaLibrarySession session,
        MediaSession.ControllerInfo browser,
        String parentId,
        int page,
        int pageSize,
        @Nullable LibraryParams params
    ) {
        if (LibraryTree.ROOT.equals(parentId)) {
            List<MediaItem> folders = new ArrayList<>();
            for (String id : LibraryTree.rootChildren(connection.origin() != null && connection.isReachable())) folders.add(folder(id));
            return Futures.immediateFuture(LibraryResult.ofItemList(folders, params));
        }
        if (!LibraryTree.isCategory(parentId)) return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_BAD_VALUE));
        boolean downloaded = LibraryTree.DOWNLOADED.equals(parentId);
        return io.submit(() -> {
            List<LibraryTree.Book> books = downloaded ? source.downloaded() : source.continueListening();
            List<LibraryTree.Book> pageBooks = page(books, page, pageSize);
            return LibraryResult.ofItemList(withCovers(pageBooks), params);
        });
    }

    @Override
    public ListenableFuture<MediaSession.MediaItemsWithStartPosition> onSetMediaItems(
        MediaSession mediaSession,
        MediaSession.ControllerInfo controller,
        List<MediaItem> mediaItems,
        int startIndex,
        long startPositionMs
    ) {
        if (mediaItems.size() != 1) return Futures.immediateFailedFuture(new UnsupportedOperationException("Only one book can be played"));
        MediaItem requested = mediaItems.get(0);
        long bookId = LibraryTree.bookId(requested.mediaId);
        if (bookId > 0) return resolveForPlayback(bookId);
        if (requested.requestMetadata.searchQuery == null && !requested.mediaId.isEmpty()) {
            return Futures.immediateFailedFuture(new UnsupportedOperationException("Unknown media id"));
        }
        String query = requested.requestMetadata.searchQuery;
        ListenableFuture<Long> found = io.submit(() -> searchBook(query));
        return Futures.transformAsync(
            found,
            (id) -> id == null ? Futures.immediateFailedFuture(new UnsupportedOperationException("No book matches")) : resolveForPlayback(id),
            ContextCompat.getMainExecutor(context)
        );
    }

    /** Voice search: a matching book from the car's lists, or the last book for an empty request ("play BookOrbit++"). Blocking. */
    @Nullable
    private Long searchBook(@Nullable String query) {
        AudioPrefs.LastBook last = prefs.lastBook();
        Long fallback = last == null ? null : last.bookId();
        if (query == null || query.isBlank()) return fallback;
        List<LibraryTree.Book> candidates = new ArrayList<>(source.downloaded());
        if (connection.origin() != null && connection.isReachable()) candidates.addAll(0, source.continueListening());
        LibraryTree.Book match = LibraryTree.match(candidates, query);
        return match != null ? Long.valueOf(match.bookId()) : fallback;
    }

    @Override
    public ListenableFuture<List<MediaItem>> onAddMediaItems(MediaSession mediaSession, MediaSession.ControllerInfo controller, List<MediaItem> mediaItems) {
        long bookId = mediaItems.size() == 1 ? LibraryTree.bookId(mediaItems.get(0).mediaId) : -1;
        if (bookId <= 0) return Futures.immediateFailedFuture(new UnsupportedOperationException("Only one book can be played"));
        return Futures.transform(resolveForPlayback(bookId), (resolved) -> resolved.mediaItems, MoreExecutors.directExecutor());
    }

    @Override
    public ListenableFuture<MediaSession.MediaItemsWithStartPosition> onPlaybackResumption(
        MediaSession mediaSession,
        MediaSession.ControllerInfo controller,
        boolean isForPlayback
    ) {
        AudioPrefs.LastBook last = prefs.lastBook();
        if (last == null) return Futures.immediateFailedFuture(new UnsupportedOperationException("Nothing played yet"));
        if (isForPlayback) return resolveForPlayback(last.bookId());
        return io.submit(() -> {
            MediaMetadata metadata = new MediaMetadata.Builder()
                .setTitle(last.title())
                .setArtist(last.author())
                .setMediaType(MediaMetadata.MEDIA_TYPE_AUDIO_BOOK)
                .setIsPlayable(true)
                .setIsBrowsable(false)
                .setArtworkData(covers.load(last.coverPath(), Covers.PLAYER_PX), MediaMetadata.PICTURE_TYPE_FRONT_COVER)
                .build();
            MediaItem item = new MediaItem.Builder().setMediaId(LibraryTree.bookMediaId(last.bookId())).setMediaMetadata(metadata).build();
            return new MediaSession.MediaItemsWithStartPosition(List.of(item), 0, C.TIME_UNSET);
        });
    }

    /**
     * The session hands the returned item to {@link BookSessionPlayer}, which loads the spec it
     * carries. A book already loaded keeps its place.
     */
    private ListenableFuture<MediaSession.MediaItemsWithStartPosition> resolveForPlayback(long bookId) {
        PlayerSpec loaded = engine.book();
        if (loaded != null && loaded.bookId() == bookId) {
            MediaItem item = new MediaItem.Builder().setMediaId(LibraryTree.bookMediaId(bookId)).build();
            return Futures.immediateFuture(new MediaSession.MediaItemsWithStartPosition(List.of(item), 0, C.TIME_UNSET));
        }
        return Futures.transform(
            engine.resolve(bookId),
            (spec) -> {
                MediaItem item = new MediaItem.Builder()
                    .setMediaId(LibraryTree.bookMediaId(bookId))
                    .setUri(Uri.parse(BOOK_URI + bookId))
                    .setTag(spec)
                    .setMediaMetadata(new MediaMetadata.Builder().setTitle(spec.title()).setArtist(spec.authorLine()).build())
                    .build();
                return new MediaSession.MediaItemsWithStartPosition(List.of(item), 0, C.TIME_UNSET);
            },
            MoreExecutors.directExecutor()
        );
    }

    private List<MediaItem> withCovers(List<LibraryTree.Book> books) {
        List<ListenableFuture<byte[]>> pending = new ArrayList<>(books.size());
        for (LibraryTree.Book book : books) {
            listed.put(book.bookId(), book);
            pending.add(art.submit(() -> covers.load(book.coverPath(), Covers.BROWSE_PX)));
        }
        try {
            Futures.successfulAsList(pending).get(COVERS_WAIT_MS, TimeUnit.MILLISECONDS);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        } catch (ExecutionException | TimeoutException slow) {
            // Whatever arrived in time is used.
        }
        List<MediaItem> items = new ArrayList<>(books.size());
        for (int i = 0; i < books.size(); i++) {
            ListenableFuture<byte[]> cover = pending.get(i);
            byte[] bytes = null;
            if (cover.isDone()) {
                try {
                    bytes = Futures.getDone(cover);
                } catch (ExecutionException | RuntimeException failed) {
                    bytes = null;
                }
            } else {
                cover.cancel(false);
            }
            items.add(playable(books.get(i), bytes));
        }
        return items;
    }

    private MediaItem folder(String id) {
        String title = switch (id) {
            case LibraryTree.CONTINUE -> context.getString(R.string.audio_library_continue);
            case LibraryTree.DOWNLOADED -> context.getString(R.string.audio_library_downloaded);
            default -> context.getString(R.string.app_name);
        };
        MediaMetadata metadata = new MediaMetadata.Builder()
            .setTitle(title)
            .setIsBrowsable(true)
            .setIsPlayable(false)
            .setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_AUDIO_BOOKS)
            .build();
        return new MediaItem.Builder().setMediaId(id).setMediaMetadata(metadata).build();
    }

    private static MediaItem playable(LibraryTree.Book book, @Nullable byte[] cover) {
        MediaMetadata.Builder metadata = new MediaMetadata.Builder()
            .setTitle(book.title())
            .setArtist(book.authorLine())
            .setIsBrowsable(false)
            .setIsPlayable(true)
            .setMediaType(MediaMetadata.MEDIA_TYPE_AUDIO_BOOK);
        if (cover != null) metadata.setArtworkData(cover, MediaMetadata.PICTURE_TYPE_FRONT_COVER);
        if (book.progress() != null) {
            Bundle extras = new Bundle();
            extras.putInt(MediaConstants.EXTRAS_KEY_COMPLETION_STATUS, MediaConstants.EXTRAS_VALUE_COMPLETION_STATUS_PARTIALLY_PLAYED);
            extras.putDouble(MediaConstants.EXTRAS_KEY_COMPLETION_PERCENTAGE, book.progress());
            metadata.setExtras(extras);
        }
        return new MediaItem.Builder().setMediaId(book.mediaId()).setMediaMetadata(metadata.build()).build();
    }

    private static <T> List<T> page(List<T> all, int page, int pageSize) {
        if (pageSize <= 0 || pageSize == Integer.MAX_VALUE) return all;
        long from = (long) Math.max(0, page) * pageSize;
        if (from >= all.size()) return List.of();
        return all.subList((int) from, (int) Math.min(all.size(), from + pageSize));
    }
}
