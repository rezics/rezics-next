import { readFileSync } from 'node:fs';

export const fixture = (path: string) => new URL(`../../../../specs/fixtures/imports/${path}`, import.meta.url);

export function vndbArchive(): Uint8Array {
  const encoder = new TextEncoder();
  const member = (path: string, bytes: Uint8Array) => {
    const header = new Uint8Array(512);
    const put = (offset: number, text: string) => header.set(encoder.encode(text), offset);
    put(0, path);
    for (const offset of [100, 108, 116]) put(offset, '0000644\0');
    put(124, `${bytes.length.toString(8).padStart(11, '0')}\0`);
    put(136, '00000000000\0');
    put(148, '        ');
    put(156, '0');
    put(257, 'ustar\0');
    put(263, '00');
    put(
      148,
      `${header
        .reduce((sum, byte) => sum + byte, 0)
        .toString(8)
        .padStart(6, '0')}\0 `,
    );
    return Buffer.concat([header, bytes, new Uint8Array((512 - (bytes.length % 512)) % 512)]);
  };
  const parts: Uint8Array[] = [];
  for (const name of ['vn.header', 'vn', 'vn_titles.header', 'vn_titles', 'entry_meta.header', 'entry_meta']) {
    parts.push(member(`db/${name}`, readFileSync(fixture(`vndb-tables/db/${name}`))));
  }
  parts.push(new Uint8Array(1024));
  return Buffer.concat(parts);
}
