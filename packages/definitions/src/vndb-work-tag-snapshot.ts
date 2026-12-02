import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import canonicalize from 'canonicalize';
import { Type, type Static } from 'typebox';
import { Value } from 'typebox/value';

export const VNDB_WORK_TAG_SNAPSHOT_MAX_BYTES = 160 * 1024;
const maxRows = 512;
const maxDepth = 32;
const closed = { additionalProperties: false } as const;
const tagId = Type.String({ pattern: '^g[1-9][0-9]{0,15}$' });
const workId = Type.String({ pattern: '^v[1-9][0-9]{0,15}$' });
const label = Type.String({ minLength: 1, maxLength: 256 });
const positiveBallots = Type.Integer({ minimum: 1, maximum: 32000 });
const spoiler = Type.Union([Type.Literal(0), Type.Literal(1), Type.Literal(2)]);
const marker = Type.Union([Type.Null(), Type.Literal('Minor spoiler'), Type.Literal('Major spoiler')]);
const row = Type.Tuple([
  tagId,
  label,
  Type.Union([Type.Null(), Type.String({ pattern: '^(?:[0-2]\\.[0-9]|3\\.0)$' })]),
  Type.Integer({ minimum: 0, maximum: maxDepth }),
  Type.Union([Type.Null(), positiveBallots]),
  Type.Union([Type.Literal('heading'), Type.Literal('parent'), Type.Literal('inherited'), Type.Literal('direct')]),
  Type.Boolean(),
  Type.Boolean(),
  marker,
]);

/** Exact row shown on the public Work Tags page, in display order. */
export type VndbWorkTagDisplayRow = Readonly<Static<typeof row>>;
type DisplayModes = readonly [
  readonly VndbWorkTagDisplayRow[],
  readonly VndbWorkTagDisplayRow[],
  readonly VndbWorkTagDisplayRow[],
];

export const VNDB_WORK_TAG_ATTRIBUTION = 'The Visual Novel Database (VNDB contributors)';
const sourceSchema = Type.Object(
  {
    url: Type.String({ maxLength: 64 }),
    asOf: Type.String({ pattern: '^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$' }),
    attribution: Type.Literal(VNDB_WORK_TAG_ATTRIBUTION),
    databaseLicence: Type.Literal('ODbL-1.0'),
    contentsLicence: Type.Literal('LicenseRef-DbCL-1.0'),
  },
  closed,
);
const common = { version: Type.Literal(1), workId, source: sourceSchema };
const rows = Type.Array(row, { maxItems: maxRows });
const captured = Type.Object(
  { ...common, capture: Type.Literal('display'), snapshots: Type.Tuple([rows, rows, rows]) },
  closed,
);
const direct = Type.Object(
  { score: Type.Number({ exclusiveMinimum: 0, maximum: 3 }), votes: positiveBallots, spoiler, lie: Type.Boolean() },
  closed,
);
const treeNode = Type.Object(
  { id: tagId, label, mainParent: Type.Union([Type.Null(), tagId]), direct: Type.Union([Type.Null(), direct]) },
  closed,
);
const primaryTree = Type.Object(
  { ...common, capture: Type.Literal('primary-tree'), nodes: Type.Array(treeNode, { maxItems: maxRows }) },
  closed,
);
export const VndbWorkTagSnapshotSchema = Type.Union([captured, primaryTree]);
export type VndbWorkTagSnapshotInput = Static<typeof VndbWorkTagSnapshotSchema>;
export type VndbWorkTagSnapshot = Readonly<{
  workId: string;
  provenance: Readonly<Static<typeof sourceSchema> & { kind: 'captured'; digest: string }>;
  snapshots: DisplayModes;
}>;
const markers = [null, 'Minor spoiler', 'Major spoiler'] as const;

function validLabel(value: string): boolean {
  return (
    value.isWellFormed() &&
    value.trim().length > 0 &&
    !/[\u0000-\u001f\u007f-\u009f]/u.test(value) &&
    utf8ToBytes(value).length <= 768
  );
}

function validDisplay([, , score, depth, votes, kind, lie, inherited, spoiler]: VndbWorkTagDisplayRow, mode: number) {
  if (kind === 'heading')
    return score === null && depth === 0 && votes === null && !lie && !inherited && spoiler === null;
  return (
    score !== null &&
    (kind === 'parent') === (depth === 0) &&
    (kind === 'parent' || inherited === (kind === 'inherited')) &&
    (votes === null) === inherited &&
    (!lie || (!inherited && mode === 2)) &&
    markers.indexOf(spoiler) <= mode
  );
}

/** All modes must be ordered subsets of one observation; only the lie mark can change for shared rows. */
function displaySnapshots(snapshots: DisplayModes): DisplayModes {
  const full = new Map(snapshots[2].map((entry, index) => [entry[0], { entry, index }]));
  const minor = new Set(snapshots[1].map(([id]) => id));
  if (snapshots[0].some(([id]) => !minor.has(id))) throw new TypeError('Inconsistent VNDB tag display snapshot');
  for (let mode = 0; mode < snapshots.length; mode++) {
    let previous = -1;
    for (const entry of snapshots[mode]!) {
      const item = full.get(entry[0]);
      if (
        !item ||
        item.index <= previous ||
        !validLabel(entry[1]) ||
        !validDisplay(entry, mode) ||
        entry.some((value, field) => field !== 6 && value !== item.entry[field])
      ) {
        throw new TypeError('Inconsistent VNDB tag display snapshot');
      }
      previous = item.index;
    }
  }
  return snapshots;
}

type EvidenceNode = Static<typeof treeNode>;
type RatedNode = {
  id: string;
  label: string;
  direct: EvidenceNode['direct'];
  children: RatedNode[];
  score: number;
  spoiler: Static<typeof spoiler>;
};

function byName(left: EvidenceNode, right: EvidenceNode): number {
  const a = [...left.label];
  const b = [...right.label];
  const difference = a.findIndex((value, index) => value !== b[index]);
  if (difference === -1) return a.length - b.length;
  if (b[difference] === undefined) return 1;
  return a[difference]!.codePointAt(0)! - b[difference]!.codePointAt(0)!;
}

/** VNDB renders raw points with printf one-decimal rounding, including ties to even. */
function displayScore(score: number): string {
  const quarters = score * 4;
  if (Number.isInteger(quarters) && quarters % 2 === 1) {
    const lower = Math.floor(score * 10);
    return ((lower + (lower % 2)) / 10).toFixed(1);
  }
  return score.toFixed(1);
}

function treeSnapshots(nodes: EvidenceNode[]): DisplayModes {
  const ordered = [...nodes].sort(byName);
  const byId = new Map(ordered.map((node) => [node.id, node]));
  if (byId.size !== nodes.length || new Set(nodes.map((node) => node.label)).size !== nodes.length)
    throw new TypeError('Repeated VNDB tag in primary tree');
  const children = new Map<string | null, EvidenceNode[]>();
  for (const node of ordered) {
    if (!validLabel(node.label) || (node.mainParent !== null && !byId.has(node.mainParent)))
      throw new TypeError('Incomplete VNDB tag primary tree');
    const branch = children.get(node.mainParent) ?? [];
    branch.push(node);
    children.set(node.mainParent, branch);
  }

  let visited = 0;
  function rate(node: EvidenceNode, level: number): RatedNode {
    if (level > maxDepth) throw new TypeError('VNDB tag tree exceeds depth limit');
    visited++;
    const descendants = (children.get(node.id) ?? []).map((child) => rate(child, level + 1));
    if (!node.direct && !descendants.length) throw new TypeError('VNDB tag branch has no direct aggregate');
    const score = node.direct?.score ?? descendants.reduce((sum, child) => sum + child.score, 0) / descendants.length;
    const visibility =
      node.direct?.spoiler ??
      descendants.reduce<Static<typeof spoiler>>(
        (lowest, child) => (child.spoiler < lowest ? child.spoiler : lowest),
        2,
      );
    return { id: node.id, label: node.label, direct: node.direct, children: descendants, score, spoiler: visibility };
  }
  const roots = (children.get(null) ?? []).map((root) => rate(root, 0));
  if (visited !== nodes.length) throw new TypeError('VNDB tag primary tree contains a cycle');

  function display(mode: Static<typeof spoiler>): VndbWorkTagDisplayRow[] {
    const rows: VndbWorkTagDisplayRow[] = [];
    function render(node: RatedNode, level: number) {
      if (node.spoiler > mode) return;
      const inherited = node.direct === null;
      if (level === 0) {
        rows.push([node.id, node.label, null, 0, null, 'heading', false, false, null]);
      } else {
        const kind = level === 1 ? 'parent' : inherited ? 'inherited' : 'direct';
        rows.push([
          node.id,
          node.label,
          displayScore(node.score),
          level - 1,
          node.direct?.votes ?? null,
          kind,
          mode === 2 && node.direct?.lie === true,
          inherited,
          markers[node.spoiler],
        ]);
      }
      for (const child of node.children) render(child, level + 1);
    }
    for (const root of roots) render(root, 0);
    return rows;
  }
  return [display(0), display(1), display(2)];
}

/** Admit supplied JSON for one known Work. A capture digest identifies the supplied evidence, never its currentness. */
export function projectVndbWorkTagSnapshot(input: unknown, expectedWorkId: string): VndbWorkTagSnapshot {
  if (!Value.Check(VndbWorkTagSnapshotSchema, input)) throw new TypeError('Invalid VNDB tag snapshot');
  const { workId, source } = input;
  const day = new Date(source.asOf + 'T00:00:00.000Z');
  if (
    workId !== expectedWorkId ||
    source.url !== 'https://vndb.org/' + workId + '/tags#tags' ||
    !Number.isFinite(day.valueOf()) ||
    day.toISOString().slice(0, 10) !== source.asOf
  ) {
    throw new TypeError('Invalid VNDB tag snapshot provenance');
  }
  const canonical = canonicalize(input);
  if (canonical === undefined) throw new TypeError('Invalid VNDB tag snapshot');
  const bytes = utf8ToBytes(canonical);
  if (bytes.length > VNDB_WORK_TAG_SNAPSHOT_MAX_BYTES) throw new TypeError('VNDB tag snapshot exceeds byte limit');
  const retained = JSON.parse(canonical) as VndbWorkTagSnapshotInput;
  const snapshots =
    retained.capture === 'display' ? displaySnapshots(retained.snapshots) : treeSnapshots(retained.nodes);
  return {
    workId,
    provenance: { ...source, kind: 'captured', digest: bytesToHex(sha256(bytes)) },
    snapshots,
  };
}
