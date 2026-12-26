// Read only direct AppState fields. In particular, ignore nested depot and user settings.
export function parseSteamManifest(contents: string, appId: string) {
  let offset = 0;
  const whitespace = /(?:\s+|\/\/[^\n]*)*/y;
  const quoted = /"((?:[^"\\\x00-\x1f]|\\[^\x00-\x1f])*)"/y;
  function skip() {
    whitespace.lastIndex = offset;
    whitespace.exec(contents);
    offset = whitespace.lastIndex;
    return contents[offset];
  }

  function value() {
    skip();
    quoted.lastIndex = offset;
    const match = quoted.exec(contents);
    if (!match) throw new Error('Invalid Steam manifest.');
    offset = quoted.lastIndex;
    return match[1]!.replace(/\\(["\\ntr])/g, (_, c: string) =>
      c === 'n' ? '\n' : c === 'r' ? '\r' : c === 't' ? '\t' : c,
    );
  }

  const fields = new Map<string, string>();
  function object(depth: number) {
    if (depth > 12 || skip() !== '{') throw new Error('Invalid Steam manifest.');
    offset++;
    while (skip() !== '}') {
      const key = value().toLowerCase();
      const nested = skip() === '{';
      if (depth === 0 && ['appid', 'name', 'installdir', 'stateflags', 'buildid'].includes(key)) {
        if (nested || fields.has(key)) throw new Error('Invalid Steam manifest.');
        fields.set(key, value());
      } else if (nested) object(depth + 1);
      else value();
    }
    offset++;
  }

  if (value().toLowerCase() !== 'appstate') throw new Error('Invalid Steam manifest.');
  object(0);
  const name = fields.get('name')?.trim();
  const directory = fields.get('installdir');
  if (skip() !== undefined || fields.get('appid') !== appId || !name || !directory) {
    throw new Error('Missing or inconsistent Steam game details.');
  }
  // FullyInstalled may coexist with other state bits, for example a pending update.
  const flags = fields.get('stateflags');
  if (!flags || !/^\d{1,10}$/u.test(flags) || Number(flags) > 0xffffffff)
    throw new Error('Invalid Steam installation state.');
  return { name, directory, buildId: fields.get('buildid'), installed: (Number(flags) & 4) !== 0 };
}
