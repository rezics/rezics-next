import { chooseLabel, languageRanges } from '@rezics/definitions';
import { bundledRelease } from '@rezics/definitions/bundled';
import { agentAccount, avatarSummary } from '../agent-fixtures';
import { pageRead, type Fixtures } from '../fake';
import type { FakeRoute } from '../fake-modules';
import fixtures from '../fixtures.json' with { type: 'json' };
import { authorAvatar, reviewerAvatar } from '../fixtures/profile-artwork';
import haruka from '../recorded/agent-page.json';
import recorded from '../recorded/accounts.json';
import { animeStoryEntry } from './anime-showcase';
import { bookFollowRoutes } from './book-follows';
import { bookStoryEntry } from './book-showcase';
import { gameStoryEntry } from './game-showcase';
import { readingMatchRoutes } from './reading-matches';

const portraits = [
  avatarSummary(1),
  reviewerAvatar,
  authorAvatar,
  { ...reviewerAvatar, media: '0193d000-0000-7000-8000-000000000072' },
  ...[
    '0193c100-0001-7000-8000-000000000008',
    '0193c100-0005-7000-8000-000000000003',
    '0193c100-0005-7000-8000-000000000006',
    '0193c100-0001-7000-8000-000000000001',
  ].map((media) => ({
    ...authorAvatar,
    media,
    variants: [{ format: 'webp', width: 320 }],
  })),
];
const names = [
  'Haruka Aizawa',
  'Rowan Vale',
  'Selina Lim',
  'Daniel Soto',
  'Ren Torres',
  'Juno Serra',
  'Ezra Kim',
  'Lin Zhou',
  'Gabriela de la Fuente del Río',
  'Lian Park',
  'Harper Scott',
  'Mika Ono',
  'Mai Nakamura',
  'Ana López',
  'Jae Lee',
  'Danni Yang',
  'Aya Reed',
  'Mona Li',
  'Alix Gray',
  'Patrice Ng',
  'Sam Ali',
  'Jin Tan',
  'Harper Scott',
  'Lara Chen',
  'Akira Lin',
  'Taro Lee',
  'Ana Silva',
  'Carla Ruiz',
  'Elena Soto',
];
const accounts = names.map((displayName, index) =>
  agentAccount({
    id: index === 0 ? haruka.account : '0193f940-0000-7000-8000-' + String(828 + index).padStart(12, '0'),
    subject:
      index === 0 ? haruka.subject : index === 8 ? null : '0193f940-0000-7000-8001-' + String(index).padStart(12, '0'),
    handle: index === 0 ? haruka.handle : index === 1 ? 'rowanvale' : 'quayreader' + index,
    displayName,
    avatar: portraits[index] ?? null,
    bio: index === 1 ? 'Bookbinder and weekend game designer.' : null,
  }),
);
const people = accounts.map(({ id, displayName, handle, avatar, subject }) => ({
  accountId: id,
  handle,
  displayName,
  avatar,
  targetId: subject,
}));

export type AudienceFixture = Record<string, [profile: string, ...states: string[]]>;
let visit: { entries: AudienceFixture; follows: Set<string>; matchRevision: number } | undefined;
export function prepareAudience(entries: AudienceFixture) {
  const current = {
    entries,
    follows: new Set([haruka.subject, accounts[1]!.subject!, accounts[5]!.subject!]),
    matchRevision: 0,
  };
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}

function population(request: Request, subjectId: string | null) {
  const sample = subjectId && visit?.entries[subjectId];
  if (!sample || !subjectId) return [];
  const [profile, ...states] = sample;
  // A populated work crosses a real page boundary. Smaller subjects have only their own records.
  if (states.length === 2)
    for (let i = 2; i < people.length; i++) states.push(i >= 4 && i <= 6 ? 'planned' : 'in_progress');
  const choices = bundledRelease.libraryProfiles?.[profile]?.entryStateSet?.states;
  const languages = languageRanges(request.headers.get('accept-language'));
  const mine = bookStoryEntry(subjectId) ?? gameStoryEntry(subjectId) ?? animeStoryEntry(subjectId);
  const { id, handle, displayName } = recorded.accounts[0]!;
  const members = states.map((state, index) => ({ state, person: people[index]! }));
  if (mine?.audience === 'public')
    members.push({ state: mine.state, person: { accountId: id, displayName, handle, avatar: null, targetId: null } });
  return members.flatMap(({ person, state }) => {
    const meaning = choices?.find((value) => value.id === state);
    const label = meaning && chooseLabel(meaning.labels, languages);
    const following =
      request.headers.has('authorization') && person.targetId ? visit!.follows.has(person.targetId) : null;
    return label && meaning ? [{ role: meaning.role, record: { ...person, state, label, following } }] : [];
  });
}

export const routes: FakeRoute[] = [
  ...readingMatchRoutes(() => visit, people),
  ...bookFollowRoutes(
    (id) => !!visit && people.some((person) => person.targetId === id),
    () => visit!.follows,
  ),
  {
    method: 'POST',
    path: '/v1/pages:read',
    story: async ({ request }) => {
      if (!visit) return;
      const input = (await request.clone().json()) as { target?: { account?: string } };
      const account = accounts.find((account) => account.handle === input.target?.account);
      if (!account || account.handle === haruka.handle) return;
      const subject = {
        id: account.subject,
        type: 'schema:Person',
        labels: { en: account.displayName },
        descriptions: {},
        aliases: {},
        statements: {},
      };
      const response = await pageRead(
        { ...fixtures, subjects: account.subject ? [subject] : [], accounts: [account] } as unknown as Fixtures,
        request,
      );
      return { ...((await response.json()) as object), status: response.status };
    },
  },
  {
    method: 'GET',
    path: '/v1/workAudience',
    story: ({ request }) => {
      const params = new URL(request.url).searchParams;
      const subjectId = params.get('subjectId');
      const selected = params.get('role');
      const following = params.get('following') === 'true';
      if (following && !request.headers.has('authorization')) return { status: 401 };
      const rows = population(request, subjectId);
      const groups = (selected ? [selected] : ['active', 'planned']).map((role) => {
        const all = rows.filter((row) => row.role === role).map(({ record }) => record);
        const visible = following ? all.filter((row) => row.following) : all;
        if (!selected) visible.sort((a, b) => Number(b.following) - Number(a.following));
        const offset = Number(params.get('cursor'));
        const records = visible.slice(offset, offset + (selected ? 20 : 3));
        const next = selected && offset + records.length < visible.length ? String(offset + records.length) : null;
        return { role, count: all.length, records, next };
      });
      return { status: 200, subjectId, groups };
    },
  },
  {
    method: 'GET',
    path: '/v1/followedLibraryRecords',
    story: ({ request }) => {
      if (!request.headers.has('authorization')) return { status: 401 };
      const subjectId = new URL(request.url).searchParams.get('subjectId');
      const records = population(request, subjectId).flatMap(
        ({ record: { accountId, handle, displayName, state, label, following } }) =>
          following ? [{ accountId, handle, displayName, state, label }] : [],
      );
      return { status: 200, subjectId, records };
    },
  },
];
