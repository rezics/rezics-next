import type { DiscussionView, DiscussionViewChange } from '@rezics/client';
import { fakeAdmitted } from '../fake-admissions';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import { comparingEditions, featured, managedDiscussionFixture } from './managed-classification';
import { linkedModel } from './realm-discovery';
import { interfaceRealmId } from './realm-home-interface';

type Fixture = {
  accountId: string;
  views: DiscussionView[];
  lost: boolean;
  receipts: Map<string, { body: string; viewId: string; revision: number }>;
};
let active: Fixture | undefined;
const path = /^\/v1\/accounts\/([^/]+)\/discussion-views$/;
const denied = { status: 403, code: 'forbidden' };
const conflict = { status: 409, code: 'conflict' };

function alertable(selection: DiscussionView['selection']) {
  const { fields } = managedDiscussionFixture(interfaceRealmId);
  const direct = fields.filter((field) => field.source === 'assignment');
  return (
    !selection.answerStatus &&
    !('replyStatus' in selection) &&
    (!selection.emptyFieldId || direct.some((field) => field.id === selection.emptyFieldId)) &&
    (selection.filters?.split(',') ?? []).every((id) =>
      direct.some((field) => field.options.some((item) => item.id === id)),
    )
  );
}

export function prepareDiscussionViews(accountId: string, scenario: 'current' | 'lost' | 'full' | 'empty' = 'current') {
  const view = (name: string, selection: DiscussionView['selection'], subscribed = false): DiscussionView => ({
    name,
    viewId: crypto.randomUUID(),
    realmId: interfaceRealmId,
    selection,
    revision: 1,
    subscribed,
    supportsAlerts: alertable(selection),
  });
  const rows = [
    view('Featured translations', { filters: featured, subjectId: linkedModel.id }, true),
    view('Comparing editions', { filters: comparingEditions, sort: 'oldest' }),
    view('Open questions', { questionsOnly: 'yes', answerStatus: 'no-accepted-answer' }),
  ];
  if (scenario === 'full') {
    for (let n = 1; n <= 17; n++) rows.push(view('Reading group ' + n, { query: 'Group ' + n }));
  }
  const fixture: Fixture = {
    accountId,
    views: scenario === 'empty' ? [] : rows,
    lost: scenario === 'lost',
    receipts: new Map(),
  };
  active = fixture;
  return () => {
    if (active === fixture) active = undefined;
  };
}

function owner(request: Request, match: RegExpExecArray | null) {
  return request.headers.get('authorization') === 'Bearer recorded-story-token' &&
    match?.[1] === storyAccountId() &&
    match?.[1] === active?.accountId
    ? active
    : undefined;
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path,
    story({ request, match }) {
      const fixture = owner(request, match);
      return fixture ? { status: 200, views: structuredClone(fixture.views) } : denied;
    },
  },
  {
    method: 'PUT',
    path,
    async story({ request, match }) {
      const fixture = owner(request, match);
      const key = request.headers.get('idempotency-key');
      if (!fixture || !key) return denied;
      const body = await request.text();
      if (fixture !== active) return denied;
      const input = JSON.parse(body) as DiscussionViewChange;
      const receipt = fixture.receipts.get(key);
      if (receipt)
        return receipt.body === body
          ? { status: 200, viewId: receipt.viewId, revision: receipt.revision }
          : { status: 422, code: 'idempotency_conflict' };
      const previous = fixture.views.find((row) => row.viewId === input.viewId);
      if ((previous?.revision ?? 0) !== input.expectedRevision) return conflict;
      const revision = input.expectedRevision + Number(input.action !== 'remove');
      const viewId = input.viewId ?? crypto.randomUUID();
      if (input.action === 'save' || input.action === 'subscribe') {
        if (!fakeAdmitted.includes('realm.discussion_classifications')) return denied;
      }
      if (input.action === 'save') {
        const { name, selection, realmId } = input;
        const page = managedDiscussionFixture(interfaceRealmId);
        if (
          realmId !== page.realmId ||
          input.policyRevision !== page.policyRevision ||
          (!previous && fixture.views.length >= 20) ||
          fixture.views.some((row) => row !== previous && row.name === name)
        )
          return conflict;
        const supportsAlerts = alertable(selection);
        const next = { viewId, revision, name, realmId, selection, subscribed: false, supportsAlerts };
        if (previous) Object.assign(previous, next);
        else fixture.views.push(next);
      } else if (!previous) return denied;
      else if (input.action === 'remove') fixture.views.splice(fixture.views.indexOf(previous), 1);
      else {
        if (input.action === 'subscribe' && !previous.supportsAlerts) return denied;
        previous.revision = revision;
        previous.subscribed = input.action === 'subscribe';
      }
      fixture.receipts.set(key, { body, revision, viewId });
      if (fixture.lost) {
        fixture.lost = false;
        return { status: 503, code: 'dependency_unavailable' };
      }
      return { status: 200, viewId, revision };
    },
  },
];
