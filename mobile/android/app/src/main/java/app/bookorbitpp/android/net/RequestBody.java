package app.bookorbitpp.android.net;

import java.io.IOException;
import java.io.InputStream;

/** A request body of known length that can be read again, for a 307 or 308 redirect. */
public interface RequestBody {
    long length();

    InputStream open() throws IOException;
}
