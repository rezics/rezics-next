import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readMark, writeIcon } from '@rezics/brand-tools';
import { nativePageStyles } from '@rezics/brand-tools/native-page';

const mobile = resolve(import.meta.dirname, '..');
const webDir = resolve(mobile, '.temp/native-assets');
const template = await readFile(resolve(mobile, 'native-assets/index.html'), 'utf8');
// The hosted WebView must be able to display its failure page without another request.
await mkdir(webDir, { recursive: true });
await writeFile(
  resolve(webDir, 'index.html'),
  template
    .replace('{{REZICS_MARK}}', readMark('rezics').toString('base64'))
    .replace('/* REZICS_PAGE */', () => nativePageStyles('inline')),
);

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [density, ratio] of Object.entries(densities)) {
  const dir = resolve(mobile, '.temp/android-res', 'drawable-' + density);
  // Keep the mark's outer corners inside the 66dp adaptive and 192dp splash safe circles.
  await writeIcon('rezics', resolve(dir, 'rezics_foreground.png'), 108 * ratio, { scale: 48 / 108 });
  await writeIcon('rezics', resolve(dir, 'rezics_splash.png'), 288 * ratio, { scale: 144 / 288 });
}
