package app.bookorbitpp.android.audio;

import android.os.SystemClock;
import androidx.annotation.Nullable;
import com.getcapacitor.JSObject;

/** What the web player last reported, stamped with the clock so the position can be extrapolated. */
final class PlaybackSnapshot {

    final String mediaId;
    final boolean playing;
    final long positionMs;
    final long durationMs;
    final float speed;
    final String title;
    final String artist;
    final String album;
    final long skipBackMs;
    final long skipForwardMs;
    final long reportedAtMs;

    private PlaybackSnapshot(
        String mediaId,
        boolean playing,
        long positionMs,
        long durationMs,
        float speed,
        String title,
        String artist,
        String album,
        long skipBackMs,
        long skipForwardMs,
        long reportedAtMs
    ) {
        this.mediaId = mediaId;
        this.playing = playing;
        this.positionMs = positionMs;
        this.durationMs = durationMs;
        this.speed = speed;
        this.title = title;
        this.artist = artist;
        this.album = album;
        this.skipBackMs = skipBackMs;
        this.skipForwardMs = skipForwardMs;
        this.reportedAtMs = reportedAtMs;
    }

    /** Null when the payload lacks the fields a session needs. */
    @Nullable
    static PlaybackSnapshot from(JSObject data) {
        String mediaId = data.getString("mediaId");
        String title = data.getString("title");
        if (mediaId == null || mediaId.isEmpty() || title == null) return null;
        double speed = data.optDouble("speed", 1);
        return new PlaybackSnapshot(
            mediaId,
            data.optBoolean("playing", false),
            Math.max(0, data.optLong("positionMs", 0)),
            Math.max(0, data.optLong("durationMs", 0)),
            speed > 0 ? (float) speed : 1f,
            title,
            data.optString("artist", ""),
            data.optString("album", ""),
            Math.max(1000, data.optLong("skipBackMs", 10_000)),
            Math.max(1000, data.optLong("skipForwardMs", 30_000)),
            SystemClock.elapsedRealtime()
        );
    }

    long currentPositionMs() {
        if (!playing) return positionMs;
        long elapsed = SystemClock.elapsedRealtime() - reportedAtMs;
        long position = positionMs + (long) (elapsed * speed);
        return durationMs > 0 ? Math.min(position, durationMs) : position;
    }

    /** The state a remote command is expected to produce, shown until the web player confirms it. */
    PlaybackSnapshot withPlaying(boolean nextPlaying) {
        return new PlaybackSnapshot(
            mediaId,
            nextPlaying,
            currentPositionMs(),
            durationMs,
            speed,
            title,
            artist,
            album,
            skipBackMs,
            skipForwardMs,
            SystemClock.elapsedRealtime()
        );
    }

    PlaybackSnapshot withPosition(long nextPositionMs) {
        long clamped = Math.max(0, durationMs > 0 ? Math.min(nextPositionMs, durationMs) : nextPositionMs);
        return new PlaybackSnapshot(
            mediaId,
            playing,
            clamped,
            durationMs,
            speed,
            title,
            artist,
            album,
            skipBackMs,
            skipForwardMs,
            SystemClock.elapsedRealtime()
        );
    }
}
