package app.bookorbitpp.android.net;

import androidx.annotation.Nullable;
import java.util.ArrayList;
import java.util.List;

/** Turns what someone typed as a server address into the origins worth trying. */
public final class ServerAddress {

    private ServerAddress() {}

    /** {@code scheme://host[:port]}, lower case, without the default port or any path; null when it is not an http(s) address. */
    @Nullable
    public static String normalize(@Nullable String raw) {
        if (raw == null) return null;
        String value = raw.trim();
        if (value.isEmpty()) return null;
        return AppUrls.originOf(value);
    }

    /** One origin when a scheme was typed; otherwise https first, then http for servers on a home network. */
    public static List<String> candidates(@Nullable String raw) {
        List<String> origins = new ArrayList<>();
        if (raw == null || raw.trim().isEmpty()) return origins;
        String value = raw.trim();
        if (value.contains("://")) {
            String origin = normalize(value);
            if (origin != null) origins.add(origin);
            return origins;
        }
        if (value.startsWith("//")) value = value.substring(2);
        String secure = normalize("https://" + value);
        String plain = normalize("http://" + value);
        if (secure != null) origins.add(secure);
        if (plain != null) origins.add(plain);
        return origins;
    }
}
