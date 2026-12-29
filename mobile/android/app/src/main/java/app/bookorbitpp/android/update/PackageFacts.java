package app.bookorbitpp.android.update;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import androidx.annotation.Nullable;
import androidx.core.content.pm.PackageInfoCompat;
import java.io.File;
import java.util.HashSet;
import java.util.Set;

/** What Android itself reads from the installed app or from a package file. */
record PackageFacts(String packageName, long versionCode, String versionName, int minSdk, Set<String> signers) {

    static PackageFacts installed(Context context) {
        try {
            return from(context.getPackageManager().getPackageInfo(context.getPackageName(), signatureFlags()));
        } catch (PackageManager.NameNotFoundException impossible) {
            throw new IllegalStateException("The running app is not installed", impossible);
        }
    }

    /** Null when the file is not a package Android can read. */
    @Nullable
    static PackageFacts of(Context context, File apk) {
        PackageInfo info = context.getPackageManager().getPackageArchiveInfo(apk.getPath(), signatureFlags());
        return info == null || info.applicationInfo == null ? null : from(info);
    }

    /** Android 9 reads a file's certificates only when the older flag is there too. */
    @SuppressWarnings("deprecation")
    private static int signatureFlags() {
        int legacy = PackageManager.GET_SIGNATURES;
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? legacy | PackageManager.GET_SIGNING_CERTIFICATES : legacy;
    }

    @SuppressWarnings("deprecation")
    private static PackageFacts from(PackageInfo info) {
        Signature[] signatures = info.signatures;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && info.signingInfo != null) signatures = info.signingInfo.getApkContentsSigners();
        Set<String> signers = new HashSet<>();
        if (signatures != null) for (Signature signature : signatures) signers.add(Sha256.of(signature.toByteArray()));
        return new PackageFacts(
            info.packageName,
            PackageInfoCompat.getLongVersionCode(info),
            info.versionName == null ? "" : info.versionName,
            info.applicationInfo.minSdkVersion,
            signers
        );
    }
}
