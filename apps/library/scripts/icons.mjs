import { resolve } from 'node:path';
import { writeIcon } from '@rezics/brand-tools';

const output = resolve(import.meta.dirname, '../.temp/app');
await Promise.all([
  writeIcon('library', resolve(output, 'library.png'), 256),
  writeIcon('library', resolve(output, 'library.ico')),
  // Electron uses the transparency of a template image for the macOS menu bar.
  writeIcon('library-mono', resolve(output, 'libraryTemplate.png'), 18),
  writeIcon('library-mono', resolve(output, 'libraryTemplate@2x.png'), 36),
]);
