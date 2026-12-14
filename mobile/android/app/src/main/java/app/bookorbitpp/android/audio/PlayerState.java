package app.bookorbitpp.android.audio;

import androidx.annotation.Nullable;

/** `NativePlayerState` in `player-plugin.ts`. */
record PlayerState(
    @Nullable Long bookId,
    int index,
    long positionMs,
    @Nullable Long durationMs,
    boolean playing,
    boolean buffering,
    float speed,
    float volume,
    @Nullable Long sleepRemainingMs,
    @Nullable String error,
    long sampledAt
) {
    static PlayerState idle(float speed, float volume, long now) {
        return new PlayerState(null, 0, 0, null, false, false, speed, volume, null, null, now);
    }
}
