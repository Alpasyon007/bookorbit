package app.bookorbitpp.android.audio;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.LruCache;
import androidx.annotation.Nullable;
import java.io.ByteArrayOutputStream;

/** Book covers as small JPEGs for the media session and the car, the downloaded copy first. Blocking; cached. */
final class Covers {

    /** Now Playing and the lock screen. */
    static final int PLAYER_PX = 512;
    /** Browse lists: every item's bitmap crosses the binder, so they stay small. */
    static final int BROWSE_PX = 200;

    private static final int JPEG_QUALITY = 85;

    private final ApiReader reader;
    private final LruCache<String, byte[]> cache = new LruCache<>(6 * 1024 * 1024) {
        @Override
        protected int sizeOf(String key, byte[] value) {
            return value.length;
        }
    };

    Covers(ApiReader reader) {
        this.reader = reader;
    }

    @Nullable
    byte[] load(@Nullable String coverPath, int maxPx) {
        if (coverPath == null) return null;
        String key = maxPx + "@" + coverPath;
        byte[] cached = cache.get(key);
        if (cached != null) return cached;
        byte[] source = reader.image(coverPath);
        byte[] scaled = source == null ? null : scale(source, maxPx);
        if (scaled != null) cache.put(key, scaled);
        return scaled;
    }

    @Nullable
    private static byte[] scale(byte[] source, int maxPx) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(source, 0, source.length, bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = 1;
        int largest = Math.max(bounds.outWidth, bounds.outHeight);
        while (largest / (options.inSampleSize * 2) >= maxPx) options.inSampleSize *= 2;
        Bitmap decoded = BitmapFactory.decodeByteArray(source, 0, source.length, options);
        if (decoded == null) return null;
        float ratio = Math.min(1f, (float) maxPx / Math.max(decoded.getWidth(), decoded.getHeight()));
        Bitmap scaled = ratio >= 1f
            ? decoded
            : Bitmap.createScaledBitmap(decoded, Math.max(1, Math.round(decoded.getWidth() * ratio)), Math.max(1, Math.round(decoded.getHeight() * ratio)), true);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        scaled.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, out);
        if (scaled != decoded) scaled.recycle();
        decoded.recycle();
        return out.toByteArray();
    }
}
