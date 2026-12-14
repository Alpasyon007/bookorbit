package app.bookorbitpp.android.offline;

import androidx.annotation.Nullable;

/** Finds the stored copy of a same-origin API request, by path and query. */
public interface OfflineLookup {

    @Nullable
    StoredResource find(String pathAndQuery);

    final class Holder {

        private static volatile OfflineLookup lookup = pathAndQuery -> null;

        private Holder() {}

        public static OfflineLookup get() {
            return lookup;
        }

        public static void install(OfflineLookup installed) {
            lookup = installed;
        }
    }
}
