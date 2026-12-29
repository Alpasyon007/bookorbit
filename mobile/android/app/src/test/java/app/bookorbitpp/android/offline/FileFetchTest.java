package app.bookorbitpp.android.offline;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;

import app.bookorbitpp.android.offline.FileFetch.Outcome;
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

public class FileFetchTest {

    @Rule
    public TemporaryFolder folder = new TemporaryFolder();

    private final FakeServer server = new FakeServer();
    private File part;
    private long lastBytes;

    @Before
    public void setUp() throws IOException {
        part = new File(folder.newFolder("app-update"), "abc.part");
    }

    @Test
    public void continuesByItselfWhenTheConnectionDrops() throws IOException {
        server.replies.add(new Reply(200, "0123", 10).header("ETag", "\"v1\""));
        server.replies.add(new Reply(206, "456", 6).header("Content-Range", "bytes 4-9/10"));
        server.replies.add(new Reply(206, "789", 3).header("Content-Range", "bytes 7-9/10"));
        assertEquals(Outcome.STORED, fetch());
        assertEquals("0123456789", read());
        assertEquals("bytes=4-", server.requests.get(1).get("Range"));
        assertEquals("\"v1\"", server.requests.get(1).get("If-Range"));
        assertEquals("bytes=7-", server.requests.get(2).get("Range"));
        assertEquals(10, lastBytes);
    }

    @Test
    public void keepsWhatItHasForALaterAttempt() throws IOException {
        server.replies.add(new Reply(200, "0123", 10).header("ETag", "\"v1\""));
        assertEquals(Outcome.UNREACHABLE, fetch());
        assertEquals("0123", read());

        server.replies.add(new Reply(206, "456789", 6).header("Content-Range", "bytes 4-9/10"));
        assertEquals(Outcome.STORED, fetch());
        assertEquals("0123456789", read());
    }

    @Test
    public void startsOverWhenTheServerHasAnotherFile() throws IOException {
        server.replies.add(new Reply(200, "OLD!", 10).header("ETag", "\"v1\""));
        fetch();
        server.replies.add(new Reply(200, "new", 3).header("ETag", "\"v2\""));
        assertEquals(Outcome.STORED, fetch());
        assertEquals("new", read());
    }

    @Test
    public void givesUpAfterAttemptsThatBringNothing() {
        assertEquals(Outcome.UNREACHABLE, fetch());
        assertEquals(3, server.requests.size());
    }

    @Test
    public void saysWhyTheServerRefused() {
        server.replies.add(new Reply(401, "", 0));
        assertEquals(Outcome.SIGNED_OUT, fetch());
        server.replies.add(new Reply(404, "", 0));
        assertEquals(Outcome.GONE, fetch());
        server.replies.add(new Reply(500, "", 0));
        assertEquals(Outcome.SERVER_ERROR, fetch());
    }

    @Test
    public void refusesAFileThatDoesNotFitOnThePhone() {
        server.replies.add(new Reply(200, "0123456789", 10));
        FileFetch full = new FileFetch(server, dir -> ItemFetcher.RESERVE_BYTES + 9, 1);
        assertEquals(Outcome.STORAGE, full.fetch("/api/f", part, bytes -> {}));
        assertFalse(part.exists());
    }

    @Test
    public void stopsWhileWaitingToRetry() throws InterruptedException {
        FileFetch waiting = new FileFetch(server, dir -> Long.MAX_VALUE / 2, 60_000);
        Outcome[] outcome = new Outcome[1];
        Thread worker = new Thread(() -> outcome[0] = waiting.fetch("/api/f", part, bytes -> {}));
        worker.start();
        while (worker.getState() != Thread.State.TIMED_WAITING) Thread.sleep(5);
        waiting.stop();
        worker.join(5_000);
        assertEquals(Outcome.STOPPED, outcome[0]);
        assertEquals(1, server.requests.size());
    }

    @Test
    public void discardForgetsTheValidatorToo() throws IOException {
        server.replies.add(new Reply(200, "0123", 10).header("ETag", "\"v1\""));
        fetch();
        FileFetch.discard(part);
        server.replies.add(new Reply(200, "0123456789", 10));
        assertEquals(Outcome.STORED, fetch());
        assertNull(server.requests.get(server.requests.size() - 1).get("Range"));
    }

    private Outcome fetch() {
        server.requests.clear();
        return new FileFetch(server, dir -> Long.MAX_VALUE / 2, 1).fetch("/api/f", part, bytes -> lastBytes = bytes);
    }

    private String read() throws IOException {
        return new String(Files.readAllBytes(part.toPath()), StandardCharsets.UTF_8);
    }

    /** Answers with the queued replies, then cannot be reached. */
    private static final class FakeServer implements Gateway {

        final Deque<Reply> replies = new ArrayDeque<>();
        final List<Map<String, String>> requests = new ArrayList<>();

        @Override
        public String instanceId() {
            return "instance";
        }

        @Override
        public synchronized Gateway.Reply get(String pathAndQuery, Map<String, String> headers) throws IOException {
            requests.add(new HashMap<>(headers));
            if (replies.isEmpty()) throw new IOException("unreachable");
            return replies.removeFirst();
        }
    }

    /** A body shorter than the announced length is a dropped connection. */
    private static final class Reply implements Gateway.Reply {

        private final int status;
        private final byte[] body;
        private final long length;
        private final Map<String, String> headers = new HashMap<>();

        Reply(int status, String body, long length) {
            this.status = status;
            this.body = body.getBytes(StandardCharsets.UTF_8);
            this.length = length;
        }

        Reply header(String name, String value) {
            headers.put(name.toLowerCase(), value);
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
        public void close() {}
    }
}
