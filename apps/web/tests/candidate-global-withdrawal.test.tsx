import { expect, test } from 'bun:test';
import { act } from 'react';
import type { CandidateTransport } from '../src/subject/candidate-review';
import { installPostReadingDom } from './post-reading-dom';

test('confirmed Global concealment retires the draft and session on continuation and before adoption', async () => {
  const dom = installPostReadingDom();
  const scrollTo = Object.getOwnPropertyDescriptor(globalThis, 'scrollTo');
  Object.defineProperty(globalThis, 'scrollTo', { configurable: true, value: () => {} });
  const { createRoot } = await import('react-dom/client');
  const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
  const { candidateFixture } = await import('../src/kernel/fake/subject-candidates');
  const { CandidateReview } = await import('../src/subject/candidate-review');
  const { PageVisitBinding } = await import('../src/subject/page-visit-binding');
  const { candidateContext } = await import('../src/subject/candidates');
  const { m } = await import('../src/paraglide/messages.js');
  const { getLocale, overwriteGetLocale } = await import('../src/paraglide/runtime.js');
  const originalLocale = getLocale;
  overwriteGetLocale(() => 'en');
  const fixture = candidateFixture('multiple');
  const sessions: Array<string | undefined> = [];
  let concealed = false;
  let withoutHead = false;
  const transport: CandidateTransport = {
    ...fixture.transport,
    read: async (property, cursor, session, work) => {
      sessions.push(session);
      if (concealed) return { ok: false, reason: 'unavailable', clearPrivate: true };
      const result = await fixture.transport.read(property, cursor, session, work);
      if (!result.ok) return result;
      const page = result.page;
      return {
        ...result,
        session: 'private-session',
        ...(withoutHead && page?.adoption ? { page: { ...page, adoption: { ...page.adoption, head: null } } } : {}),
      };
    },
  };
  const route = createRootRoute({
    component: () => (
      <PageVisitBinding>
        <CandidateReview
          id={fixture.id}
          locale="en"
          context={candidateContext}
          initialProperty={fixture.property}
          transport={transport}
        />
      </PageVisitBinding>
    ),
  });
  const router = createRouter({ routeTree: route, history: createMemoryHistory({ initialEntries: ['/'] }) });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const button = (label: string) =>
    [...host.querySelectorAll('button')].findLast((item) => item.textContent?.trim() === label);
  const click = async (label: string) => {
    const action = button(label);
    expect(action?.disabled).toBe(false);
    await act(async () => action!.click());
  };
  const include = () => host.querySelector<HTMLElement>(`[id="include-${fixture.candidate.id}"]`)!;
  const rank = () => host.querySelector(`[id="rank-${fixture.candidate.id}"]`);
  const prepare = async () => {
    await click(m.candidate_review());
    expect(rank()).toBeNull();
    await act(async () => include().click());
    expect(rank()).not.toBeNull();
  };
  const recover = async () => {
    expect(host.querySelector('[data-candidate-draft]')).toBeNull();
    expect(host.querySelector('[data-candidate-panel="proposed"]')).toBeNull();
    concealed = false;
    await click(m.candidate_reload());
    expect(sessions.at(-1)).toBeUndefined();
    await prepare();
  };
  try {
    await router.load();
    await act(async () => root.render(<RouterProvider router={router} />));
    await click(m.candidate_entry());
    await prepare();
    await click(m.candidate_adopt());
    expect(host.textContent).toContain(m.candidate_confirm_head({ head: '1' }));
    await click(m.candidate_cancel());
    concealed = true;
    await click(m.candidate_more());
    expect(sessions.at(-1)).toBe('private-session');
    withoutHead = true;
    await recover();

    await click(m.candidate_adopt());
    expect(host.textContent).toContain(m.candidate_confirm_head({ head: '—' }));
    concealed = true;
    await click(m.candidate_adopt());
    expect(sessions.at(-1)).toBe('private-session');
    expect(
      fixture.calls.filter((call) => call.method === 'POST' && !call.path.endsWith('/viewerActions')),
    ).toHaveLength(0);
    await recover();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    overwriteGetLocale(originalLocale);
    if (scrollTo) Object.defineProperty(globalThis, 'scrollTo', scrollTo);
    else Reflect.deleteProperty(globalThis, 'scrollTo');
    await dom.restore();
  }
});
