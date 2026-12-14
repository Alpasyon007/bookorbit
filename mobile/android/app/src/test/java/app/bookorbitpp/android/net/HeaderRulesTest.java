package app.bookorbitpp.android.net;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.Test;

public class HeaderRulesTest {

    @Test
    public void forwardsOnlyWhatTheServerShouldSee() {
        Map<String, String> page = new LinkedHashMap<>();
        page.put("Authorization", "Bearer abc");
        page.put("Content-Type", "application/json");
        page.put("Accept", "application/json");
        page.put("Range", "bytes=0-99");
        page.put("If-Match", "\"v1\"");
        page.put("Host", "localhost");
        page.put("Origin", "http://localhost");
        page.put("Referer", "http://localhost/library");
        page.put("Cookie", "a=b");
        page.put("Connection", "keep-alive");
        page.put("Transfer-Encoding", "chunked");
        page.put("Content-Length", "0");
        page.put("Accept-Encoding", "gzip, br");
        page.put("User-Agent", "page");
        page.put("If-None-Match", "\"etag\"");
        page.put("if-modified-since", "Mon, 01 Jan 2024 00:00:00 GMT");
        page.put("x-bookorbitpp-body", "id-1");
        page.put(null, "ignored");

        Map<String, String> forwarded = HeaderRules.requestHeaders(page);

        assertEquals(Arrays.asList("Authorization", "Content-Type", "Accept", "Range", "If-Match"), List.copyOf(forwarded.keySet()));
        assertEquals("Bearer abc", forwarded.get("Authorization"));
    }

    @Test
    public void returnsResponseHeadersWithoutCookiesHopByHopOrType() {
        Map<String, List<String>> fields = new LinkedHashMap<>();
        fields.put(null, Collections.singletonList("HTTP/1.1 200 OK"));
        fields.put("Content-Type", Collections.singletonList("application/json; charset=utf-8"));
        fields.put("Set-Cookie", Arrays.asList("access_token=x; Path=/api", "refresh_token=y"));
        fields.put("Connection", Collections.singletonList("keep-alive"));
        fields.put("Transfer-Encoding", Collections.singletonList("chunked"));
        fields.put("Access-Control-Allow-Origin", Collections.singletonList("*"));
        fields.put("X-Android-Received-Millis", Collections.singletonList("1"));
        fields.put("Cache-Control", Arrays.asList("no-cache", "no-store"));
        fields.put("Content-Disposition", Collections.singletonList("attachment; filename=\"a.epub\""));
        fields.put("X-Run-Id", Collections.emptyList());

        Map<String, String> returned = HeaderRules.responseHeaders(fields);

        assertEquals(Arrays.asList("Cache-Control", "Content-Disposition"), List.copyOf(returned.keySet()));
        assertEquals("no-cache, no-store", returned.get("Cache-Control"));
    }

    @Test
    public void findsHeadersIgnoringCase() {
        Map<String, String> headers = Collections.singletonMap("x-bookorbitpp-body", "id-1");
        assertEquals("id-1", HeaderRules.get(headers, HeaderRules.STASH_HEADER));
        assertNull(HeaderRules.get(headers, "Range"));
        assertNull(HeaderRules.get(null, "Range"));
    }

    @Test
    public void spotsEventStreams() {
        assertTrue(HeaderRules.acceptsEventStream(Collections.singletonMap("accept", "Text/Event-Stream")));
        assertFalse(HeaderRules.acceptsEventStream(Collections.singletonMap("Accept", "application/json")));
        assertFalse(HeaderRules.acceptsEventStream(Collections.emptyMap()));
    }

    @Test
    public void splitsContentTypes() {
        assertArrayEquals(new String[] { "application/json", "utf-8" }, HeaderRules.contentType("Application/JSON; charset=\"utf-8\""));
        assertArrayEquals(new String[] { "multipart/form-data", null }, HeaderRules.contentType("multipart/form-data; boundary=x"));
        assertArrayEquals(new String[] { "application/octet-stream", null }, HeaderRules.contentType(null));
        assertArrayEquals(new String[] { "application/octet-stream", null }, HeaderRules.contentType(" ; charset="));
    }

    @Test
    public void alwaysHasAReasonPhrase() {
        assertEquals("Partial Content", HeaderRules.reasonPhrase(206, null));
        assertEquals("Service Unavailable", HeaderRules.reasonPhrase(503, "Whatever"));
        assertEquals("I'm a teapot", HeaderRules.reasonPhrase(418, " I'm a teapot "));
        assertEquals("Status 499", HeaderRules.reasonPhrase(499, ""));
        assertEquals("Status 299", HeaderRules.reasonPhrase(299, null));
    }
}
