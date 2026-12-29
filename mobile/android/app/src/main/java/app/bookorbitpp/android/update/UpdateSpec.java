package app.bookorbitpp.android.update;

import java.util.regex.Pattern;

/** The package the server described: what the downloaded file has to turn out to be. */
record UpdateSpec(long versionCode, String versionName, long size, String sha256) {

    private static final Pattern SHA256 = Pattern.compile("[0-9a-f]{64}");

    UpdateSpec {
        if (versionCode <= 0 || size <= 0) throw new IllegalArgumentException("version and size must be positive");
        if (versionName == null || versionName.isEmpty()) throw new IllegalArgumentException("versionName is required");
        // Also a file name and part of a URL here.
        if (sha256 == null || !SHA256.matcher(sha256).matches()) throw new IllegalArgumentException("sha256 is malformed");
    }
}
