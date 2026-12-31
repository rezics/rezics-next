const failure = "parent.postMessage({type:'rezics.interactive.failed',visit:window.name},'*')";
const hashes = (values: readonly string[]) => values.map((value) => "'sha256-" + value + "'").join(' ');

export function interactiveHeaders(site: string, scripts: readonly string[], styles: readonly string[]) {
  const policy = [
    'sandbox allow-scripts',
    "default-src 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "form-action 'none'",
    'frame-ancestors ' + site,
    "frame-src 'none'",
    "worker-src 'none'",
    "connect-src 'none'",
    'script-src ' + (scripts.length ? hashes(scripts) : "'none'"),
    "script-src-attr 'none'",
    'style-src ' + (styles.length ? "'unsafe-hashes' " + hashes(styles) : "'none'"),
    'img-src data:',
    'media-src data:',
    'font-src data:',
  ].join('; ');
  return new Headers({
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': policy,
    'cache-control': 'private, no-store, no-transform',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-dns-prefetch-control': 'off',
    'x-robots-tag': 'noindex, nofollow, noarchive',
    'permissions-policy': [
      'accelerometer',
      'autoplay',
      'bluetooth',
      'camera',
      'clipboard-read',
      'clipboard-write',
      'display-capture',
      'encrypted-media',
      'fullscreen',
      'gamepad',
      'geolocation',
      'gyroscope',
      'hid',
      'idle-detection',
      'local-fonts',
      'magnetometer',
      'microphone',
      'midi',
      'payment',
      'picture-in-picture',
      'publickey-credentials-create',
      'publickey-credentials-get',
      'screen-wake-lock',
      'serial',
      'storage-access',
      'usb',
      'web-share',
      'window-management',
      'xr-spatial-tracking',
    ]
      .map((feature) => feature + '=()')
      .join(', '),
  });
}

export async function failedLaunch(site: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(failure));
  const headers = interactiveHeaders(site, [btoa(String.fromCharCode(...new Uint8Array(digest)))], []);
  return new Response('<!doctype html><script>' + failure + '</script>', { status: 404, headers });
}
