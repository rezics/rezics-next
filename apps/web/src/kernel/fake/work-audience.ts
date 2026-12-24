import { chooseLabel, languageRanges } from '@rezics/definitions';
import { bundledRelease } from '@rezics/definitions/bundled';
import { agentAccount } from '../agent-fixtures';
import { pageRead, type Fixtures } from '../fake';
import type { FakeRoute } from '../fake-modules';
import fixtures from '../fixtures.json' with { type: 'json' };
import haruka from '../recorded/agent-page.json';
import { bookFollowRoutes } from './book-follows';

const rowan = agentAccount({
  id: '0193f940-0000-7000-8000-000000000829',
  handle: 'rowanvale',
  displayName: 'Rowan Vale',
  bio: 'Bookbinder and weekend game designer.',
});

const people = [
  { accountId: haruka.account, target: haruka.subject, handle: haruka.handle, displayName: 'Haruka Aizawa' },
  { accountId: rowan.id, target: rowan.id, handle: rowan.handle, displayName: rowan.displayName },
];
export type AudienceFixture = Record<string, [profile: string, ...states: string[]]>;
let visit: { entries: AudienceFixture; follows: Set<string> } | undefined;
export function prepareAudience(entries: AudienceFixture) {
  const current = { entries, follows: new Set(people.map((person) => person.target)) };
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}

export const routes: FakeRoute[] = [
  ...bookFollowRoutes(
    (id) => !!visit && people.some((person) => person.target === id),
    () => visit!.follows,
  ),
  {
    method: 'POST',
    path: '/v1/pages:read',
    story: async ({ request }) => {
      if (!visit) return;
      const input = (await request.clone().json()) as { target?: { account?: string } };
      if (input.target?.account !== rowan.handle) return;
      const response = await pageRead({ ...fixtures, accounts: [rowan] } as unknown as Fixtures, request);
      return { ...((await response.json()) as object), status: response.status };
    },
  },
  {
    method: 'GET',
    path: '/v1/followedLibraryRecords',
    story: ({ request }) => {
      if (!request.headers.has('authorization')) return { status: 401 };
      const subjectId = new URL(request.url).searchParams.get('subjectId');
      const sample = subjectId && visit?.entries[subjectId];
      if (!sample) return { status: 200, subjectId, records: [] };
      const [profile, ...states] = sample;
      const choices = bundledRelease.libraryProfiles?.[profile]?.entryStateSet?.states;
      const languages = languageRanges(request.headers.get('accept-language'));
      const records = states.flatMap((state, index) => {
        const { target, ...person } = people[index]!;
        const meaning = choices?.find((value) => value.id === state);
        const label = meaning && chooseLabel(meaning.labels, languages);
        return label && visit?.follows.has(target) ? [{ ...person, state, label }] : [];
      });
      return { status: 200, subjectId, records };
    },
  },
];
