import { resolve } from 'node:path';
import { writeIcon } from '@rezics/brand-tools';

const output = resolve(import.meta.dirname, '../.temp/app');
await Promise.all([
  writeIcon('launcher', resolve(output, 'launcher.png'), 256),
  writeIcon('launcher', resolve(output, 'launcher.ico')),
  // Electron uses the transparency of a template image for the macOS menu bar.
  writeIcon('launcher-mono', resolve(output, 'launcherTemplate.png'), 18),
  writeIcon('launcher-mono', resolve(output, 'launcherTemplate@2x.png'), 36),
]);
