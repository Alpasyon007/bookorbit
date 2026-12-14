package app.bookorbitpp.android.offline;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** A download plan handed over by the web client. */
final class JobSpec {

    static final List<String> KINDS = List.of("ebook", "pdf", "comic", "audiobook");

    final String id;
    final long bookId;
    final String kind;
    final String title;
    /** One entry per canonical URL, in plan order. */
    final List<ItemSpec> items;

    JobSpec(String id, long bookId, String kind, String title, List<ItemSpec> items) {
        if (id == null || id.isEmpty()) throw new IllegalArgumentException("job id is required");
        if (!KINDS.contains(kind)) throw new IllegalArgumentException("unknown kind");
        this.id = id;
        this.bookId = bookId;
        this.kind = kind;
        this.title = title == null ? "" : title;
        Map<String, ItemSpec> unique = new LinkedHashMap<>();
        for (ItemSpec item : items) unique.putIfAbsent(item.url, item);
        this.items = Collections.unmodifiableList(new ArrayList<>(unique.values()));
    }

    static final class ItemSpec {

        /** Canonical key. */
        final String url;
        /** The URL exactly as the client asked for it; this is what is requested. */
        final String requestUrl;
        final boolean binary;
        final boolean optional;
        final Long expectedBytes;
        final String prefetched;

        ItemSpec(String requestUrl, boolean binary, boolean optional, Long expectedBytes, String prefetched) {
            String canonical = OfflineUrls.canonical(requestUrl);
            if (canonical == null || !canonical.startsWith("/api/")) throw new IllegalArgumentException("item url must be an /api/ path");
            if (binary && prefetched != null) throw new IllegalArgumentException("only JSON items can be prefetched");
            this.url = canonical;
            this.requestUrl = requestUrl.trim();
            this.binary = binary;
            this.optional = optional;
            this.expectedBytes = expectedBytes != null && expectedBytes >= 0 ? expectedBytes : null;
            this.prefetched = prefetched;
        }
    }
}
