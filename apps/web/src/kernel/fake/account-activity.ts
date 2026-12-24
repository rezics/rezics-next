import type { AchievementNoticeProof, AchievementMemberRow } from '../../features/achievements/contracts';
import type { FakeRoute } from '../fake-modules';

export const reference = '019a0000-0000-7000-8000-000000000303';
// Two sources can have the same reference. Each contribution is distinct within its source.
export const proof: AchievementNoticeProof = {
  key: 'catalogue-contributor',
  version: 2,
  title: 'Helping readers find the right edition',
  description: 'Contribute to edition discussions and correct catalogue records for other readers.',
  earnedAt: '2026-11-30T00:08:52.005Z',
  evidence: [
    {
      source: 'approved-post',
      reference: '019a0000-0000-7000-8000-000000000302',
      occurredAt: '2026-11-29T23:54:38.320Z',
    },
    { source: 'approved-post', reference, occurredAt: '2026-11-30T00:06:14.129Z' },
    { source: 'adopted-catalogue-correction', reference, occurredAt: '2026-11-30T00:06:14.130Z' },
    {
      source: 'adopted-catalogue-correction',
      reference: '019a0000-0000-7000-8000-000000000304',
      occurredAt: '2026-11-30T00:08:52.005Z',
    },
  ],
};

const proofId = 'a'.repeat(64);
const earned: AchievementMemberRow = {
  ...proof,
  state: 'earned',
  profile: false,
  inbox: true,
  hidden: false,
  canShowProfile: false,
  canShowInbox: true,
  requirements: [
    { source: 'approved-post', count: 2, required: 2 },
    { source: 'adopted-catalogue-correction', count: 2, required: 2 },
  ],
  corrections: [],
};
const active: AchievementMemberRow = {
  key: 'reader-replies',
  version: 1,
  title: 'A welcoming voice',
  description: 'Join three reader discussions with approved posts.',
  state: 'in-progress',
  profile: false,
  inbox: false,
  hidden: false,
  canShowProfile: false,
  canShowInbox: false,
  requirements: [{ source: 'approved-post', count: 2, required: 3 }],
};

let current: { inbox: boolean } | undefined;
export function prepareAccountActivity() {
  const owner = { inbox: true };
  current = owner;
  return () => {
    if (current === owner) current = undefined;
  };
}

function admitted(request: Request) {
  return request.headers.get('authorization') === 'Bearer recorded-story-token' ? current : undefined;
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/achievements',
    story: ({ request }) => {
      const state = admitted(request);
      if (state) return { status: 200, rows: [{ ...earned, inbox: state.inbox }, active], next: null };
    },
  },
  {
    method: 'POST',
    path: '/v1/achievements/visibility',
    story: async ({ request }) => {
      const state = admitted(request);
      if (!state) return;
      const data = (await request.json()) as { key?: unknown; profile?: unknown; inbox?: unknown };
      if (state !== current || data.key !== earned.key || data.profile !== false || typeof data.inbox !== 'boolean')
        return { status: 403, code: 'forbidden' };
      state.inbox = data.inbox;
      return { status: 200, ok: true };
    },
  },
  {
    method: 'GET',
    path: '/v1/achievements/notices',
    story: ({ request }) => {
      const state = admitted(request);
      if (!state) return;
      if (!state.inbox) return { status: 200, __responseBody: [] };
      const { key, title, description, version, earnedAt } = proof;
      return {
        status: 200,
        __responseBody: [
          { key, title, description, version, earnedAt, proofId, id: '019a0000-0000-7000-8000-000000000305' },
        ],
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/achievements/notices/' + proof.key + '/proof',
    story: ({ request }) => {
      const state = admitted(request);
      if (!state) return;
      if (!state.inbox) return { status: 404, code: 'not_found' };
      const query = new URL(request.url).searchParams;
      return query.get('version') === String(proof.version) && query.get('proofId') === proofId
        ? { status: 200, ...proof }
        : { status: 404, code: 'not_found' };
    },
  },
  {
    method: 'GET',
    path: '/v1/contributionProgress',
    story: ({ request }) =>
      admitted(request)
        ? {
            status: 200,
            admission: 'admitted',
            progress: { level: 1, totalXp: 0, levelStartXp: 0, nextLevelXp: 100 },
            explanation: null,
          }
        : undefined,
  },
];
