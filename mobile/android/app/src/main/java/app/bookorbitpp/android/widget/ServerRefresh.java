package app.bookorbitpp.android.widget;

import android.os.SystemClock;
import android.util.Log;
import androidx.annotation.Nullable;
import app.bookorbitpp.android.net.RequestBody;
import app.bookorbitpp.android.net.ServerConnection;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Asks the server which book is in progress, with the WebView's session. */
final class ServerRefresh {

    enum Status {
        /** {@link Result#top} is the server's answer, null when nothing is in progress. */
        ANSWERED,
        /** No server chosen, or the session is gone even after a refresh. */
        SIGNED_OUT,
        /** Unreachable or failing: keep what the widget shows. */
        FAILED,
    }

    static final class Result {

        final Status status;

        @Nullable
        final WidgetBook top;

        Result(Status status, @Nullable WidgetBook top) {
            this.status = status;
            this.top = top;
        }
    }

    private static final String TAG = "BookOrbitPP";
    private static final int MAX_BODY_BYTES = 1024 * 1024;

    private ServerRefresh() {}

    static Result fetch(ServerConnection connection) {
        long started = SystemClock.elapsedRealtime();
        Log.i(TAG, "[widget.refresh] [start] - refreshing widget from the server");
        Map<String, String> headers = new HashMap<>();
        headers.put("Accept", "application/json");
        headers.put("Content-Type", "application/json");
        try (ServerConnection.Response response = connection.execute("POST", CurrentlyReading.PATH, headers, RequestBody.of(CurrentlyReading.BODY))) {
            int status = response.status();
            if (status == 401) {
                Log.i(TAG, "[widget.refresh] [end] durationMs=" + elapsed(started) + " status=401 signedOut=true - widget refresh found no session");
                return new Result(Status.SIGNED_OUT, null);
            }
            if (status != 200) {
                Log.w(TAG, "[widget.refresh] [fail] durationMs=" + elapsed(started) + " status=" + status + " errorClass=HttpStatus - widget refresh failed");
                return new Result(Status.FAILED, null);
            }
            WidgetBook top = parseTop(readBody(response.body()));
            Log.i(TAG, "[widget.refresh] [end] durationMs=" + elapsed(started) + " status=200 hasBook=" + (top != null) + " - widget refreshed");
            return new Result(Status.ANSWERED, top);
        } catch (ServerConnection.NoServerException noServer) {
            Log.i(TAG, "[widget.refresh] [end] durationMs=" + elapsed(started) + " signedOut=true - no server chosen");
            return new Result(Status.SIGNED_OUT, null);
        } catch (IOException | JSONException | RuntimeException failed) {
            Log.w(TAG, "[widget.refresh] [fail] durationMs=" + elapsed(started) + " errorClass=" + failed.getClass().getSimpleName() + " - widget refresh failed");
            return new Result(Status.FAILED, null);
        }
    }

    @Nullable
    static WidgetBook parseTop(String body) throws JSONException {
        JSONArray books = currentlyReading(body).optJSONArray("books");
        if (books == null || books.length() == 0) return null;
        JSONObject book = books.getJSONObject(0);
        long bookId = book.getLong("bookId");
        if (bookId <= 0) return null;
        List<String> authors = new ArrayList<>();
        JSONArray rawAuthors = book.optJSONArray("authors");
        if (rawAuthors != null) {
            for (int i = 0; i < rawAuthors.length(); i++) {
                String author = rawAuthors.optString(i, null);
                if (author != null) authors.add(author);
            }
        }
        return CurrentlyReading.toWidgetBook(
            bookId,
            optString(book, "title"),
            authors,
            book.optDouble("progress", 0),
            book.optBoolean("hasCover", false),
            book.optLong("fileId", 0),
            optString(book, "fileFormat"),
            book.optLong("readFileId", 0),
            optString(book, "readFileFormat"),
            book.optBoolean("hasAudio", false)
        );
    }

    /** This widget's part of the batch. Missing or failed is an error, not "nothing in progress". */
    private static JSONObject currentlyReading(String body) throws JSONException {
        JSONArray items = new JSONObject(body).getJSONArray("items");
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.getJSONObject(i);
            if (CurrentlyReading.WIDGET.equals(item.optString("type"))) return item.getJSONObject("data");
        }
        throw new JSONException("no currently-reading widget");
    }

    @Nullable
    private static String optString(JSONObject object, String name) {
        return object.isNull(name) ? null : object.optString(name, null);
    }

    private static String readBody(InputStream input) throws IOException {
        try (InputStream body = input; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8 * 1024];
            int total = 0;
            int read;
            while ((read = body.read(buffer)) != -1) {
                total += read;
                if (total > MAX_BODY_BYTES) throw new IOException("response too large");
                output.write(buffer, 0, read);
            }
            return new String(output.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private static long elapsed(long started) {
        return SystemClock.elapsedRealtime() - started;
    }
}
