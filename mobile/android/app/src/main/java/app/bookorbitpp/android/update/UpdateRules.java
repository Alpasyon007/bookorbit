package app.bookorbitpp.android.update;

import androidx.annotation.Nullable;

/**
 * Whether a package file may replace the installed app. Android's installer enforces the app id, the
 * signing key and the version again; asking first gives a reason a person can act on.
 */
final class UpdateRules {

    private UpdateRules() {}

    /** Null when the package is a proper update. */
    @Nullable
    static UpdateFailure check(PackageFacts installed, @Nullable PackageFacts candidate, long describedVersionCode, int deviceSdk) {
        if (candidate == null) return UpdateFailure.CORRUPT;
        if (!candidate.packageName().equals(installed.packageName())) return UpdateFailure.OTHER_APP;
        if (candidate.signers().isEmpty() || !candidate.signers().equals(installed.signers())) return UpdateFailure.OTHER_KEY;
        if (candidate.versionCode() <= installed.versionCode()) return UpdateFailure.NOT_NEWER;
        if (candidate.versionCode() != describedVersionCode) return UpdateFailure.CORRUPT;
        if (candidate.minSdk() > deviceSdk) return UpdateFailure.ANDROID_TOO_OLD;
        return null;
    }
}
