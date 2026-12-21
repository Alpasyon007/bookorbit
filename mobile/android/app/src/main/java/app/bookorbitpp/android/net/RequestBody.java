package app.bookorbitpp.android.net;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** A request body of known length that can be read again, for a 307 or 308 redirect. */
public interface RequestBody {
    long length();

    InputStream open() throws IOException;

    /** A small text body, such as JSON. */
    static RequestBody of(String text) {
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        return new RequestBody() {
            @Override
            public long length() {
                return bytes.length;
            }

            @Override
            public InputStream open() {
                return new ByteArrayInputStream(bytes);
            }
        };
    }
}
