package app.bookorbitpp.android.audio;

import java.io.IOException;
import org.json.JSONException;
import org.json.JSONObject;

/** Prepares a book for playback without the view: its manifest (downloaded copy first) and its place (server first). Blocking. */
final class BookResolver {

    private final ApiReader reader;
    private final AudioPrefs prefs;

    BookResolver(ApiReader reader, AudioPrefs prefs) {
        this.reader = reader;
        this.prefs = prefs;
    }

    PlayerSpec resolve(long bookId) throws IOException {
        JSONObject manifest = SpecParser.object(reader.json(SpecParser.manifestPath(bookId), ApiReader.Order.STORED_FIRST));
        if (manifest == null) throw new IOException("The audiobook is not downloaded and the server cannot be reached");
        JSONObject state = SpecParser.object(reader.json(SpecParser.statePath(bookId), ApiReader.Order.NETWORK_FIRST));
        try {
            return SpecParser.fromManifest(manifest, state, prefs);
        } catch (JSONException | IllegalArgumentException invalid) {
            throw new IOException("The audiobook manifest is unreadable", invalid);
        }
    }
}
