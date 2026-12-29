import { exampleAssets } from '../fixtures/asset-examples';
import { searchHit } from '../fixtures/zone-catalogue-read';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import { assetLabelVisits, hasSavedAssetLabel } from './library-label-assignments';

const everything = '0193cb00-0000-7000-8000-000000000017';
const continuation = 'saved-assets-more';
let visit: { copies: ReadonlySet<string>; owner: string } | undefined;

/** A personal visit can start with Copies and gain wishes in the same reader session. */
export function preparePersonalAssets(locale: string, populated: boolean, owner: string) {
  const saved = new Set(
    populated
      ? exampleAssets
          .filter(
            (entry, index) =>
              (index >= 2 && index < 10) ||
              entry.type === 'rezics:Package' ||
              entry.type === 'rezics:PackageRelease' ||
              entry.items?.['rezics:versionOfAsset']?.includes(exampleAssets[0]!.id),
          )
          .map(({ id }) => id)
      : [],
  );
  visit = { copies: saved, owner };
  const dispose = assetLabelVisits(exampleAssets.map((entry) => searchHit(entry, locale).summary));
  return () => {
    if (visit?.copies === saved) visit = undefined;
    dispose();
  };
}

function owned(request?: Request) {
  return !!request?.headers.has('authorization') && visit?.owner === storyAccountId();
}

function personalAssets(locale: string) {
  return exampleAssets
    .filter(({ id }) => visit?.copies.has(id) || hasSavedAssetLabel(id))
    .map((entry) => searchHit(entry, locale).summary);
}

export function examplePersonalAssets(request: Request | undefined, locale: string, cursor: string | null) {
  if (!owned(request)) return { status: 404, body: { code: 'not_found' } };
  const items = personalAssets(locale);
  const start = cursor === continuation ? 12 : 0;
  const members = items
    .slice(start, start + 12)
    .map((summary) => ({ kind: 'dynamic', subjectId: summary.id, summary }));
  return { status: 200, body: { members, next: items.length > start + 12 ? continuation : null } };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/collections',
    story: ({ request }) => {
      const params = new URL(request.url).searchParams;
      if (!owned(request) || params.get('curatorAccountId') !== storyAccountId() || params.get('limit') !== '1') return;
      const collection = {
        id: everything,
        membershipKind: 'dynamic',
        builtinKind: 'everything',
        curatorAccountId: storyAccountId(),
        visibility: 'private',
        revision: 0,
        title: null,
        description: null,
        builtin: { kind: 'everything' },
      };
      return { status: 200, collections: [collection], next: null };
    },
  },
  {
    method: 'GET',
    path: '/v1/collections/' + everything + '/members',
    story: ({ request }) => {
      if (!owned(request)) return;
      const params = new URL(request.url).searchParams;
      const types = JSON.parse(params.get('filter') ?? '{}')?.type?.in;
      if (!Array.isArray(types)) return;
      const locale = request.headers.get('accept-language')?.split(',')[0] ?? 'en';
      const members = personalAssets(locale)
        .filter((row) => types.includes(row.type))
        .map((subject) => ({ kind: 'dynamic', subjectId: subject.id, subject }));
      return { status: 200, members, next: null };
    },
  },
];
