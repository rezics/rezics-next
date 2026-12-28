import type { Client, Content, Edit, Entry, Member, Moment, State as Snapshot, View as Preview } from '@rezics/vault';
import { assertPasskey, passkeyHead } from '@rezics/vault/passkey';
import {
  at,
  heads,
  organization,
  organizationEdits,
  prepareRestore,
  previewSource,
  restoreWrites,
  credentialVersion,
  indexVersion,
  passwordPage,
  safeContent,
  splitLogin,
  summary,
} from '@rezics/vault/view';

type View = Preview & { history: Moment[] };
type State = Omit<Snapshot, 'vaults'> & { vaults: View[] };

export type Scenario =
  | 'codes'
  | 'folderCycle'
  | 'repeatedLabels'
  | 'manyLabels'
  | 'repeatedItems'
  | 'largeLibrary'
  | 'codeConflict'
  | 'manyCodes'
  | 'codeReader'
  | 'accessChange'
  | 'noCodes'
  | 'recovery'
  | 'assist'
  | 'assisted'
  | 'takeover'
  | 'emergency'
  | 'laterReader'
  | 'undoImport'
  | 'studio'
  | 'similar'
  | 'siteAccounts'
  | 'siteConflict'
  | 'identicalAccounts'
  | 'siteTrash'
  | 'rejectedLogin'
  | 'restoreFields'
  | 'localProfile'
  | 'pausedProfile'
  | 'missingPairing'
  | 'offlineProfile'
  | 'loginLibrary'
  | 'loginDestinations'
  | 'damagedSites'
  | 'changingShare'
  | 'offline'
  | 'downloading'
  | 'interrupted'
  | 'password'
  | 'revoked'
  | 'conflict'
  | 'reader'
  | 'locked'
  | 'approved'
  | 'managed'
  | 'welcome'
  | 'managedDevice'
  | 'pickerLocked'
  | 'staged'
  | 'empty'
  | 'new';
const id = (n: number) => n.toString(16).padStart(8, '0') + '-15ce-4000-8000-000000000000';
const desktop = id(1);
const phone = id(2);
const profile = id(3);
const reader = id(4);
export const sampleRecipient = reader;
const vault = id(5);
const server = 'https://vault.example.invalid';
export const sampleRecovery = 'RV1-PREVIEW-ONLY-fictional-profile-example-X7mQ';
const identity = (id: string) => ({ id, publicKey: 'preview-public-' + id, signingKey: 'preview-signing-' + id });
const owner: Member = { ...identity(profile), item: null, write: true, history: true };
const folder = id(10),
  tag = id(11),
  mail = id(12),
  mailPassword = id(25),
  otp = id(13),
  old = id(14);
const stamp = (hour: number) => new Date(Date.UTC(2026, 10, 12, hour)).toISOString();

function revision(n: number, item: string, value: Content, previous?: number): Entry {
  return { item, id: id(100 + n), value, parents: previous ? [id(100 + previous)] : [], deleted: false };
}

// Deterministic IDs keep chooser labels and selections stable across preview rerenders.
function exampleMethods(entry: Entry, methodOnly = false) {
  if (entry.value.kind !== 'login' || !entry.value.secret) return [entry];
  const base = Number.parseInt(entry.item.slice(0, 8), 16);
  const [root, ...methods] = splitLogin({ item: entry.item, parents: [], value: entry.value });
  return [
    ...(methodOnly ? [] : [{ ...entry, value: root!.value }]),
    ...methods.map((edit, i) => revision(100000 + base * 10 + i, id(200000 + base * 10 + i), edit.value)),
  ];
}

function studio(scenario: Scenario): View {
  const mailbox: Content = {
    kind: 'login',
    title: 'Studio mail',
    username: 'mina@example.invalid',
    url: 'https://mail.example.invalid',
    notes: 'Use the studio address for client deliveries.',
  };
  const password: Content = {
    kind: 'password',
    account: mail,
    username: mailbox.username,
    url: mailbox.url,
    title: mailbox.title,
    secret: 'fictional-mailbox',
  };
  const retired = { kind: 'note', title: 'Old printer setup', notes: 'Retired when the studio moved.' } as const;
  const edits = [
    revision(1, id(88), { kind: 'organization', title: 'Department', organization: { type: 'folder', vault } }),
    revision(2, id(89), { kind: 'organization', title: 'Production', organization: { type: 'tag', vault } }),
    revision(3, mailPassword, password),
    revision(4, otp, {
      kind: 'totp',
      title: 'Studio verification',
      secret: 'DEMO',
      account: mail,
      otp: { algorithm: 'SHA1', digits: 6, period: 30 },
    }),
    revision(5, old, retired),
    revision(6, id(15), {
      kind: 'login',
      title: 'Design archive',
      username: 'Mina Chen',
      url: 'https://archive.example.invalid',
      secret: 'synthetic-archive',
    }),
    revision(7, id(16), {
      kind: 'recovery',
      title: 'Mail recovery codes',
      secret: 'sample-one\nsample-two\nsample-three',
      spent: ['sample-one'],
      account: mail,
    }),
    revision(8, id(17), {
      kind: 'api',
      title: 'Staging deployment',
      fields: [{ name: 'Environment', value: 'Studio preview' }],
      secret: 'sample-build-token',
    }),
    revision(9, mailPassword, { ...password, secret: 'fictional-new-password' }, 3),
    { ...revision(10, old, retired, 5), deleted: true },
  ];
  if (scenario === 'manyLabels') {
    for (let i = 1; i <= 25; i++) {
      edits.push(revision(27000 + i, id(28000 + i), { kind: 'note', title: 'Brief ' + String(i).padStart(2, '0') }));
    }
    edits.push(revision(27026, id(28008).replace('-15ce-', '-15cf-'), { kind: 'note', title: 'Brief 08' }));
  }
  if (scenario === 'repeatedItems') {
    const login: Content = {
      kind: 'login',
      title: 'Client portal',
      username: 'studio@example.invalid',
      url: 'https://portal.example.invalid',
    };
    const imported = id(31).replace('-15ce-', '-15cf-');
    edits.push(
      revision(31, id(31), login),
      revision(32, imported, login),
      revision(33, id(33), login),
      revision(34, id(34), { ...login, url: 'https://archive.example.invalid' }),
      revision(35, id(35), {
        kind: 'organization',
        title: 'North Quay Studio',
        organization: { type: 'folder', vault },
      }),
      ...[id(31), imported, id(33)].map((target, i) =>
        revision(36 + i, id(36 + i), {
          kind: 'organization',
          title: 'Folder location',
          organization: { type: 'location', vault, target, folder: i === 2 ? id(88) : id(35) },
        }),
      ),
    );
  }
  if (scenario === 'similar' || scenario === 'changingShare') {
    edits.push(
      revision(12, id(18), {
        kind: 'login',
        title: mailbox.title,
        username: mailbox.username,
        url: 'https://archive.example.invalid',
      }),
      revision(13, id(19), {
        kind: 'login',
        title: mailbox.title,
        username: 'client-deliveries-and-production@studio.example.invalid',
        url: 'https://mail.example.invalid/sign-in',
        secret: 'fictional-deliveries',
      }),
      revision(14, id(20), { kind: 'login', title: mailbox.title, url: 'https://accounts.example.invalid' }),
    );
  }
  if (scenario === 'rejectedLogin') {
    // The same item previously belonged to another account. That boundary
    // must stop recovery even though the earliest username matches again.
    edits.splice(
      2,
      1,
      revision(21, mailPassword, password),
      revision(22, mailPassword, { ...password, username: 'old@example.invalid' }, 21),
      revision(3, mailPassword, password, 22),
    );
    edits.push(
      revision(23, mail, { ...mailbox, notes: 'Keep the new note.' }, 101),
      revision(24, id(19), { ...mailbox, username: 'other@example.invalid', secret: 'other-mail' }),
    );
  }
  if (scenario === 'rejectedLogin') {
    let previous = 23;
    for (let i = 0; i < 55; i++) {
      edits.push(revision(2000 + i, mail, { ...mailbox, notes: 'Delivery instructions ' + (i + 1) }, previous));
      previous = 2000 + i;
    }
  }
  if (scenario === 'changingShare') {
    edits.push(
      revision(15, id(21), { kind: 'api', title: 'Deployment token', secret: 'first-sample' }),
      revision(16, id(22), { kind: 'api', title: 'Deployment token', secret: 'second-sample' }),
    );
  }
  if (scenario === 'restoreFields') {
    edits.push(
      revision(27, mail, { ...mailbox, title: 'Studio receipts', notes: 'Updated billing instructions.' }, 101),
    );
  }
  if (scenario === 'conflict')
    edits.push(
      revision(11, mailPassword, { ...password, title: 'Studio mail on phone', secret: 'fictional-mobile-edit' }, 3),
    );
  const restricted = scenario === 'reader';
  // Commit 9 on the laptop and commit 11 on the phone both descend from commit 3.
  const phoneCommits = new Set([3, 4, 7, 11]);
  const history: Moment[] = edits.flatMap((entry, i) => {
    if (restricted && i !== 5) return [];
    const pending = scenario === 'offline' && i >= 8;
    if (scenario === 'rejectedLogin') entry.moment = { actor: profile, recorded: stamp(i + 8) };
    return [
      {
        id: id(200 + i),
        seq: pending ? null : i + 1,
        recorded: stamp(i + 8),
        created: stamp(i + 8),
        actor: profile,
        device: pending ? '' : phoneCommits.has(i + 1) ? phone : desktop,
        entries: [
          ...(entry.id === id(scenario === 'rejectedLogin' ? 121 : 103) ? [revision(101, mail, mailbox)] : []),
          ...exampleMethods(entry, restricted),
        ],
      },
    ];
  });
  return {
    name: restricted ? 'Shared vault' : 'Studio',
    personal: restricted
      ? []
      : [
          revision(91, folder, {
            kind: 'organization',
            title: 'North Quay Studio',
            organization: { type: 'folder', vault },
          }),
          revision(92, tag, { kind: 'organization', title: 'Work', organization: { type: 'tag', vault } }),
          revision(93, id(93), {
            kind: 'organization',
            title: 'Folder location',
            organization: { type: 'location', vault, target: mail, folder },
          }),
          revision(94, id(94), {
            kind: 'organization',
            title: 'Folder location',
            organization: { type: 'location', vault, target: id(15), folder },
          }),
          revision(95, id(95), {
            kind: 'organization',
            title: 'Tag membership',
            organization: { type: 'membership', vault, target: mail, tag, active: true },
          }),
          revision(96, id(96), {
            kind: 'organization',
            title: 'Tag membership',
            organization: { type: 'membership', vault, target: id(17), tag, active: true },
          }),
          revision(97, id(97), {
            kind: 'organization',
            title: 'Favorite',
            organization: { type: 'favorite', vault, target: mail, active: true },
          }),
          revision(98, id(98), {
            kind: 'organization',
            title: 'Work logins without passkeys',
            organization: { type: 'filter', vault, filter: { category: 'logins', withoutPasskey: true, tag } },
          }),
        ],
    directory: {
      id: vault,
      owner: profile,
      epoch: 2,
      head: scenario === 'offline' ? 8 : edits.length,
      destroyKey: 'preview-only',
      members: [owner, { ...identity(reader), item: id(200150), write: false, history: false }],
    },
    history,
    heads: heads(history.flatMap((m) => m.entries)),
  };
}

// Nested folders, repeated services in different vaults and embedded codes all
// share the same manager and editor as ordinary logins.
export const studioFolder = id(510);
const web = id(511);
const operations = id(512);
const privateFolder = id(610);
const seed = 'ONXW2ZLTMVRXEZLU';
const standard = { algorithm: 'SHA1', digits: 6, period: 30 } as const;
const longer = { algorithm: 'SHA256', digits: 8, period: 60 } as const;

type Example = (Content | { kind: 'folder'; title: string }) & { folder?: string };
function codeVault(n: number, name: string, drafts: Example[], readOnly: boolean, conflict: boolean): View {
  const key = id(500 + n);
  const directory = {
    id: key,
    owner: readOnly ? reader : profile,
    epoch: 1,
    head: drafts.length,
    destroyKey: 'preview-only',
    members: readOnly
      ? [
          { ...owner, ...identity(reader) },
          { ...identity(profile), item: null, write: false, history: false },
        ]
      : [owner],
  };
  const entries: Entry[] = [],
    privateRows: Entry[] = [];
  for (const [i, { folder, ...value }] of drafts.entries()) {
    const item = id(510 + (n - 1) * 100 + i);
    if (value.kind === 'folder')
      privateRows.push(
        revision(1000 * n + i, item, {
          kind: 'organization',
          title: value.title,
          organization: { vault: key, type: 'folder' },
        }),
      );
    else entries.push(revision(1000 * n + i, item, value));
    if (folder)
      privateRows.push(
        revision(10000 * n + i, id(11000 * n + i), {
          kind: 'organization',
          title: 'Folder location',
          organization: { vault: key, type: 'location', target: item, folder },
        }),
      );
  }
  if (conflict) {
    const first = entries.find((entry) => entry.value.kind === 'login' && entry.value.otp)!;
    entries.push(
      revision(1000 * n + entries.length, first.item, { ...first.value, username: 'editor@example.invalid' }),
    );
  }
  const history = entries.map((entry, i) => ({
    id: id(8000 + n * 100 + i),
    seq: i + 1,
    recorded: stamp(i),
    created: stamp(i),
    actor: directory.owner,
    device: i % 3 ? desktop : phone,
    entries: exampleMethods(entry),
  }));
  const seen = new Set<string>();
  for (const m of history)
    for (const row of m.entries) {
      if (seen.has(row.id)) row.id = crypto.randomUUID();
      seen.add(row.id);
    }
  return {
    name,
    directory: { ...directory, head: history.length },
    heads: history.flatMap((m) => m.entries),
    history,
    personal: privateRows,
  };
}

function siteAccounts() {
  const login: Content = {
    kind: 'login',
    title: 'Studio mail',
    username: 'mina@example.invalid',
    url: 'https://mail.example.invalid',
    secret: 'fictional-mail',
  };
  return [
    codeVault(
      1,
      'Studio',
      [
        { kind: 'folder', title: 'Clients' },
        { kind: 'folder', title: 'North Quay', folder: studioFolder },
        { kind: 'folder', title: 'Archive', folder: studioFolder },
        { ...login, folder: web },
        { ...login, folder: operations },
        { ...login, folder: operations },
        ...Array.from({ length: 22 }, (_, index) => ({
          ...login,
          title: 'Dispatch',
          username: 'deliveries-' + (index + 1) + '@studio.example.invalid',
        })),
        { ...login, url: 'https://mail.example.invalid:8443', title: 'Separate origin' },
      ],
      false,
      false,
    ),
    codeVault(
      2,
      'Studio',
      [
        { kind: 'folder', title: 'Clients' },
        { kind: 'folder', title: 'North Quay', folder: privateFolder },
        { ...login, folder: id(611) },
        { ...login, username: 'international-production-deliveries@studio.example.invalid', folder: id(611) },
      ],
      true,
      false,
    ),
  ];
}

function codeVaults(scenario: Scenario) {
  const work = codeVault(
    1,
    'North Quay Studio',
    [
      { kind: 'folder', title: 'Studio tools' },
      { kind: 'folder', title: 'Design', folder: studioFolder },
      { kind: 'folder', title: 'Infrastructure', folder: studioFolder },
      {
        kind: 'login',
        title: 'Figma',
        username: 'mina@studio.example.invalid',
        url: 'https://design.example.invalid',
        folder: web,
        secret: 'fictional-figma',
        otp: standard,
        otpSecret: seed,
      },
      {
        kind: 'login',
        title: 'GitHub',
        username: 'studio-releases',
        folder: operations,
        secret: 'fictional-git',
        localOtp: { id: id(1104), seed },
        otp: longer,
      },
      {
        kind: 'totp',
        title: 'Cloudflare',
        username: 'mina@studio.example.invalid',
        folder: operations,
        otp: standard,
        secret: seed,
      },
      {
        kind: 'totp',
        title: 'Linear',
        username: 'design@studio.example.invalid',
        folder: web,
        otp: standard,
        secret: seed,
      },
      { kind: 'totp', title: 'Slack', username: 'North Quay', folder: studioFolder, otp: standard, secret: seed },
      { kind: 'folder', title: 'Client accounts' },
      { kind: 'folder', title: 'Archive' },
      { kind: 'note', title: 'Brand guidelines', folder: web, notes: 'Keep the print and web palettes together.' },
      { kind: 'login', title: 'Studio printer', username: 'print', folder: studioFolder, secret: 'fictional-printer' },
    ],
    false,
    scenario === 'codeConflict',
  );
  work.directory.members.push(
    { ...identity(reader), item: null, write: true, history: true },
    { ...identity(reader), item: id(513), write: false, history: false },
  );
  const personal: Example[] = [
    { kind: 'folder', title: 'Personal' },
    {
      kind: 'totp',
      title: 'Fastmail',
      username: 'mina@example.invalid',
      folder: privateFolder,
      secret: seed,
      otp: standard,
    },
    {
      kind: 'login',
      title: 'GitHub',
      username: 'mina-sketches',
      secret: 'fictional-code',
      otpSecret: seed,
      otp: standard,
    },
    { kind: 'totp', title: 'Proton', username: 'mina@example.invalid', secret: seed, otp: { ...standard, period: 45 } },
  ];
  if (scenario === 'manyCodes') {
    for (let n = 1; n <= 17; n++)
      personal.push({
        kind: 'totp',
        title: 'Lab ' + String(n).padStart(2, '0'),
        username: 'preview-' + n + '@example.invalid',
        secret: seed,
        otp: standard,
      });
  }
  const club = codeVault(
    3,
    'Book club',
    [
      {
        kind: 'totp',
        title: 'Mastodon',
        username: '@northquay@books.example.invalid',
        otp: standard,
        localOtp: { id: id(3100) },
      },
    ],
    true,
    false,
  );
  if (scenario === 'accessChange')
    return [codeVault(1, 'Studio', [], false, false), codeVault(2, 'Home', [], false, false)];
  if (scenario === 'codeReader') return [club];
  if (scenario === 'noCodes')
    return [codeVault(1, 'Home', [{ kind: 'login', title: 'Router', secret: 'fictional' }], false, false)];
  return [work, codeVault(2, 'Home', personal, false, false), club];
}

function indexed(view: View): View {
  const versions = new Map<string, Entry>();
  const history = view.history.map((m) => ({
    ...m,
    entries: m.entries.map((row) => {
      const previous = row.parents.length === 1 ? versions.get(row.parents[0]!) : undefined;
      const entry = indexVersion(
        {
          ...row,
          moment: { id: m.id, actor: m.actor, recorded: m.recorded },
          credentialVersion: credentialVersion(row.id, row.value, row.restoredFrom ? undefined : previous),
        },
        previous,
      );
      versions.set(row.id, entry);
      return entry;
    }),
  }));
  return {
    ...view,
    history,
    published: true,
    queued: history.filter((m) => m.seq === null).length,
    heads: view.heads.map((row) => versions.get(row.id) ?? row),
  };
}

// Keep full synthetic revisions private to the fixture, just like a real session.
function snapshot(state: State): Snapshot {
  return {
    ...state,
    profileName: state.locked ? undefined : state.profileName,
    pairedAccount: state.locked ? undefined : state.pairedAccount,
    vaults: state.locked
      ? []
      : state.vaults.map(indexed).map(({ history, heads, ...view }) => ({
          ...view,
          total: history.length,
          latest: history.at(-1)?.id,
          heads: heads.map(summary),
        })),
  };
}

function initial(scenario: Scenario): State {
  if (scenario === 'laterReader' || scenario === 'undoImport') {
    const state = initial('studio');
    const current = state.vaults[0]!;
    if (scenario === 'laterReader') {
      current.directory.members.push({ ...identity(id(18)), item: mailPassword, write: false, history: false });
      current.directory.standby = [
        { ...identity(id(19)), item: null, emergency: id(20), write: false, history: false },
      ];
    } else {
      const rows = Array.from({ length: 300 }, (_, i) =>
        revision(3000 + i, id(4000 + i), {
          kind: 'note',
          title: 'Supplier record ' + (i + 1),
          notes: 'Imported from a team export.',
        }),
      );
      const later = rows
        .slice(0, 2)
        .map((row, i) =>
          revision(5000 + i, row.item, { ...row.value, title: row.value.title + ' · corrected' }, 3000 + i),
        );
      for (const entries of [rows, later]) {
        const seq = ++current.directory.head;
        current.history.push({
          id: id(6000 + seq),
          created: stamp(seq + 8),
          recorded: stamp(seq + 9),
          seq,
          actor: profile,
          device: desktop,
          entries,
        });
      }
      current.heads = heads([...current.heads, ...rows, ...later]);
    }
    return state;
  }
  if (scenario === 'missingPairing') {
    return { ...initial('pausedProfile'), pairedAccount: undefined };
  }
  if (scenario === 'offlineProfile') {
    return { ...initial('pausedProfile'), status: 'offline' };
  }
  if (scenario === 'localProfile' || scenario === 'pausedProfile') {
    const paused = scenario === 'pausedProfile';
    const local = initial('empty');
    const personal = codeVaults('codes')[1]!;
    return {
      ...local,
      vaults: [personal],
      profileName: paused ? 'Personal' : undefined,
      signedIn: paused,
      server: paused ? 'https://vault-api.rezics.com' : undefined,
      pairedAccount: paused ? 'sample-personal@example.invalid' : undefined,
      lastSync: paused ? stamp(15) : undefined,
      status: paused ? 'account-paused' : 'local',
    };
  }
  if (scenario === 'loginLibrary') {
    const [studio, personal] = codeVaults('codes');
    const club = codeVault(
      3,
      'Book club',
      [
        {
          kind: 'login',
          title: 'GitHub',
          username: 'book-club',
          secret: 'fictional-club',
          url: 'https://code.example.invalid/sign-in?example=not-indexed',
        },
        { kind: 'website', title: 'Reading list', username: 'curator', url: 'https://books.example.invalid' },
        { kind: 'password', title: 'Meeting room', secret: 'fictional-room' },
      ],
      true,
      false,
    );
    return { ...initial('studio'), vaults: [club, personal!, studio!] };
  }
  if (scenario === 'loginDestinations') {
    const [shared, personal, readOnly] = codeVaults('codes');
    shared!.name = personal!.name = 'North Quay';
    return { ...initial('studio'), vaults: [readOnly!, shared!, personal!] };
  }
  if (scenario === 'siteConflict') {
    const state = initial('conflict');
    const alternate = state.vaults[0]!.heads.find((entry) => entry.id === id(111))!;
    alternate.value = { ...alternate.value, username: 'port-member', url: 'https://mail.example.invalid:8443' };
    const other = codeVault(
      2,
      'Home',
      [
        {
          kind: 'login',
          title: 'Personal mail',
          username: 'mina@example.invalid',
          url: 'https://mail.example.invalid',
          secret: 'fictional-sample',
        },
      ],
      true,
      false,
    );
    return { ...state, vaults: [other, ...state.vaults] };
  }
  if (scenario === 'identicalAccounts') {
    const login: Content = {
      kind: 'login',
      title: 'Studio mail',
      username: 'mina@example.invalid',
      url: 'https://mail.example.invalid',
      secret: 'fictional-example',
    };
    return { ...initial('studio'), vaults: [1, 2].map((n) => codeVault(n, 'Studio', [{ ...login }], false, false)) };
  }
  if (scenario === 'siteTrash') {
    const vaults = siteAccounts();
    for (const view of vaults) {
      for (const [i, entry] of view.heads.entries()) {
        if (
          entry.value.kind !== 'password' ||
          (view === vaults[0] && organization(view).places.get(entry.value.account!)?.folder === web)
        )
          continue;
        const moment = { actor: view.directory.owner, recorded: stamp(32 + i) };
        entry.deleted = true;
        entry.moment = moment;
      }
    }
    return { ...initial('studio'), vaults };
  }
  if (scenario === 'siteAccounts') return { ...initial('studio'), vaults: siteAccounts() };
  if (scenario === 'damagedSites') return { ...initial('similar'), siteExceptions: null };
  if (scenario === 'largeLibrary') {
    const library = codeVault(
      1,
      'North Quay Studio',
      [
        {
          kind: 'login',
          title: 'Accounts payable',
          username: 'production-and-operations@international.studio.example.invalid',
        },
        {
          kind: 'password',
          title: 'Accounts payable',
          account: id(510),
          username: 'production-and-operations@international.studio.example.invalid',
          secret: 'sample-password',
        },
        { kind: 'login', title: 'Accounts payable', username: 'mina@studio.example.invalid' },
        ...Array.from({ length: 53 }, (_, i) => ({
          kind: 'note' as const,
          title: 'Quarterly filing ' + String(i + 1).padStart(2, '0'),
        })),
      ],
      true,
      false,
    );
    return { ...initial('studio'), vaults: [library] };
  }
  if (scenario === 'repeatedLabels' || scenario === 'manyLabels') {
    const state = initial('studio');
    if (scenario === 'manyLabels') state.vaults = [studio(scenario)];
    const personal = state.vaults[0]!.personal!;
    const projects = scenario === 'manyLabels' ? 25 : 0;
    for (let i = 1; i <= projects; i++) {
      const number = String(i).padStart(2, '0');
      personal.push(
        revision(23000 + i, id(24000 + i), {
          kind: 'organization',
          title: 'Project ' + number,
          organization: { type: 'folder', vault },
        }),
        revision(25000 + i, id(26000 + i), {
          kind: 'organization',
          title: 'Proof ' + number,
          organization: { type: 'tag', vault },
        }),
      );
    }
    for (const [index, row] of personal.slice(0, 2).entries()) {
      personal.push(revision(22000 + index, row.item.replace('-15ce-', '-15cf-'), row.value));
    }
    return state;
  }
  if (scenario === 'folderCycle') {
    const state = initial('codes');
    const work = state.vaults[0]!;
    work.personal!.push(
      revision(22222, id(22222), {
        kind: 'organization',
        title: 'Folder location',
        organization: {
          vault: work.directory.id,
          type: 'location',
          target: studioFolder,
          folder: web,
        },
      }),
    );
    return state;
  }
  if (scenario === 'welcome') return { ...initial('new'), managed: true, selection: 'managed' };
  if (scenario === 'pickerLocked') return { ...initial('managedDevice'), locked: true, archivePassword: true };
  if (scenario === 'managedDevice')
    return { ...initial('managed'), deviceLock: true, sessionLock: true, supportsDeviceLock: true };
  if (scenario === 'managed') {
    const item = codeVaults('codes')[1]!;
    const id = profile.replace('-4000-', '-8000-');
    item.name = 'Personal';
    item.directory.owner = id;
    item.directory.members = [{ ...owner, id }];
    return {
      ...initial('studio'),
      profileId: id,
      managed: true,
      selection: 'managed',
      personal: item.directory.id,
      pairedAccount: 'mina@example.invalid',
      passwordProtected: false,
      vaults: [item],
    };
  }
  if (scenario === 'staged')
    return {
      ...initial('new'),
      selection: 'independent',
      setupAccount: 'mina@example.invalid',
      supportsDeviceLock: true,
    };
  if (scenario === 'approved')
    return {
      ...initial('locked'),
      lastSync: undefined,
      refreshServer: undefined,
      vaults: [],
      devices: [],
      status: 'local',
    };
  const expires = new Date(Date.now() + 600000).toISOString();
  if (scenario === 'assist' || scenario === 'assisted')
    return {
      ...initial('new'),
      assistance: { purpose: 'reset', server, device: desktop, expires, code: '145EC2AA814C' },
    };
  if (scenario === 'takeover')
    return {
      ...initial('studio'),
      emergency: [
        {
          id: id(40),
          owner: reader,
          contact: profile,
          peer: identity(reader),
          role: 'takeover',
          vault: null,
          status: 'granted',
          version: 5,
          delay: 30,
          requested: stamp(-800),
          deadline: stamp(-80),
          ready: false,
        },
      ],
    };
  const local = scenario === 'new' || scenario === 'empty';
  const loading = scenario === 'downloading' || scenario === 'interrupted';
  const member = scenario === 'reader' ? reader : profile;
  return {
    ready: true,
    deviceLock: false,
    supportsDeviceLock: false,
    passwordProtected: scenario !== 'new',
    locked: scenario === 'locked' || scenario === 'new',
    device: desktop,
    unsent: 0,
    profileId: scenario === 'new' ? undefined : member,
    publicKey: identity(member).publicKey,
    signingKey: identity(member).signingKey,
    vaults:
      local || loading
        ? []
        : ['locked', 'codes', 'codeConflict', 'manyCodes', 'codeReader', 'noCodes', 'accessChange'].includes(scenario)
          ? codeVaults(scenario)
          : [studio(scenario)],
    signedIn: !local && scenario !== 'revoked',
    server: local ? undefined : server,
    refreshServer: scenario === 'locked' ? server : undefined,
    lastSync: loading || local ? undefined : stamp(scenario === 'offline' ? 15 : 19),
    pending: scenario === 'offline' ? 2 : 0,
    recovery:
      scenario === 'recovery'
        ? {
            canEnroll: true,
            trusted: [{ id: id(37), device: desktop, verifier: 'preview', proof: 'preview' }],
            requests: [
              { id: id(38), device: phone, expires, binding: 'fixture', purpose: 'reset', publicKey: 'preview' },
            ],
          }
        : { canEnroll: true, trusted: [], requests: [] },
    enrolled: scenario === 'recovery' ? id(37) : undefined,
    emergency:
      scenario === 'emergency'
        ? [
            {
              id: id(31),
              owner: profile,
              contact: reader,
              peer: identity(reader),
              role: 'takeover',
              vault: null,
              status: 'requested',
              version: 4,
              delay: 7,
              requested: stamp(17),
              deadline: stamp(17 + 7 * 24),
              ready: false,
            },
            {
              id: id(32),
              owner: id(33),
              contact: profile,
              peer: identity(id(33)),
              role: 'read',
              vault: id(34),
              status: 'invited',
              version: 1,
              delay: 14,
              requested: null,
              deadline: null,
              ready: false,
            },
          ]
        : [],
    passwordChange: scenario === 'password' ? { review: 'preview' } : undefined,
    transfer: scenario === 'downloading' ? { phase: 'download', completed: 64, total: 103 } : undefined,
    status: local
      ? 'local'
      : scenario === 'downloading'
        ? 'syncing'
        : scenario === 'revoked'
          ? 'sign-in'
          : scenario === 'offline' || scenario === 'interrupted'
            ? 'offline'
            : 'synced',
    error: scenario === 'revoked' ? 'This device was revoked. Approve a new pairing to reconnect.' : undefined,
    devices: local
      ? []
      : [
          { id: desktop, name: 'Studio laptop', lastSeen: stamp(19), revoked: scenario === 'revoked' },
          { id: phone, name: 'Mina’s phone', lastSeen: stamp(scenario === 'conflict' ? 18 : 17), revoked: false },
          { id: id(9), name: 'Previous laptop', lastSeen: stamp(-72), revoked: true },
        ],
  };
}

// One projected client per mounted story. No worker, persistence, credential handling or remote calls.
// Only the generated files from the attachment story may enter preview history.
const exampleFileKey = btoa('0'.repeat(32));
const examples = new WeakSet<File>();
export function exampleAttachment(name: string) {
  const file = new File(['Sample ' + name], name, { type: 'text/plain' });
  examples.add(file);
  return file;
}

export function previewClient(scenario: Scenario): Client {
  let state = initial(scenario);
  let published = snapshot(state);
  const listeners = new Set<() => void>();
  function publish(changes: Partial<State>) {
    state = { ...state, ...changes };
    published = snapshot(state);
    for (const listener of listeners) listener();
  }
  const view = (key: string) => state.vaults.find((v) => v.directory.id === key)!;
  const replace = (next: View) =>
    publish({ vaults: state.vaults.map((v) => (v.directory.id === next.directory.id ? next : v)) });
  function append(key: string, edits: (Edit & { restoredFrom?: string })[]) {
    const current = view(key);
    const pending = state.status === 'offline';
    const recorded = new Date().toISOString();
    const prior = current.history.flatMap((m) => m.entries);
    const entries = edits.map((e) => ({
      ...e,
      id: crypto.randomUUID(),
      deleted: !!e.deleted,
      value: e.value.localOtp
        ? e.value
        : safeContent(
            e.value,
            prior.filter((v) => v.item === e.item),
          ),
    }));
    const head = current.directory.head + Number(!pending);
    const history = [
      ...current.history,
      {
        id: crypto.randomUUID(),
        created: recorded,
        recorded,
        seq: pending ? null : head,
        device: pending ? '' : desktop,
        actor: state.profileId!,
        entries,
      },
    ];
    replace({
      ...current,
      history,
      heads: heads([...current.heads, ...entries]),
      directory: { ...current.directory, head },
    });
    if (pending) publish({ pending: state.pending + 1 });
  }
  function members(key: string, change: (list: Member[]) => Member[]) {
    const v = view(key);
    replace({
      ...v,
      directory: { ...v.directory, epoch: v.directory.epoch + 1, members: change(v.directory.members) },
    });
  }
  async function unavailable(): Promise<never> {
    throw Error('This action needs a real Vault installation. Use only sample data in Storybook.');
  }
  return {
    snapshot: () => published,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async switchProfile(target) {
      const next = initial(target === 'managed' ? 'managed' : target === 'independent' ? 'staged' : 'new');
      publish({
        ...next,
        selection: target,
        managed: target === 'managed',
        setupAccount: next.setupAccount,
        profileId: next.profileId,
      });
    },
    personalDestruction: unavailable,
    async setArchivePassword() {
      publish({ archivePassword: true });
    },
    async create(password) {
      publish({
        ...initial('empty'),
        supportsDeviceLock: state.supportsDeviceLock,
        deviceLock: password === null,
        passwordProtected: password !== null,
      });
      return sampleRecovery;
    },
    async createVault(name) {
      const key = crypto.randomUUID();
      publish({
        vaults: [
          ...state.vaults,
          {
            name,
            history: [],
            heads: [],
            directory: { id: key, owner: profile, epoch: 1, head: 0, destroyKey: 'preview-only', members: [owner] },
          },
        ],
      });
      return { id: key, code: 'DV1-PREVIEW-ONLY-fictional-vault-example-c3Vx' };
    },
    async lock() {
      publish({ locked: true });
    },
    async unlockDevice() {
      if (!state.deviceLock) return unavailable();
      publish({ locked: false });
    },
    async useDeviceLock() {
      if (!state.managed || !state.supportsDeviceLock) return unavailable();
      publish({ deviceLock: true, sessionLock: false });
    },
    async unlock() {
      publish({ locked: false });
    },
    async forget() {
      publish(initial('new'));
    },
    async nameProfile(id, expected, name) {
      if (state.locked || id !== state.profileId || expected !== state.profileName) return unavailable();
      publish({ profileName: name.trim() || undefined });
    },
    async siteAllowed(site) {
      return !state.locked && state.siteExceptions !== null && !state.siteExceptions?.includes(site);
    },
    async resetUnreadableSites() {
      publish({ siteExceptions: undefined });
    },
    async setSiteException(site, blocked) {
      const sites = new Set(state.siteExceptions ?? []);
      if (blocked) sites.add(site);
      else sites.delete(site);
      const siteBlock = blocked ? { id: crypto.randomUUID(), previous: state.siteBlock?.id } : state.siteBlock;
      publish({ siteExceptions: [...sites].sort(), siteBlock });
    },
    async organize(current, scope, changes) {
      const key = current.directory.id;
      const source = view(key);
      const edits = organizationEdits(source, scope, changes);
      if (scope === 'shared') append(key, edits);
      else
        replace({
          ...source,
          personal: heads([
            ...(source.personal ?? []),
            ...edits.map((e) => ({ ...e, id: crypto.randomUUID(), deleted: false })),
          ]),
        });
    },
    async save(key, edits) {
      if (edits.some((edit) => edit.attachment && !examples.has(edit.attachment))) return unavailable();
      append(
        key,
        edits.flatMap(splitLogin).map(({ attachment, ...edit }) => {
          if (!attachment) return edit;
          const { name, type, size } = attachment;
          const file = {
            name,
            type,
            size,
            vault: key,
            item: edit.item,
            id: crypto.randomUUID(),
            revision: crypto.randomUUID(),
            version: crypto.randomUUID(),
            key: exampleFileKey,
          };
          return { ...edit, value: { ...edit.value, file } };
        }),
      );
      for (const { item, initialFolder } of edits)
        if (initialFolder)
          await this.organize(view(key), initialFolder.scope, [
            { type: 'location', target: item, folder: initialFolder.id },
          ]);
    },
    async signPasskey(key, revision, request) {
      const projected = published.vaults.find((v) => v.directory.id === key);
      if (!projected || !passkeyHead(projected, state.profileId!, revision, request)) return unavailable();
      const credential = view(key).heads.find((row) => row.id === revision)?.value.passkey;
      if (!credential) return unavailable();
      return assertPasskey(request, credential, false);
    },
    async entries(key, ids) {
      const history = view(key).history;
      const revisions = history.flatMap((m) => m.entries);
      return history.flatMap(({ id, actor, recorded, entries }) =>
        entries
          .filter((e) => ids.includes(e.id))
          .map((e) =>
            e.value.passkey
              ? summary(e)
              : {
                  ...e,
                  moment: { id, actor, recorded },
                  value:
                    e.value.kind === 'recovery'
                      ? safeContent(
                          e.value,
                          revisions.filter((r) => r.item === e.item),
                        )
                      : e.value,
                },
          ),
      );
    },
    async choices(key) {
      const history = view(key).history;
      return {
        actors: [...new Set(history.map((m) => m.actor))],
        devices: [...new Set(history.map((m) => m.device).filter(Boolean))],
      };
    },
    async history(key, query) {
      const source = view(key).history;
      const matches = source
        .filter(
          (m, index) =>
            (!query.before || index + 1 < query.before) &&
            (query.stream !== 'accepted' || m.seq !== null) &&
            (query.stream !== 'pending' || m.seq === null) &&
            (query.cutoff === undefined || m.seq !== null) &&
            (!query.device || query.device === m.device) &&
            (!query.actor || query.actor === m.actor) &&
            (query.cutoff === undefined || Date.parse(m.recorded) <= query.cutoff) &&
            (!query.item || m.entries.some((entry) => entry.item === query.item)),
        )
        .reverse();
      const project = (m: Moment) => ({ ...m, entries: m.entries.map(summary) });
      const selected = source.find((m) => m.id === query.selected);
      return {
        moments: matches.slice(0, 50).map(project),
        next: matches.length > 50 ? source.indexOf(matches[50]!) + 2 : undefined,
        selected: selected && project(selected),
      };
    },
    at: async (key, moment) => at(view(key), moment).map(summary),
    async passwords(key, current, cursor) {
      const v = indexed(view(key));
      return passwordPage(v, current, previewSource(v).describe, cursor);
    },
    async previewRestore(key, request) {
      const v = indexed(view(key));
      return (await prepareRestore(previewSource(v), v, state.profileId!, request)).preview;
    },
    async restore(key, preview, publishToReaders) {
      const v = indexed(view(key));
      const { plan } = await restoreWrites(previewSource(v), v, state.profileId!, preview, publishToReaders);
      append(key, plan);
    },
    async sync() {
      const vaults = state.vaults.length ? state.vaults : [studio('studio')];
      publish({
        status: 'synced',
        lastSync: new Date().toISOString(),
        pending: 0,
        transfer: undefined,
        error: undefined,
        vaults: vaults.map((v) => {
          let head = v.directory.head;
          const history = v.history.map((m) => (m.seq === null ? { ...m, seq: ++head, device: desktop } : m));
          return { ...v, history, directory: { ...v.directory, head } };
        }),
      });
    },
    async nameDevice(key, name) {
      publish({ devices: state.devices.map((d) => (d.id === key ? { ...d, name } : d)) });
    },
    async revokeDevice(key) {
      publish({ devices: state.devices.map((d) => (d.id === key ? { ...d, revoked: true } : d)) });
    },
    async disconnect() {
      publish({
        locked: true,
        sessionLock: false,
        deviceLock: state.deviceLock && !state.sessionLock,
        lastSync: undefined,
        devices: [],
        server: undefined,
        pairedAccount: undefined,
        signedIn: false,
        status: 'local',
        passwordChange: undefined,
      });
    },
    async resolvePassword() {
      publish({ passwordChange: undefined });
    },
    async otp(value) {
      if (value.localOtp && !value.localOtp.seed) return unavailable();
      // The first setup validation runs before save. Model a new grant arriving then.
      if (scenario === 'accessChange' && state.vaults[0]?.directory.members.length === 1) {
        members(state.vaults[0].directory.id, (list) => [
          ...list,
          { ...identity(reader), item: null, write: false, history: false },
        ]);
      }
      // Fictional rotating digits. Never derive a code from a pasted setup key.
      const digits = value.otp?.digits ?? 6;
      const step = Math.floor(Date.now() / 1000 / (value.otp?.period ?? 30));
      const name = value.title + (value.username ?? '');
      const offset = Array.from(name).reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
      return String((step * 27941 + offset * 7019) % 10 ** digits).padStart(digits, '0');
    },
    async audit(key, after) {
      const events = view(key)
        .history.filter((m) => m.seq !== null && m.seq > after)
        .reverse()
        .map((m) => ({
          seq: m.seq!,
          recorded: m.recorded,
          actor: m.actor,
          device: m.device,
          action: 'commit',
          target: m.id,
          item: null,
        }));
      return { events, next: view(key).directory.head };
    },
    async person(key) {
      if (scenario === 'changingShare') {
        const archive = view(vault).heads.find((row) => row.item === id(18));
        if (archive && archive.value.title === 'Studio mail')
          append(vault, [
            { item: archive.item, parents: [archive.id], value: { ...archive.value, title: 'Archive login' } },
          ]);
      }
      return identity(key.toLowerCase());
    },
    async enroll() {
      publish({
        enrolled: id(37),
        recovery: {
          canEnroll: true,
          requests: [],
          trusted: [{ id: id(37), device: desktop, verifier: 'preview', proof: 'preview' }],
        },
      });
    },
    async disableTrust() {
      publish({ enrolled: undefined, recovery: { canEnroll: true, trusted: [], requests: [] } });
    },
    async approveRequest() {
      publish({ recovery: { canEnroll: true, trusted: state.recovery!.trusted, requests: [] } });
    },
    async denyRequest() {
      publish({ recovery: { canEnroll: true, trusted: state.recovery!.trusted, requests: [] } });
    },
    async checkAssistance() {
      return scenario === 'assisted';
    },
    async finishAssistance() {
      publish({ ...initial('studio'), assistance: undefined });
    },
    cancelAssistance() {
      publish({ assistance: undefined });
    },
    async takeOver() {
      return 'reset';
    },
    inviteEmergency: unavailable,
    emergencyAudit: unavailable,
    emergency: unavailable,
    async grant(key, member) {
      members(key, (list) => [
        ...list.filter((m) => m.emergency || m.item !== member.item || m.id !== member.id),
        member,
      ]);
    },
    async revoke(key, recipient, item) {
      members(key, (list) => list.filter((m) => m.emergency || m.id !== recipient || m.item !== item));
    },
    startLogin: unavailable,
    finishLogin: unavailable,
    cancelLogin() {},
    finishSetup: unavailable,
    cancelSetup() {
      publish({ setupAccount: undefined });
    },
    async recover(code, password) {
      if (code !== sampleRecovery) throw Error('Check the fictional recovery code in the Vault preview guide.');
      if (state.signedIn && !state.lastSync) publish(initial('codes'));
      else publish({ locked: false, passwordProtected: password !== null, deviceLock: password === null });
    },
    unlockSynced: unavailable,
    setPassword: unavailable,
    recoverUnsent: unavailable,
    organizationDestruction: unavailable,
    destroy: unavailable,
    backup() {
      throw Error('Export needs a real Vault installation. Use only sample data in Storybook.');
    },
    async *attachment(file) {
      if (file.key !== exampleFileKey) return unavailable();
      yield new TextEncoder().encode('Sample ' + file.name);
    },
    async backupIssue(file) {
      if (file.size === 0 && file.name === 'storybook-sample.json') return;
      if (file.size === 0 && file.name === 'storybook-partial.json') return 'incomplete';
      return 'format';
    },
    async checkBackup(file) {
      if (!(file instanceof File) || file.size !== 0 || file.name !== 'storybook-sample.json')
        throw Error('Only the built-in sample can be checked in Storybook.');
      return { vaults: 2, passwordProtected: false, isolatedEdits: true };
    },
    importBackup: unavailable,
  };
}
