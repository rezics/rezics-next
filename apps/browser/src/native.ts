// The Android build omits the permission even if Chromium exposes API stubs.
export function nativeMessaging() {
  const runtime = globalThis.chrome?.runtime;
  return (
    typeof runtime?.connectNative === 'function' &&
    runtime.getManifest().permissions?.includes('nativeMessaging') === true
  );
}
