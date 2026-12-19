import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { _android } from 'playwright';

const port = Number(process.env.ANDROID_ADB_SERVER_PORT || 5037);
const pkg = 'app.rezics.vault';

// Only use disposable emulators with fresh debug installations. Never replace
// an existing port mapping or install automation helpers on a device.
function host(serial, devices, socket) {
  const device = devices.find((d) => d.serial() === serial);
  assert.ok(device, 'Start the requested emulator before running the walk.');
  const adb = (...args) =>
    execFileSync('adb', ['-P', String(port), '-s', serial, ...args], { encoding: 'utf8', timeout: 30000 }).trim();
  assert.equal(adb('shell', 'getprop', 'ro.kernel.qemu'), '1');
  const api = Number(adb('shell', 'getprop', 'ro.build.version.sdk'));
  const flags = adb('shell', 'dumpsys', 'package', pkg)
    .match(/^\s*flags=\[([^\]]+)\]/m)?.[1]
    ?.split(/\s+/);
  assert.ok(flags?.includes('DEBUGGABLE'), 'Install the debug APK in the disposable emulator.');
  assert.ok(!flags.includes('ALLOW_BACKUP'), 'A system backup could copy the paired device identity.');
  const launch = () => adb('shell', 'am', 'start', '-W', '-n', pkg + '/.MainActivity');
  let linked = false;
  return {
    pkg,
    api,
    adb,
    launch,
    link() {
      adb('reverse', '--no-rebind', socket, socket);
      linked = true;
    },
    unlink() {
      if (linked) adb('reverse', '--remove', socket);
      linked = false;
    },
    async stop(page) {
      const closed = once(page, 'close', { signal: AbortSignal.timeout(20000) });
      adb('shell', 'am', 'force-stop', pkg);
      await closed;
    },
    async open() {
      launch();
      // A process closes before Android's WebView inventory drops its stale entry.
      const pid = adb('shell', 'pidof', pkg);
      assert.match(pid, /^\d+$/);
      const view = await device.webView({ socketName: 'webview_devtools_remote_' + pid }, { timeout: 24000 });
      const page = await view.page();
      page.setDefaultTimeout(18000);
      return page;
    },
  };
}

export async function withPhones(ctx, serials, run) {
  for (const serial of serials) assert.match(serial ?? '', /^emulator-[0-9]+$/);
  assert.equal(new Set(serials).size, serials.length, 'Use a different disposable emulator for each installation.');
  const devices = await _android.devices({ port, omitDriverInstall: true });
  try {
    const phones = serials.map((serial) => host(serial, devices, 'tcp:' + new URL(ctx.sync).port));
    try {
      await run(...phones);
    } finally {
      await Promise.all(phones.map(async (phone) => phone.unlink()));
    }
  } finally {
    await Promise.all(devices.map((d) => d.close()));
  }
}
