package app.bookorbitpp.android.audio;

import androidx.annotation.Nullable;
import app.bookorbitpp.android.net.ServerConnection;
import app.bookorbitpp.android.offline.OfflineLookup;
import app.bookorbitpp.android.offline.StoredResource;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/** Same-origin API reads from native code: the downloaded copy, the server, or one then the other. Blocking. */
final class ApiReader {

    enum Order {
        STORED_ONLY,
        STORED_FIRST,
        NETWORK_FIRST,
        NETWORK_ONLY,
    }

    private static final int MAX_JSON_BYTES = 4 * 1024 * 1024;
    private static final int MAX_IMAGE_BYTES = 16 * 1024 * 1024;
    private static final Map<String, String> JSON = Map.of("Accept", "application/json");

    private final ServerConnection connection;

    ApiReader(ServerConnection connection) {
        this.connection = connection;
    }

    /** The body, or null when neither source has a usable answer. */
    @Nullable
    String json(String path, Order order) {
        byte[] body = read(path, order, JSON, MAX_JSON_BYTES);
        return body == null ? null : new String(body, StandardCharsets.UTF_8);
    }

    @Nullable
    byte[] image(String path) {
        return read(path, Order.STORED_FIRST, Map.of(), MAX_IMAGE_BYTES);
    }

    private byte[] read(String path, Order order, Map<String, String> headers, int limit) {
        if (order == Order.STORED_FIRST || order == Order.STORED_ONLY) {
            byte[] stored = stored(path, limit);
            if (stored != null || order == Order.STORED_ONLY) return stored;
        }
        try (ServerConnection.Response response = connection.execute("GET", path, headers)) {
            int status = response.status();
            if (status >= 200 && status < 300) return readAll(response.body(), limit);
            if (status < 500 || order != Order.NETWORK_FIRST) return null;
        } catch (IOException unreachable) {
            if (order != Order.NETWORK_FIRST) return null;
        }
        return stored(path, limit);
    }

    @Nullable
    private static byte[] stored(String path, int limit) {
        StoredResource resource = OfflineLookup.Holder.get().find(path);
        if (resource == null) return null;
        File file = resource.file;
        if (!file.isFile() || file.length() > limit) return null;
        try (InputStream input = new FileInputStream(file)) {
            return readAll(input, limit);
        } catch (IOException unreadable) {
            return null;
        }
    }

    private static byte[] readAll(InputStream input, int limit) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[16 * 1024];
        int read;
        while ((read = input.read(buffer)) != -1) {
            if (out.size() + read > limit) throw new IOException("Response too large");
            out.write(buffer, 0, read);
        }
        return out.toByteArray();
    }
}
