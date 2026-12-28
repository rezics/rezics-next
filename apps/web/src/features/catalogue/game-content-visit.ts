/** Public statement and target identity on one native page. */
export type GameSlot = { holder: string; statement: string; cursor?: string };
export type PackageEvidence = { holder: string; statement: string; revision: number; target?: string };
export type GameItemAddress = GameSlot & {
  group: 'edition' | 'bundle' | 'addon' | 'release' | 'arc' | 'package';
  included?: GameSlot;
  compare?: GameSlot;
  evidence?: PackageEvidence;
};
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const slot = '(' + uuid + ')-(' + uuid + ')(?:~([^?&]+))?';
const item = new RegExp(
  '^#game-item-(edition|bundle|addon|release|arc|package)-' +
    slot +
    '(?:[?](?:included|compare)=' +
    slot +
    ')?(?:[?&]evidence=(' +
    uuid +
    ')-(' +
    uuid +
    ')-([1-9][0-9]{0,15})(?:-(' +
    uuid +
    '))?)?$',
);

function point({ holder, statement, cursor }: GameSlot) {
  return holder + '-' + statement + (cursor ? '~' + encodeURIComponent(cursor) : '');
}
export function gameItemFragment(address: GameItemAddress) {
  const { evidence } = address;
  return (
    '#game-item-' +
    address.group +
    '-' +
    point(address) +
    (address.included ? '?included=' + point(address.included) : '') +
    (address.compare ? '?compare=' + point(address.compare) : '') +
    (evidence
      ? (address.compare ? '&' : '?') +
        'evidence=' +
        point(evidence) +
        '-' +
        evidence.revision +
        (evidence.target ? '-' + evidence.target : '')
      : '')
  );
}
function parseSlot(match: RegExpExecArray, index: number): GameSlot | undefined {
  const holder = match[index],
    statement = match[index + 1],
    token = match[index + 2];
  if (!holder || !statement) return;
  const cursor = token && decodeURIComponent(token);
  if (cursor && (cursor.length > 4096 || /[\u0000-\u001f\u007f]/u.test(cursor))) return;
  return { holder, statement, ...(cursor ? { cursor } : {}) };
}
export function gameItemReturn(fragment: string): GameItemAddress | undefined {
  if (fragment.length > 25000) return;
  const match = item.exec(fragment);
  if (!match) return;
  try {
    const group = match[1] as GameItemAddress['group'];
    const base = parseSlot(match, 2);
    if (!base) return;
    const included = group === 'edition' || group === 'bundle' ? parseSlot(match, 5) : undefined;
    const compare = group === 'package' ? parseSlot(match, 5) : undefined;
    if (compare?.holder === base.holder) return;
    const evidence =
      match[8] && match[9]
        ? {
            holder: match[8],
            statement: match[9],
            revision: Number(match[10]),
            ...(match[11] ? { target: match[11] } : {}),
          }
        : undefined;
    if (
      evidence &&
      (group !== 'package' ||
        !Number.isSafeInteger(evidence.revision) ||
        evidence.target === evidence.holder ||
        (evidence.holder !== base.holder && evidence.holder !== compare?.holder))
    )
      return;
    const address = {
      group,
      ...base,
      ...(evidence ? { evidence } : {}),
      ...(included ? { included } : {}),
      ...(compare ? { compare } : {}),
    };
    if (gameItemFragment(address) === fragment) return address;
  } catch {
    return;
  }
}

const appearance = new RegExp(
  '^#character-appearance-(' + uuid + ')-(' + uuid + ')(?:-performance-(' + uuid + ')-(' + uuid + '))?$',
);

/** Multiple performances may share the same character and person, even within one work. */
export function characterFragment(
  character: string,
  statement: string,
  performance?: { person: string; statement: string },
) {
  const base = '#character-appearance-' + character + '-' + statement;
  return performance ? base + '-performance-' + performance.person + '-' + performance.statement : base;
}

export function characterReturn(fragment: string) {
  const match = appearance.exec(fragment);
  if (!match) return;
  return {
    character: match[1]!,
    statement: match[2]!,
    ...(match[3] && match[4] ? { performance: { person: match[3], statement: match[4] } } : {}),
  };
}
