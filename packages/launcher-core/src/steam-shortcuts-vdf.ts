import { crc32 } from 'node:zlib';

export const maxShortcutBytes = 8 * 1024 * 1024;
const header = Buffer.from('\x00shortcuts\x00');
const end = Buffer.from([8, 8]);
const invalid = 'The Steam shortcuts file is damaged or uses an unsupported format.';

type Shortcut = {
  instanceId: string;
  title: string;
  executable: string;
  workingDirectory: string;
  launchOptions: string;
};

function steamAppId(exe: string, name: string) {
  return (crc32(Buffer.from(exe + name)) | 0x8000_0000) >>> 0;
}

// Validate the binary KeyValues tree, but leave all existing entries in their original encoding.
function availableIndex(bytes: Buffer, shortcut: Shortcut, exe: string, appId: number) {
  if (!bytes.subarray(0, header.length).equals(header)) throw new Error(invalid);
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  let offset = header.length;
  let fields = 0;
  function text() {
    const stop = bytes.indexOf(0, offset);
    if (stop < 0) throw new Error(invalid);
    const value = decoder.decode(bytes.subarray(offset, stop));
    offset = stop + 1;
    return value;
  }

  function object(depth: number) {
    if (depth > 16) throw new Error(invalid);
    const values = new Map<string, string | number | null>();
    while (true) {
      const kind = bytes[offset++];
      if (kind === 8) return values;
      if (++fields > 100_000 || offset >= bytes.length) throw new Error(invalid);
      const key = text().toLowerCase();
      if (values.has(key)) throw new Error(invalid);
      if (depth === 1) {
        if (key === 'appid' && kind !== 2) throw new Error(invalid);
        if (['exe', 'appname', 'launchoptions', 'rezicsinstance'].includes(key) && kind !== 1) throw new Error(invalid);
      }
      if (kind === 0) {
        object(depth + 1);
        values.set(key, null);
      } else if (kind === 1) values.set(key, text());
      else if (kind === 2 && offset + 4 <= bytes.length) {
        values.set(key, bytes.readUInt32LE(offset));
        offset += 4;
      } else throw new Error(invalid);
    }
  }

  const indices = new Set<string>();
  while (bytes[offset] !== 8) {
    if (bytes[offset++] !== 0 || indices.size >= 9_999) throw new Error(invalid);
    const index = text();
    if (!/^(0|[1-9]\d*)$/u.test(index) || indices.has(index)) throw new Error(invalid);
    indices.add(index);
    const entry = object(1);
    const program = entry.get('exe');
    const name = entry.get('appname');
    if (
      entry.get('rezicsinstance') === shortcut.instanceId ||
      (program === exe && entry.get('launchoptions') === shortcut.launchOptions)
    )
      throw new Error(
        'Steam already has a shortcut for this installation. Use it in your Steam Library or choose another account.',
      );
    const id =
      entry.get('appid') ??
      (typeof program === 'string' && typeof name === 'string' ? steamAppId(program, name) : undefined);
    if (id === appId) throw new Error('Another Steam shortcut has this app ID. Choose another shortcut title.');
  }
  if (!bytes.subarray(offset).equals(end)) throw new Error(invalid);
  let next = 0;
  while (indices.has(String(next))) next++;
  return { next, fields };
}

export function appendSteamShortcut(previous: Buffer | undefined, shortcut: Shortcut) {
  if (previous && previous.length > maxShortcutBytes) throw new Error(invalid);
  const bytes = previous?.length ? previous : Buffer.concat([header, end]);
  const exe = `"${shortcut.executable}"`;
  const appId = steamAppId(exe, shortcut.title);
  const { next, fields } = availableIndex(bytes, shortcut, exe, appId);
  const entry = [Buffer.from(`\x00${next}\x00`)];
  let fieldCount = fields;
  function field(name: string, value: string | number | null) {
    fieldCount++;
    const type = value === null ? 0 : typeof value === 'string' ? 1 : 2;
    entry.push(Buffer.from(`${String.fromCharCode(type)}${name}\x00`));
    if (typeof value === 'string') entry.push(Buffer.from(`${value}\x00`));
    if (typeof value === 'number') {
      const integer = Buffer.alloc(4);
      integer.writeUInt32LE(value);
      entry.push(integer);
    }
  }
  field('appid', appId);
  field('appname', shortcut.title);
  field('exe', exe);
  field('StartDir', `"${shortcut.workingDirectory}"`);
  field('icon', '');
  field('ShortcutPath', '');
  field('LaunchOptions', shortcut.launchOptions);
  field('IsHidden', 0);
  field('AllowDesktopConfig', 1);
  field('AllowOverlay', 1);
  field('OpenVR', 0);
  field('Devkit', 0);
  field('DevkitOverrideAppID', 0);
  field('LastPlayTime', 0);
  field('DevkitGameID', '');
  field('FlatpakAppID', '');
  field('rezicsInstance', shortcut.instanceId);
  field('tags', null);
  field('0', 'REZICS');
  // Close tags and the new entry, then restore the two top-level terminators.
  const contents = Buffer.concat([bytes.subarray(0, -2), ...entry, end, end]);
  if (contents.length > maxShortcutBytes || fieldCount > 100_000)
    throw new Error('Adding this game would exceed the Steam shortcuts file limit.');
  return { contents, appId, gameId: String((BigInt(appId) << 32n) | 0x0200_0000n) };
}
