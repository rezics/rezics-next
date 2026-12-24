import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { writeIcon } from '@rezics/brand-tools';

const root = resolve(import.meta.dirname, '..');
const destination = process.argv[2];
if (destination === 'desktop') {
  const icon = (file, size) => writeIcon('vault', resolve(root, 'src-tauri/icons', file), size);
  await Promise.all([
    icon('32x32.png', 32),
    icon('128x128.png', 128),
    icon('128x128@2x.png', 256),
    icon('icon.png', 512),
    icon('icon.ico'),
    icon('icon.icns'),
  ]);
} else if (destination === 'mobile' || ['android', 'ios'].includes(process.env.TAURI_ENV_PLATFORM)) {
  const stage = resolve(root, '.temp/mobile-icons');
  // Composite before resizing so iOS receives fully opaque pixels. Android masks each layer independently.
  await Promise.all([
    writeIcon('vault', resolve(stage, 'app.png'), 1024, { scale: 0.8, background: '#ffffff' }),
    writeIcon('vault', resolve(stage, 'foreground.png'), 432, { scale: 0.5 }),
    writeIcon('vault-mono', resolve(stage, 'mono.png'), 432, { scale: 0.5 }),
  ]);
  const manifest = resolve(stage, 'icon.json');
  await writeFile(
    manifest,
    JSON.stringify({
      default: 'app.png',
      bg_color: '#ffffff',
      android_fg: 'foreground.png',
      android_monochrome: 'mono.png',
    }),
  );
  const cli = createRequire(import.meta.url).resolve('@tauri-apps/cli/tauri.js');
  // Keep Tauri’s opaque fallback icons separate from the transparent desktop icon set.
  execFileSync(process.execPath, [cli, 'icon', manifest, '--output', stage], { cwd: root, stdio: 'inherit' });
  for (const [icons, resources] of [
    ['android', 'android/app/src/main/res'],
    ['ios', 'apple/Assets.xcassets/AppIcon.appiconset'],
  ]) {
    const directory = resolve(root, 'src-tauri/gen', resources);
    if (existsSync(directory)) await cp(resolve(stage, icons), directory, { recursive: true });
  }
}
