/** The BookOrbit++ Android package a server image carries. */
export interface AppPackageRelease {
  packageName: string;
  /** Android's own ordering: a higher number is a newer app. */
  versionCode: number;
  versionName: string;
  /** The lowest Android API level the package installs on. */
  minSdk: number;
  size: number;
  sha256: string;
  /** SHA-256 of the signing certificate. Android only updates an app with a package signed by the same key. */
  signerSha256: string;
}

export interface AppUpdateResponse {
  /** Null when this server was built without an app package. */
  release: AppPackageRelease | null;
}
