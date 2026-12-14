package app.bookorbitpp.android.audio;

import androidx.annotation.Nullable;
import java.util.List;

/** A book to play, as `NativePlayerLoad` in `player-plugin.ts` describes it. */
record PlayerSpec(
    long bookId,
    long fileId,
    String title,
    List<String> authors,
    List<String> narrators,
    @Nullable String seriesName,
    @Nullable String coverPath,
    List<Track> tracks,
    List<Chapter> chapters,
    int startIndex,
    long startPositionMs,
    float speed,
    float volume,
    long skipBackMs,
    long skipForwardMs,
    boolean autoplay,
    String manifestRevision,
    @Nullable Long baseRevision,
    boolean syncProgress
) {
    static final float MIN_SPEED = 0.5f;
    static final float MAX_SPEED = 4f;
    static final long MIN_SKIP_MS = 1_000;

    record Track(String assetId, String url, @Nullable Long durationMs, @Nullable String title) {}

    record Chapter(String title, long startMs) {}

    PlayerSpec {
        authors = List.copyOf(authors);
        narrators = List.copyOf(narrators);
        tracks = List.copyOf(tracks);
        chapters = List.copyOf(chapters);
        if (tracks.isEmpty()) throw new IllegalArgumentException("a book needs at least one track");
        startIndex = Math.max(0, Math.min(startIndex, tracks.size() - 1));
        startPositionMs = Math.max(0, startPositionMs);
        speed = clampSpeed(speed);
        volume = Math.max(0f, Math.min(1f, volume));
        skipBackMs = Math.max(MIN_SKIP_MS, skipBackMs);
        skipForwardMs = Math.max(MIN_SKIP_MS, skipForwardMs);
    }

    static float clampSpeed(float speed) {
        if (Float.isNaN(speed) || speed <= 0) return 1f;
        return Math.max(MIN_SPEED, Math.min(MAX_SPEED, speed));
    }

    String authorLine() {
        return String.join(", ", authors);
    }

    boolean sameTracks(PlayerSpec other) {
        if (other.bookId != bookId || other.tracks.size() != tracks.size()) return false;
        for (int i = 0; i < tracks.size(); i++) {
            if (!tracks.get(i).assetId().equals(other.tracks.get(i).assetId())) return false;
        }
        return true;
    }

    /** Where a stored or server place resumes: its track and position, or the start for a finished or unknown place. */
    static int resumeIndex(List<Track> tracks, @Nullable String assetId) {
        if (assetId == null) return 0;
        for (int i = 0; i < tracks.size(); i++) {
            if (tracks.get(i).assetId().equals(assetId)) return i;
        }
        return 0;
    }
}
