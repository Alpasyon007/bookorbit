package app.bookorbitpp.android.net;

import android.webkit.WebResourceResponse;
import app.bookorbitpp.android.offline.StoredResource;
import java.io.ByteArrayInputStream;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.LinkedHashMap;
import java.util.Map;

/** Responses built from downloaded files, without the network. */
final class LocalResponses {

    private LocalResponses() {}

    /** A downloaded book, audio file, page or cover, with byte ranges for media seeking. */
    static WebResourceResponse file(StoredResource stored, String method, String rangeHeader) {
        long total = stored.file.length();
        ByteRange range = ByteRange.parse(rangeHeader, total);
        String[] type = HeaderRules.contentType(stored.contentType);
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Accept-Ranges", "bytes");
        headers.put("Cache-Control", "no-cache");
        headers.put("Content-Length", Long.toString(range.count));
        String contentRange = range.contentRange();
        if (contentRange != null) headers.put("Content-Range", contentRange);
        InputStream body;
        if (method.equals("HEAD") || range.status == 416) {
            body = new ByteArrayInputStream(new byte[0]);
        } else {
            try {
                body = range.open(stored.file);
            } catch (IOException missing) {
                return ApiProxy.json(404, "{\"statusCode\":404,\"message\":\"not found\"}", false);
            }
        }
        return new WebResourceResponse(type[0], type[1], range.status, HeaderRules.reasonPhrase(range.status, null), headers, body);
    }

    /** A stored JSON answer, served because the server could not be asked. */
    static WebResourceResponse snapshot(StoredResource stored, String method) {
        String[] type = HeaderRules.contentType(stored.contentType);
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("Content-Length", Long.toString(stored.file.length()));
        headers.put(HeaderRules.OFFLINE_HEADER, "1");
        InputStream body;
        if (method.equals("HEAD")) {
            body = new ByteArrayInputStream(new byte[0]);
        } else {
            try {
                body = new FileInputStream(stored.file);
            } catch (IOException missing) {
                return ApiProxy.json(503, "{\"statusCode\":503,\"message\":\"offline\"}", true);
            }
        }
        return new WebResourceResponse(type[0], type[1], 200, "OK", headers, body);
    }
}
