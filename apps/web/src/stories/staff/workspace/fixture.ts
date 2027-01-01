import type { PageStoryContext } from '../../page';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { selectVerificationStory } from '../../account/verification/fixtures';
import { reviewMembership } from '../../support/review-membership';
import { createAccountResponses } from '../accounts/responses';
import { auditFixture } from '../platform/audit-fixture';
import { createModerationResponses } from '../moderation/fixture';

const visits = new WeakMap<HTMLElement, PageStoryContext>();

export const rememberStaffVisit = (canvas: HTMLElement) => (visit: PageStoryContext) => {
  visits.set(canvas, visit);
  return () => {
    if (visits.get(canvas) === visit) visits.delete(canvas);
  };
};

export function backToStaff(canvas: HTMLElement) {
  const visit = visits.get(canvas);
  if (!visit) throw new Error('Missing staff workspace');
  visit.router.history.back();
}

export const staffViewer = '0192f3a0-6c1e-7b2a-9d4e-000000000411';
const realm = '0192f3a0-6c1e-7b2a-9d4e-000000000100';
export type Access = 'operator' | 'realm-grantor' | 'moderator' | 'limited' | 'denied' | 'revoked';
export const longGroup = 'catalogue_contribution_review_and_publication_notifications';
const direct = new Set(['realm_book_labels', 'realm_discussion_classification']);
const directory = 'realm_discussion_directory';
const groups = [
  longGroup,
  'collections',
  'personal_library',
  'reading_progress',
  ...direct,
  directory,
  'search',
];

// Exercise the installed route, session and eligibility owners with synthetic kernel replies.
export function prepareStaffFixture(access: Access = 'operator', { priorityChanged = false } = {}) {
  const release = prepareStoryServerRequests();
  const fallback = globalThis.fetch;
  let managementReads = 0;
  const opened = new Set([longGroup, 'collections', 'reading_progress', 'search']);
  // Only this scenario assumes Global delegation and explicit client consent for the two gates.
  const grantor = access === 'realm-grantor';
  const accountResponses = createAccountResponses(
    staffViewer,
    grantor ? [...direct].map((group) => `gate:${group}`) : [],
  );
  const moderationResponses = createModerationResponses(staffViewer, priorityChanged);
  const operator = access === 'operator' || grantor;
  const moderator = operator || access === 'moderator';
  const resetVerification = operator ? selectVerificationStory('pending') : undefined;
  const denied = () => Response.json({ code: 'forbidden' }, { status: 403 });
  const fetcher = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin) return fallback(input, init);
    if (operator) {
      const result = accountResponses(url, input, init);
      if (result) return result;
    }
    if (moderator) {
      const reply = moderationResponses(url, input, init);
      if (reply) return reply;
    }
    switch (url.pathname) {
      case '/v1/me/realms':
        return operator ? Response.json({ items: [reviewMembership(realm, 'River Atlas')], next: null }) : denied();
      case '/v1/platform/staff/audit':
        return operator ? auditFixture(url) : denied();
      case '/v1/me/moderation-directory':
        return moderator
          ? Response.json({
              state: 'ready',
              source: 'community-review',
              validUntil: new Date(Date.now() + 60_000).toISOString(),
              items: [
                {
                  scope: { kind: 'publication', id: realm },
                  parent: { id: realm, label: 'River Atlas' },
                  label: 'Reader discussions',
                  viewer: { open: 'permitted' },
                  queues: ['reports', 'appeals', 'resolved'],
                },
              ],
              next: null,
            })
          : denied();
      case '/v1/catalogue/reports':
        return operator ? Response.json({ reports: [], next: null }) : denied();
      case '/v1/verification-requests':
        if (operator) return fallback(input, init);
        return access === 'limited' ? Response.json({ verificationRequests: [], next: null }) : denied();
      case '/v1/viewerActions':
        return operator
          ? Response.json({
              resources: [
                {
                  type: 'semantic.context',
                  id: PAGE_GLOBAL_CONTEXT,
                  viewerActions: [
                    { action: 'realm:approve_claim', operations: ['realm.approve_claim'] },
                    { action: 'account:suspend', operations: ['account.suspend'] },
                    { action: 'context:accept', operations: ['subject.accept_candidate'] },
                    { action: 'definitions:publish', operations: ['definitions.import'] },
                  ],
                },
              ],
            })
          : denied();
      case '/v1/grants':
        return denied();
      case '/v1/openapi.json':
        if (operator) return fallback(input, init);
        return Response.json({ paths: { '/v1/collections': { get: { 'x-exposure': 'gate:collections' } } } });
      case '/v1/platform/exposure/management': {
        managementReads++;
        if (access === 'moderator' || access === 'denied' || (access === 'revoked' && managementReads > 1))
          return denied();
        if (access === 'limited' && managementReads === 1)
          return Response.json({ code: 'unavailable' }, { status: 503 });
        return Response.json({
          viewer: { accountId: staffViewer, clientId: 'story-client' },
          actions: { open: operator, close: operator || access === 'revoked' },
          exposureGroups: groups.slice(0, Number(url.searchParams.get('limit') ?? '20')).map((group) => ({
            group,
            open: opened.has(group),
            grantOnly: direct.has(group),
            at: '2026-12-11T07:12:44.123456Z',
          })),
          next: null,
        });
      }
      case `/v1/platform/exposure/${directory}:open`:
      case `/v1/platform/exposure/${directory}:close`:
      case `/v1/platform/exposure/${longGroup}:close`: {
        if (!operator) return denied();
        const group = url.pathname.endsWith(longGroup + ':close') ? longGroup : directory;
        const open = url.pathname.endsWith(':open');
        const changed = opened.has(group) !== open;
        if (open) opened.add(group);
        else opened.delete(group);
        return Response.json({ exposure: { group, open, changed } });
      }
    }
    return fallback(input, init);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = fallback;
    resetVerification?.();
    release();
  };
}
