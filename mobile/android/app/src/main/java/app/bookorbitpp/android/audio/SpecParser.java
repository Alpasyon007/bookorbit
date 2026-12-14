package app.bookorbitpp.android.audio;

import androidx.annotation.Nullable;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Builds a {@link PlayerSpec} from the plugin's `load` options, or from an audiobook manifest and its playback state. */
final class SpecParser {

    private SpecParser() {}

    static PlayerSpec fromPlugin(JSONObject data) throws JSONException {
        List<PlayerSpec.Track> tracks = new ArrayList<>();
        JSONArray rawTracks = data.getJSONArray("tracks");
        for (int i = 0; i < rawTracks.length(); i++) {
            JSONObject track = rawTracks.getJSONObject(i);
            tracks.add(new PlayerSpec.Track(track.getString("assetId"), track.getString("url"), optLong(track, "durationMs"), optString(track, "title")));
        }
        return new PlayerSpec(
            data.getLong("bookId"),
            data.optLong("fileId", 0),
            data.optString("title", ""),
            strings(data.optJSONArray("authors")),
            strings(data.optJSONArray("narrators")),
            optString(data, "seriesName"),
            optString(data, "coverPath"),
            tracks,
            chapters(data.optJSONArray("chapters")),
            data.optInt("startIndex", 0),
            data.optLong("startPositionMs", 0),
            (float) data.optDouble("speed", 1),
            (float) data.optDouble("volume", 1),
            data.optLong("skipBackMs", AudioPrefs.DEFAULT_SKIP_BACK_MS),
            data.optLong("skipForwardMs", AudioPrefs.DEFAULT_SKIP_FORWARD_MS),
            data.optBoolean("autoplay", false),
            data.optString("manifestRevision", ""),
            optLong(data, "baseRevision"),
            data.optBoolean("syncProgress", true)
        );
    }

    /** A book started without the view: resumes the server's (or the stored) place, with the view's last settings. */
    static PlayerSpec fromManifest(JSONObject manifest, @Nullable JSONObject state, AudioPrefs prefs) throws JSONException {
        JSONObject book = manifest.getJSONObject("book");
        long bookId = book.getLong("id");
        JSONArray rawAssets = manifest.getJSONArray("assets");
        List<JSONObject> assets = new ArrayList<>();
        for (int i = 0; i < rawAssets.length(); i++) assets.add(rawAssets.getJSONObject(i));
        assets.sort(Comparator.comparingInt((JSONObject asset) -> asset.optInt("sequence", 0)));
        List<PlayerSpec.Track> tracks = new ArrayList<>();
        for (JSONObject asset : assets) {
            String assetId = asset.getString("assetId");
            tracks.add(new PlayerSpec.Track(assetId, assetPath(bookId, assetId), optLong(asset, "durationMs"), null));
        }
        if (tracks.isEmpty()) throw new JSONException("The manifest has no audio");

        boolean completed = state != null && state.optBoolean("completed", false);
        String stateAsset = state == null ? null : optString(state, "assetId");
        int startIndex = completed ? 0 : PlayerSpec.resumeIndex(tracks, stateAsset);
        boolean placeFound = stateAsset != null && tracks.get(startIndex).assetId().equals(stateAsset);
        long startPosition = !completed && placeFound ? state.optLong("positionMs", 0) : 0;
        Long revision = state == null ? null : optLong(state, "revision");
        long fileId = assets.get(0).optLong("fileId", 0);

        return new PlayerSpec(
            bookId,
            fileId,
            book.optString("title", ""),
            strings(book.optJSONArray("authors")),
            strings(book.optJSONArray("narrators")),
            null,
            book.optBoolean("hasCover", false) ? LibraryTree.coverPath(bookId, true, null) : null,
            tracks,
            manifestChapters(manifest.optJSONArray("chapters")),
            startIndex,
            startPosition,
            prefs.speed(),
            1f,
            prefs.skipBackMs(),
            prefs.skipForwardMs(),
            true,
            manifest.getString("revision"),
            revision,
            prefs.tracked(bookId)
        );
    }

    /** Null for an empty body or a JSON `null` (the server's answer when there is no place yet). */
    @Nullable
    static JSONObject object(@Nullable String json) {
        if (json == null) return null;
        String trimmed = json.trim();
        if (trimmed.isEmpty() || trimmed.equals("null")) return null;
        try {
            return new JSONObject(trimmed);
        } catch (JSONException invalid) {
            return null;
        }
    }

    static String manifestPath(long bookId) {
        return "/api/v1/audiobooks/" + bookId + "/manifest";
    }

    static String statePath(long bookId) {
        return "/api/v1/audiobooks/" + bookId + "/playback-state";
    }

    static String assetPath(long bookId, String assetId) {
        return "/api/v1/audiobooks/" + bookId + "/assets/" + assetId + "/content";
    }

    static List<String> strings(@Nullable JSONArray array) {
        List<String> values = new ArrayList<>();
        if (array == null) return values;
        for (int i = 0; i < array.length(); i++) {
            String value = array.optString(i, null);
            if (value != null && !value.isBlank()) values.add(value);
        }
        return values;
    }

    @Nullable
    static String optString(JSONObject object, String key) {
        return object.isNull(key) ? null : object.optString(key, null);
    }

    @Nullable
    static Long optLong(JSONObject object, String key) {
        if (object.isNull(key)) return null;
        Object value = object.opt(key);
        return value instanceof Number number ? Long.valueOf(number.longValue()) : null;
    }

    @Nullable
    static Double optDouble(JSONObject object, String key) {
        if (object.isNull(key)) return null;
        Object value = object.opt(key);
        return value instanceof Number number ? Double.valueOf(number.doubleValue()) : null;
    }

    private static List<PlayerSpec.Chapter> chapters(@Nullable JSONArray array) throws JSONException {
        List<PlayerSpec.Chapter> chapters = new ArrayList<>();
        if (array == null) return chapters;
        for (int i = 0; i < array.length(); i++) {
            JSONObject chapter = array.getJSONObject(i);
            chapters.add(new PlayerSpec.Chapter(chapter.optString("title", ""), chapter.getLong("startMs")));
        }
        return chapters;
    }

    private static List<PlayerSpec.Chapter> manifestChapters(@Nullable JSONArray array) throws JSONException {
        List<PlayerSpec.Chapter> chapters = chapters(array);
        chapters.sort(Comparator.comparingLong(PlayerSpec.Chapter::startMs));
        return chapters;
    }
}
