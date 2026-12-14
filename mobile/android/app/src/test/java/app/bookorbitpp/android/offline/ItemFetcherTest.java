package app.bookorbitpp.android.offline;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import app.bookorbitpp.android.offline.FailurePolicy.Verdict;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class ItemFetcherTest {

    @Rule
    public TemporaryFolder folder = new TemporaryFolder();

    private FakeGateway gateway;
    private long freeBytes;
    private ItemFetcher fetcher;
    private File part;
    private RecordingListener listener;

    @Before
    public void setUp() throws IOException {
        gateway = new FakeGateway();
        freeBytes = Long.MAX_VALUE / 2;
        fetcher = new ItemFetcher(gateway, dir -> freeBytes);
        part = new File(folder.newFolder("job"), "abc.part");
        listener = new RecordingListener();
    }

    @Test
    public void downloadsAWholeFileAndKeepsItsValidator() throws IOException {
        gateway.replies.add(new FakeReply(200, "0123456789").header("ETag", "\"v1\"").header("Content-Type", "application/epub+zip"));
        ItemFetcher.Result result = fetchBinary(null);
        assertEquals(Verdict.STORED, result.verdict);
        assertEquals(10, result.size);
        assertEquals("\"v1\"", result.validator);
        assertEquals("application/epub+zip", result.contentType);
        assertEquals("0123456789", read(part));
        assertEquals("identity", gateway.requests.get(0).get("Accept-Encoding"));
        assertNull(gateway.requests.get(0).get("Range"));
        assertEquals(10, listener.total);
        assertEquals("\"v1\"", listener.validator);
        assertEquals(10, listener.lastBytes);
    }

    @Test
    public void resumesAnInterruptedFileWithIfRange() throws IOException {
        write(part, "0123");
        gateway.replies.add(new FakeReply(206, "456789").header("Content-Range", "bytes 4-9/10"));
        ItemFetcher.Result result = fetchBinary("\"v1\"");
        assertEquals(Verdict.STORED, result.verdict);
        assertEquals("0123456789", read(part));
        assertEquals("bytes=4-", gateway.requests.get(0).get("Range"));
        assertEquals("\"v1\"", gateway.requests.get(0).get("If-Range"));
        assertEquals("\"v1\"", result.validator);
        assertEquals(10, listener.total);
    }

    @Test
    public void startsOverWhenTheServerSendsTheWholeChangedFile() throws IOException {
        write(part, "OLD!");
        gateway.replies.add(new FakeReply(200, "newfile").header("ETag", "\"v2\""));
        ItemFetcher.Result result = fetchBinary("\"v1\"");
        assertEquals(Verdict.STORED, result.verdict);
        assertEquals("newfile", read(part));
        assertEquals("\"v2\"", result.validator);
    }

    @Test
    public void discardsAPartialFileWithoutAValidator() throws IOException {
        write(part, "junk");
        gateway.replies.add(new FakeReply(200, "fresh"));
        ItemFetcher.Result result = fetchBinary(null);
        assertEquals(Verdict.STORED, result.verdict);
        assertEquals("fresh", read(part));
        assertNull(gateway.requests.get(0).get("Range"));
    }

    @Test
    public void restartsWhenThePartialResponseDoesNotFit() throws IOException {
        write(part, "0123");
        gateway.replies.add(new FakeReply(206, "0123456789").header("Content-Range", "bytes 0-9/10"));
        gateway.replies.add(new FakeReply(200, "0123456789"));
        ItemFetcher.Result result = fetchBinary("\"v1\"");
        assertEquals(Verdict.STORED, result.verdict);
        assertEquals("0123456789", read(part));
        assertEquals(2, gateway.requests.size());
        assertNull(gateway.requests.get(1).get("Range"));
    }

    @Test
    public void finishesAPartialFileThatWasAlreadyComplete() throws IOException {
        write(part, "0123456789");
        gateway.replies.add(new FakeReply(416, "").header("Content-Range", "bytes */10"));
        ItemFetcher.Result result = fetcher.fetchBinary("/api/f", part, "\"v1\"", "audio/mpeg", new Transfer("j", "/api/f"), listener);
        assertEquals(Verdict.STORED, result.verdict);
        assertEquals(10, result.size);
        assertEquals("audio/mpeg", result.contentType);
    }

    @Test
    public void aDroppedConnectionKeepsThePartialForLater() throws IOException {
        gateway.replies.add(new FakeReply(200, "01234").header("ETag", "\"v1\"").length(10));
        ItemFetcher.Result result = fetchBinary(null);
        assertEquals(Verdict.AWAY, result.verdict);
        assertEquals("01234", read(part));
        assertEquals("\"v1\"", listener.validator);
    }

    @Test
    public void anUnreachableServerMeansWait() {
        gateway.unreachable = true;
        assertEquals(Verdict.AWAY, fetchBinary(null).verdict);
    }

    @Test
    public void mapsErrorStatuses() {
        gateway.replies.add(new FakeReply(404, ""));
        assertEquals(Verdict.GONE, fetchBinary(null).verdict);
        gateway.replies.add(new FakeReply(503, ""));
        assertEquals(Verdict.AWAY, fetchBinary(null).verdict);
        gateway.replies.add(new FakeReply(500, ""));
        assertEquals(Verdict.SERVER_ERROR, fetchBinary(null).verdict);
        gateway.replies.add(new FakeReply(401, ""));
        assertEquals(Verdict.AUTH, fetchBinary(null).verdict);
    }

    @Test
    public void refusesAFileThatDoesNotFit() {
        freeBytes = ItemFetcher.RESERVE_BYTES + 5;
        gateway.replies.add(new FakeReply(200, "0123456789"));
        assertEquals(Verdict.STORAGE, fetchBinary(null).verdict);
        assertFalse(part.exists());
    }

    @Test
    public void aStoppedTransferStops() {
        Transfer transfer = new Transfer("j", "/api/f");
        transfer.stop(true);
        assertEquals(Verdict.STOPPED, fetcher.fetchBinary("/api/f", part, null, null, transfer, listener).verdict);
        assertTrue(transfer.deletePartial());
        assertTrue(gateway.requests.isEmpty());
    }

    @Test
    public void stoppingClosesTheOpenResponse() {
        FakeReply reply = new FakeReply(200, "0123456789");
        Transfer transfer = new Transfer("j", "/api/f");
        transfer.attach(reply);
        transfer.stop(false);
        assertTrue(reply.closed);
    }

    @Test
    public void fetchesJson() throws IOException {
        gateway.replies.add(new FakeReply(200, "{\"a\":1}"));
        ItemFetcher.Result result = fetcher.fetchJson("/api/v1/books/1", part, new Transfer("j", "/api/v1/books/1"));
        assertEquals(Verdict.STORED, result.verdict);
        assertEquals(ItemFetcher.JSON, result.contentType);
        assertEquals("{\"a\":1}", read(part));
    }

    @Test
    public void writesPrefetchedJsonWithoutARequest() throws IOException {
        ItemFetcher.Result result = ItemFetcher.writeJson("{\"é\":1}", part);
        assertEquals(Verdict.STORED, result.verdict);
        assertEquals(8, result.size);
        assertEquals("{\"é\":1}", read(part));
        assertTrue(gateway.requests.isEmpty());
    }

    private ItemFetcher.Result fetchBinary(String validator) {
        return fetcher.fetchBinary("/api/f", part, validator, null, new Transfer("j", "/api/f"), listener);
    }

    private static void write(File file, String text) throws IOException {
        Files.write(file.toPath(), text.getBytes(StandardCharsets.UTF_8));
    }

    private static String read(File file) throws IOException {
        return new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8);
    }

    private static final class RecordingListener implements ItemFetcher.Listener {

        long total = -2;
        String validator;
        long lastBytes;

        @Override
        public void onResponse(long totalSize, String validator, String contentType) {
            this.total = totalSize;
            this.validator = validator;
        }

        @Override
        public void onBytes(long bytesOnDisk) {
            lastBytes = bytesOnDisk;
        }
    }

    private static final class FakeGateway implements Gateway {

        final Deque<FakeReply> replies = new ArrayDeque<>();
        final List<Map<String, String>> requests = new ArrayList<>();
        boolean unreachable;

        @Override
        public String instanceId() {
            return "instance";
        }

        @Override
        public Reply get(String pathAndQuery, Map<String, String> headers) throws IOException {
            requests.add(new HashMap<>(headers));
            if (unreachable) throw new IOException("unreachable");
            return replies.removeFirst();
        }
    }

    private static final class FakeReply implements Gateway.Reply {

        private final int status;
        private final byte[] body;
        private final Map<String, String> headers = new HashMap<>();
        private long length;
        boolean closed;

        FakeReply(int status, String body) {
            this.status = status;
            this.body = body.getBytes(StandardCharsets.UTF_8);
            this.length = this.body.length;
        }

        FakeReply header(String name, String value) {
            headers.put(name.toLowerCase(), value);
            return this;
        }

        FakeReply length(long announced) {
            length = announced;
            return this;
        }

        @Override
        public int status() {
            return status;
        }

        @Override
        public String header(String name) {
            return headers.get(name.toLowerCase());
        }

        @Override
        public InputStream body() {
            return new ByteArrayInputStream(body);
        }

        @Override
        public long contentLength() {
            return length;
        }

        @Override
        public void close() {
            closed = true;
        }
    }
}
