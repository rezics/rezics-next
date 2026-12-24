// Build a reversible overlay from the pinned Chromium objects and the Browser
// vector. The input set deliberately excludes site, store and private-mode icons.
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ico, readMark, renderPng, writeIcon } from '../../scripts/brand-icons.mjs';

const workspace = new URL('../../apps/browser/package.json', import.meta.url);
const sharp = createRequire(workspace)('sharp');
const fontfile = fileURLToPath(
  new URL('node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2', workspace),
);
const [src, stage] = process.argv.slice(2);
const svg = readMark('browser').toString();
const theme = 'chrome/app/theme/chromium';
const android = 'chrome/android/java/res';
const styles = 'components/browser_ui/styles/android/java/res_chromium';
const white = '#ffffff';

// Android vectors and Chromium .icon files are native outlines. Accept only
// this mark's path grammar. Fail loudly on an unsupported source revision.
const paths = [...svg.matchAll(/<path fill="(#[0-9a-f]{6})" d="([^"]+)" transform="rotate\((\d+) 50 50\)"\/>/gi)];
if (
  !svg.includes('viewBox="0 0 100 100"') ||
  !paths.length ||
  paths.length !== svg.match(/<path/g)?.length ||
  paths.some((p) => p[1] !== paths[0][1] || !/^M\d+ \d+(L\d+ \d+)+Z$/.test(p[2]))
) {
  throw new Error('Review native path conversion for the new Browser mark');
}
const blue = paths[0][1];

async function overlay(path, render) {
  const original = execFileSync('git', ['show', 'HEAD:' + path], { cwd: src, maxBuffer: 8 * 1024 * 1024 });
  const input = join(stage, 'a', path);
  const output = join(stage, 'b', path);
  await mkdir(dirname(input), { recursive: true });
  await mkdir(dirname(output), { recursive: true });
  await writeFile(input, original);
  const data = await render(original);
  if (data !== undefined) await writeFile(output, data);
}

function androidVector(original, scale = 1, monochrome = false) {
  const xml = original.toString();
  const prefix = xml.slice(0, xml.indexOf('<vector'));
  const size = monochrome ? '108dp' : xml.match(/android:width="([^"]+)"/)[1];
  const tint = xml.match(/android:tint="[^"]+"/)?.[0] ?? '';
  const offset = 50 * (1 - scale);
  const layers = paths
    .map(([, color, d, angle]) => {
      const ink = monochrome || tint ? white : color;
      return `    <group android:rotation="${angle}" android:pivotX="50" android:pivotY="50">
      <path android:fillColor="${ink}" android:pathData="${d}"/>
    </group>`;
    })
    .join('\n');
  const circle =
    size === '31dp'
      ? '  <path android:fillColor="#ffffff" android:pathData="M50,0a50,50 0,1 0,0,100a50,50 0,1 0,0,-100"/>\n'
      : '';
  return `${prefix}<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${size}" android:height="${size}"
    android:viewportWidth="100" android:viewportHeight="100"${tint ? ' ' + tint : ''}>
${circle}  <group android:translateX="${offset}" android:translateY="${offset}" android:scaleX="${scale}" android:scaleY="${scale}">
${layers}
  </group>
</vector>
`;
}

function vectorIcon(original) {
  const text = original.toString();
  const dim = Number(text.match(/CANVAS_DIMENSIONS, (\d+),/)[1]);
  const coord = (n) => (((50 + n) * dim) / 100).toFixed(3) + 'f';
  const commands = paths.flatMap(([, , d, angle]) => {
    const radians = (Number(angle) * Math.PI) / 180;
    const c = Math.cos(radians),
      s = Math.sin(radians);
    return [...d.matchAll(/([ML])(\d+) (\d+)/g)]
      .map(([, command, x, y]) => {
        const dx = Number(x) - 50,
          dy = Number(y) - 50;
        return (
          (command === 'M' ? 'MOVE_TO' : 'LINE_TO') +
          ', ' +
          coord(dx * c - dy * s) +
          ', ' +
          coord(dx * s + dy * c) +
          ','
        );
      })
      .concat('CLOSE,');
  });
  return (
    text.slice(0, text.indexOf('CANVAS_DIMENSIONS')) +
    'CANVAS_DIMENSIONS, ' +
    dim +
    ',\nFILL_RULE_NONZERO,\n' +
    commands.join('\n').slice(0, -1) +
    '\n'
  );
}

async function wordmark(width, height, light) {
  const gap = Math.ceil(height / 5);
  const full = width / height > 5;
  const label = full ? 'REZICS Browser' : 'REZICS';
  const color = light ? white : '#202830';
  const text = await sharp({
    text: {
      text: '<span foreground="' + color + '">' + label + '</span>',
      font: 'Manrope Bold 128',
      fontfile,
      rgba: true,
    },
  })
    .resize(width - height - gap, Math.round(height * 0.63), { fit: 'inside' })
    .png()
    .toBuffer({ resolveWithObject: true });
  return sharp({ create: { width, height, channels: 4, background: '#00000000' } })
    .composite([
      { input: await renderPng('browser', height, { ink: light ? white : undefined }), left: 0, top: 0 },
      { input: text.data, left: height + gap, top: Math.round((height - text.info.height) / 2) },
    ])
    .png()
    .toBuffer();
}

async function image(path, options = {}) {
  await overlay(path, (original) => {
    const w = original.readUInt32BE(16),
      h = original.readUInt32BE(20);
    if (w !== h) return wordmark(w, h, path.includes('_white'));
    return renderPng('browser', w, options);
  });
}

async function fileIcon(size, pdf) {
  const sheet =
    '<svg width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">' +
    '<path fill="#fff" stroke="#8998a8" stroke-width="2" d="M10 2H40L54 16V62H10Z"/>' +
    '<path fill="' +
    (pdf ? '#c62832' : '#60728d') +
    '" d="M39 2L54 17H39Z M11 55H53V61H11Z"/></svg>';
  const side = Math.round(size * 0.54);
  return sharp(Buffer.from(sheet))
    .composite([
      { input: await renderPng('browser', side), left: Math.floor((size - side) / 2), top: Math.round(size * 0.28) },
    ])
    .png()
    .toBuffer();
}

async function xpm() {
  const pixels = await sharp(await renderPng('browser', 32))
    .extractChannel(3)
    .raw()
    .toBuffer();
  const rows = Array.from({ length: 32 }, (_, i) =>
    Array.from(pixels.subarray(i * 32, (i + 1) * 32), (a) => (a > 100 ? '.' : ' ')).join(''),
  );
  return (
    '/* XPM */\nstatic char * linux_icon_chromium_32_xpm[] = {\n"32 32 2 1",\n"  c None",\n". c ' +
    blue +
    '",\n"' +
    rows.join('",\n"') +
    '"};\n'
  );
}

for (const size of [16, 24, 48, 64, 128, 256]) {
  await image(theme + '/product_logo_' + size + '.png');
  if (size !== 16) await image(theme + '/linux/product_logo_' + size + '.png');
}
await overlay(theme + '/linux/product_logo_32.xpm', xpm);
await image(theme + '/product_logo_22_mono.png', { ink: '#000000' });
for (const scale of [100, 200]) {
  const path = 'chrome/app/theme/default_' + scale + '_percent/chromium/';
  for (const name of ['16', '32', 'name_22', 'name_22_white']) await image(path + 'product_logo_' + name + '.png');
  if (scale === 100) for (const size of [16, 32]) await image(path + 'linux/product_logo_' + size + '.png');
  for (const suffix of ['', '_white'])
    await image('components/resources/default_' + scale + '_percent/chromium/product_logo' + suffix + '.png');
}

await overlay('chrome/app/vector_icons/browser_logo_old.icon', vectorIcon);
for (const path of ['chrome/app', 'components/omnibox/browser', 'ui/message_center']) {
  await overlay(path + '/vector_icons/chrome_product.icon', vectorIcon);
}
for (const path of [
  theme + '/product_logo.svg',
  theme + '/product_logo_animation.svg',
  'ui/webui/resources/cr_components/searchbox/icons/chrome_product_cr23.svg',
  'ui/webui/resources/cr_components/searchbox/icons/chrome_product_cr23_old.svg',
  'ui/webui/resources/images/chrome_logo_dark.svg',
]) {
  await overlay(path, () => readMark('browser', path.endsWith('_dark.svg') ? white : undefined));
}

for (const path of [
  theme + '/mac/app.icns',
  theme + '/win/chromium.ico',
  'chrome/browser/web_applications/chrome_pwa_launcher/chrome_pwa_launcher.ico',
  'chrome/installer/mini_installer/mini_installer.ico',
  'chrome/installer/setup/setup.ico',
]) {
  await overlay(path, () => writeIcon('browser', join(stage, 'b', path)));
}
for (const kind of ['doc', 'pdf'])
  await overlay(theme + '/win/chromium_' + kind + '.ico', () => ico((n) => fileIcon(n, kind === 'pdf')));
for (const tile of ['SmallLogo', 'Logo']) await image(theme + '/win/tiles/' + tile + '.png', { scale: 0.7 });

const adaptiveScale = 0.6;
for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
  const dir = android + '_chromium_base/mipmap-' + density + '/';
  await image(dir + 'app_icon.png');
  await image(dir + 'layered_app_icon.png', { scale: adaptiveScale });
  await image(android + '/drawable-' + density + '/chrome_logo_blue.png');
  for (const name of ['fre_product_logo', 'product_logo_name'])
    await image(styles + '/drawable-' + density + '/' + name + '.png');
}
await overlay(android + '_chromium_base/drawable/themed_app_icon.xml', (original) =>
  androidVector(original, adaptiveScale, true),
);
for (const file of [
  android + '/drawable/chrome_logo_24dp.xml',
  android + '/drawable/settings_chrome_product_24dp.xml',
  'components/browser_ui/styles/android/java/res/drawable/ic_chrome.xml',
  'components/browser_ui/media/android/java/res/drawable/chrome_product_vd_24.xml',
  'components/autofill/android/browser/java/res/drawable/chrome_product.xml',
])
  await overlay(file, (original) => androidVector(original));
await overlay(android + '/drawable/chrome_logo_on_circular_background.xml', (original) =>
  androidVector(original, 0.72),
);
