import type { AchievementMemberRow, AchievementOperatorDefinition } from '../../features/achievements/contracts';
import type { FakeRoute } from '../fake-modules';

const count = 253;
const pageSize = 25;

let fixtureActive = false;
let inbox: Set<string> | undefined;
export function prepareLargeAchievements() {
  fixtureActive = true;
  return () => {
    fixtureActive = false;
  };
}

export function prepareSameDayAwards() {
  const release = prepareLargeAchievements();
  inbox = new Set();
  return () => {
    inbox = undefined;
    release();
  };
}

function definition(index: number): AchievementOperatorDefinition {
  const number = String(index + 1).padStart(3, '0');
  return {
    key: `community-contributor-${number}`,
    title:
      index % 4 === 0
        ? `Community contributor ${number} across several writing and catalogue projects`
        : `Community contributor ${number}`,
    description: 'Recognizes approved posts and adopted changes to the catalogue.',
    version: 1,
    state: index % 4 === 0 ? 'draft' : index % 3 === 0 ? 'retired' : 'published',
    hidden: index % 5 === 0,
  };
}

function member(index: number): AchievementMemberRow {
  const { key, title, description, version } = definition(index);
  const requirements = [{ source: 'approved-post', count: index % 9, required: 8 }] as const;
  const display = {
    key,
    title,
    description,
    version,
    profile: false,
    inbox: false,
    hidden: false,
    canShowProfile: false,
    canShowInbox: false,
  };
  if (inbox && index < 3) {
    const earnedAt = index === 0 ? '2026-11-29T04:00:00.000Z' : '2026-11-29T17:03:00.000Z';
    return {
      ...display,
      title: 'Reading across languages',
      description: 'Join a discussion about a translated work.',
      state: 'earned',
      earnedAt,
      canShowInbox: true,
      inbox: inbox.has(key),
      requirements: [{ source: 'approved-post', count: 1, required: 1 }],
      evidence: [{ source: 'approved-post', reference: `fixture-post-${index}`, occurredAt: earnedAt }],
      corrections:
        index === 2
          ? [
              { status: 'revoked', occurredAt: '2026-11-30T10:00:00.000Z', reason: 'Post withdrawn for review.' },
              {
                status: 'restored',
                occurredAt: '2026-11-30T10:30:00.000Z',
                reason: 'Review confirmed the post qualified.',
              },
            ]
          : [],
    };
  }
  if (index % 9 !== 8) return { ...display, state: 'in-progress', requirements };
  return {
    ...display,
    state: 'earned',
    earnedAt: '2026-11-29T04:00:00.000Z',
    evidence: [{ source: 'approved-post', reference: `fixture-post-${index}`, occurredAt: '2026-11-29T04:00:00.000Z' }],
    corrections: [],
    requirements,
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/achievements/visibility',
    story: async ({ request }) => {
      if (!inbox || !request.headers.has('authorization')) return;
      const {
        key,
        profile,
        inbox: selected,
      } = (await request.json()) as { key: string; profile: boolean; inbox: boolean };
      if (!/^community-contributor-00[123]$/.test(key) || profile !== false || typeof selected !== 'boolean')
        return { status: 403, code: 'forbidden' };
      if (selected) inbox.add(key);
      else inbox.delete(key);
      return { status: 200, ok: true };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/(platform\/)?achievements$/,
    story: ({ request, match }) => {
      if (!fixtureActive || !request.headers.has('authorization')) return;
      const operator = Boolean(match?.[1]);
      const after = new URL(request.url).searchParams.get('after');
      const start = after ? Number(/^community-contributor-(\d{3})(?::1)?$/.exec(after)?.[1]) : 0;
      if (!Number.isInteger(start) || start < 0 || start > count) return { status: 400 };
      const end = Math.min(start + pageSize, count);
      const rows = Array.from({ length: end - start }, (_, offset) =>
        operator ? definition(start + offset) : member(start + offset),
      );
      const last = rows.at(-1);
      return {
        status: 200,
        rows,
        next: last && end < count ? (operator ? `${last.key}:${last.version}` : last.key) : null,
      };
    },
  },
];
