import { numberedPageButton } from './support/numbered-page';
import { installReactGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, test } from 'bun:test';
import { act, useMemo, type ReactNode } from 'react';
import { LibraryQueryProvider } from './helpers/library-query';
import { QueryClient } from '@tanstack/react-query';
import * as start from '../.storybook/react-start';
import type { ConsolidationTransport, ReviewPage, SelectedAssignment } from '../src/library/label-consolidation/client';
import type { LabelShelfEntry } from '../src/library/shelf/label-shelf-read';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/library', width: 390, height: 844 });
const restoreDomGlobals = installReactGlobals(window, {
  HTMLInputElement: window.HTMLInputElement,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
});
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const Part = ({ children }: { children: ReactNode }) => <div>{children}</div>;
mock.module('@rezics/ui/shadcn/dialog', () => ({
  Dialog: Part,
  DialogContent: Part,
  DialogTitle: Part,
  DialogDescription: Part,
  DialogClose: Part,
  DialogHeader: Part,
  DialogFooter: Part,
  DialogTrigger: Part,
  DialogPortal: Part,
  DialogOverlay: Part,
}));
const { createRoot } = await import('react-dom/client');
const { flushSync } = await import('react-dom');
const { ConsolidationWorkspace } = await import('../src/library/label-consolidation/workspace');
const { LabelShelfEntries } = await import('../src/library/shelf/shelf-view');
const { sessionQuery } = await import('../src/session/query');
const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { browserObservation } = await import('../src/reader/lifetime/index');
const { consolidationEnvelope } = await import('../src/library/label-consolidation/envelope');
const { usePrivateReportOrigin } = await import('../src/library/activity/statistics/private-report-current-origin');
const { ConsolidationReview } = await import('../src/library/label-consolidation/review');
const { ConsolidationVisit } = await import('../src/library/label-consolidation/visit');
const { m } = await import('../src/paraglide/messages.js');
const { setLocale } = await import('../src/paraglide/runtime.js');
const selected = (n: number): SelectedAssignment => ({
  subjectId: `subject-${n}`,
  assignmentId: `assignment-${n}`,
  revision: 3,
});
const label = { id: 'source', name: 'Imported', revision: 1 };
const target = { id: 'target', name: 'Reading', revision: 2 };
const alternative = { id: 'next', name: 'Reading next', revision: 1 };
const entries: LabelShelfEntry[] = Array.from({ length: 6 }, (_, n) => ({
  id: selected(n).assignmentId,
  subjectId: selected(n).subjectId,
  labelId: label.id,
  revision: 3,
  subject: {
    id: selected(n).subjectId,
    type: 'schema:Book',
    types: ['schema:Book'],
    typeLabel: 'Book',
    label: { value: `Work ${n}`, language: 'en' },
    cover: null,
  },
}));
const releases: (() => void)[] = [];
function client() {
  const value = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  value.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'owner', csrfToken: 'csrf' });
  const lifetime = browserObservation(value);
  releases.push(lifetime.subscribe(() => {}));
  const snapshot = lifetime.getSnapshot();
  if (snapshot.state !== 'signed-in') throw new Error('Missing test viewer');
  value.setQueryData(viewerExposureQuery(snapshot.observation).queryKey, {
    subject: 'owner',
    admitted: ['personal_library', 'reading_progress', 'library_label.assignment_list', 'library_label.list'],
  });
  return value;
}
const host = window.document.createElement('div');
window.document.body.append(host);
const root = createRoot(host as unknown as HTMLDivElement);
const click = async (text: string) => {
  const button = Array.from(window.document.querySelectorAll('button')).find((node) => node.textContent === text);
  expect(button, text).toBeDefined();
  expect(button!.disabled, text).toBe(false);
  await act(async () => {
    button!.click();
  });
};

test('the shelf recovers lost confirmation, refreshes a competing move and exposes partial results and undo', async () => {
  const queryClient = client();
  const calls: unknown[][] = [];
  const refreshes: string[][] = [];
  const catalogueCalls: unknown[] = [];
  let staleTargetPage = true;
  let unknown = true;
  const transport: ConsolidationTransport = {
    review: async (body) => {
      calls.push(['review', structuredClone(body)]);
      const page: ReviewPage = {
        selection: 'digest',
        sourceLabel: label,
        targetLabel: target,
        items: body.items.slice(body.cursor ? 4 : 0, body.cursor ? 5 : 4).map((selected) => ({
          selected,
          subjectBinding: '1'.repeat(66),
          source: { id: selected.assignmentId, revision: selected.revision, effective: true },
          target: null,
          outcome: 'movable',
        })),
        next: body.cursor ? null : 'next-review',
      };
      return { data: page, error: null };
    },
    confirm: async (...args) => {
      calls.push(['confirm', structuredClone(args)]);
      if (unknown) {
        unknown = false;
        throw new Error('lost acknowledgement');
      }
      return {
        data: { confirmationId: 'plan', status: 'active', expiresAt: '2030-01-01T00:00:00Z', itemCount: 5 },
        error: null,
      };
    },
    apply: async (...args) => {
      calls.push(['apply', structuredClone(args)]);
      return { data: null, error: { status: 409, code: 'conflict' } };
    },
    result: async (plan) => {
      calls.push(['result', plan]);
      return {
        data: {
          confirmationId: 'plan',
          sourceLabelId: 'source',
          targetLabelId: 'target',
          status: 'active',
          expiresAt: '2030-01-01T00:00:00Z',
          items: [
            {
              item: 0,
              selected: selected(0),
              status: 'moved',
              targetAssignment: { id: 'accepted-target', revision: 1 },
              sourceUnassignRevision: 4,
            },
            { item: 1, selected: selected(1), status: 'target_applied_source_retained' },
            { item: 2, selected: selected(2), status: 'processing' },
            { item: 3, status: 'inaccessible' },
            { item: 4, selected: selected(4), status: 'pending' },
          ],
        },
        error: null,
      };
    },
    retry: async () => {
      throw new Error('Not used');
    },
    cancel: async () => {
      throw new Error('Not used');
    },
  };
  await act(async () =>
    root.render(
      <LibraryQueryProvider client={queryClient}>
        <ConsolidationWorkspace
          page={{ state: 'loaded', label, entries, next: null, csrfToken: 'csrf' }}
          viewer="owner"
          locale="en"
          envelope={{
            capture: () => ({ headers: { 'x-csrf-token': 'csrf' }, isCurrent: () => true }),
            subscribeRetirement: () => () => {},
          }}
          isCurrent={() => true}
          transport={() => transport}
          refreshAssignments={(...ids) => refreshes.push(ids)}
          restoreSource={async ({ data, headers }) => {
            calls.push(['restore', data, headers.get('x-csrf-token')]);
            return { ok: false, reason: 'restore-expired' };
          }}
          catalogue={async ({ data }) => {
            catalogueCalls.push(structuredClone(data));
            const provenance = { viewer: 'owner', csrfToken: 'csrf', ...data };
            if (data.cursor && staleTargetPage) {
              staleTargetPage = false;
              return { state: 'unavailable', labels: [], reason: 'stale_cursor', provenance };
            }
            return {
              state: 'loaded',
              provenance,
              labels: [label, target, alternative],
              next: data.cursor ? null : 'next-target',
            };
          }}
        >
          <LabelShelfEntries entries={entries} label={label} locale="en" layout="table" size="m" csrfToken="csrf" />
        </ConsolidationWorkspace>
      </LibraryQueryProvider>,
    ),
  );
  await click(m.library_consolidation_select());
  const boxes = Array.from(host.querySelectorAll('[role="checkbox"]'));
  expect(boxes).toHaveLength(6);
  for (const box of boxes.slice(0, 5))
    await act(async () => {
      (box as unknown as HTMLElement).click();
    });
  await click(m.library_consolidation_open());
  const form = window.document.querySelector('form')!;
  await act(async () => {
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
  const radios = window.document.querySelectorAll('input[type="radio"]');
  expect(radios).toHaveLength(2);
  await act(async () => {
    (radios[1] as unknown as HTMLInputElement).click();
  });
  await click(m.library_entry_reading_close());
  const selectionActions = () =>
    Array.from(host.querySelectorAll('[data-slot="selection-bar"] button'), (button) =>
      button.getAttribute('aria-label'),
    );
  expect(selectionActions()).toContain(m.library_selection_clear());
  expect(host.textContent).toContain(m.library_consolidation_destination({ name: alternative.name }));
  expect(host.querySelectorAll('[role="checkbox"][aria-checked="true"]')).toHaveLength(5);
  expect(calls).toEqual([]);
  await click(m.library_consolidation_open());
  const reopened = window.document.querySelectorAll('input[type="radio"]');
  expect((reopened[1] as unknown as HTMLInputElement).checked).toBe(true);
  await act(async () => {
    (reopened[0] as unknown as HTMLInputElement).click();
  });
  await act(async () => numberedPageButton(window.document as unknown as Document, 2).click());
  expect(window.document.body.textContent).toContain(m.library_labels_unavailable());
  await click(m.subject_view_retry());
  expect(catalogueCalls).toEqual([
    { query: '' },
    { query: '', cursor: 'next-target' },
    { query: '', cursor: 'next-target' },
  ]);
  await click(m.library_consolidation_review());
  expect(calls[0]).toEqual([
    'review',
    { targetLabelId: 'target', items: Array.from({ length: 5 }, (_, n) => selected(n)), limit: 4 },
  ]);
  expect(
    Array.from(window.document.querySelectorAll('button')).some(
      (node) => node.textContent === m.library_consolidation_confirm(),
    ),
  ).toBe(false);
  await click(m.library_consolidation_next_review());
  await click(m.library_consolidation_confirm());
  await click(m.library_entry_reading_close());
  expect(selectionActions()).toContain(m.library_consolidation_discard_review());
  expect(selectionActions()).not.toContain(m.library_selection_clear());
  await click(m.library_consolidation_open());
  await click(m.library_consolidation_replay());
  expect(calls[2]).toEqual(calls[3]);
  await click(m.library_consolidation_apply());
  expect(refreshes).toEqual([]);
  expect(calls[4]).toEqual(['apply', ['plan', 0, expect.any(String)]]);
  expect(window.document.querySelector('footer')?.textContent).toContain(m.library_consolidation_step_changed());
  expect(window.document.querySelector('footer')?.textContent).not.toContain(m.library_consolidation_replay());
  await click(m.library_consolidation_result());
  expect(calls[5]).toEqual(['result', 'plan']);
  expect(refreshes).toEqual([['source', 'target']]);
  const footer = window.document.querySelector('footer')!;
  expect(footer.textContent).toContain(m.library_entry_reading_close());
  expect(footer.textContent).not.toContain(m.library_selection_review_close());
  for (const state of ['moved', 'target_applied_source_retained', 'processing', 'inaccessible', 'pending']) {
    expect(window.document.querySelector(`[data-consolidation-result="${state}"]`)).not.toBeNull();
  }
  const partial = window.document.querySelector('[data-consolidation-result="target_applied_source_retained"]')!;
  expect(partial.textContent).toContain(m.library_consolidation_target_confirmed({ target: target.name }));
  expect(partial.textContent).toContain(m.library_consolidation_source_not_removed({ source: label.name }));
  expect(partial.querySelector('form')).toBeNull();
  const undo = window.document.querySelector('input[name="intent"][value="restore"]')!.parentElement!;
  expect(undo.querySelector('input[name="assignmentId"]')!.getAttribute('value')).toBe('assignment-0');
  expect(undo.querySelector('input[name="revision"]')!.getAttribute('value')).toBe('4');
  expect(undo.querySelector('input[name="csrf_token"]')!.getAttribute('value')).toBe('csrf');
  const key = undo.querySelector('input[name="idempotencyKey"]')!.getAttribute('value');
  await click(m.library_consolidation_restore({ source: label.name }));
  expect(calls.at(-1)).toEqual([
    'restore',
    {
      intent: 'restore',
      labelId: 'source',
      subjectId: 'subject-0',
      assignmentId: 'assignment-0',
      revision: 4,
      idempotencyKey: key,
    },
    'csrf',
  ]);
  expect(window.document.querySelector('input[name="intent"][value="restore"]')).toBeNull();
  const moved = window.document.querySelector('[data-consolidation-result="moved"]')!;
  expect(moved.textContent).toContain(m.library_consolidation_restore_ended({ source: label.name }));
  expect(moved.textContent).toContain(m.library_consolidation_keep_target({ target: target.name }));
  await act(async () => root.render(<div />));
  queryClient.clear();
});

test('the concrete private-reader envelope synchronously retires A → B → A and reader replacement', async () => {
  for (const change of ['viewer', 'reader', 'unmount']) {
    const queryClient = client();
    const source = {};
    queryClient.setQueryData(['assignment-reader'], source);
    let bound: ReturnType<typeof consolidationEnvelope> | undefined;
    function Binding() {
      const { origin } = usePrivateReportOrigin('source', 'en', () => 'source');
      bound = useMemo(() => {
        const enrolled = origin.capture('personal_library', 'reading_progress', 'library_label.assignment_list');
        return consolidationEnvelope(
          origin,
          () => enrolled() && queryClient.getQueryData(['assignment-reader']) === source,
          (notify) => queryClient.getQueryCache().subscribe(notify),
        );
      }, [origin]);
      return null;
    }
    await act(async () =>
      root.render(
        <LibraryQueryProvider client={queryClient}>
          <Binding />
        </LibraryQueryProvider>,
      ),
    );
    expect(bound!.capture('apply')).not.toBeNull();
    expect(bound!.capture('restore')).toBeNull();
    const visit = new ConsolidationVisit(
      new ConsolidationReview('source', 'target', [selected(0)]),
      bound!,
      () => {
        throw new Error('No dispatch');
      },
      () => {},
    );
    await act(async () => {
      if (change === 'viewer') {
        queryClient.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'other', csrfToken: 'other' });
        queryClient.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'owner', csrfToken: 'csrf' });
      } else if (change === 'reader') queryClient.setQueryData(['assignment-reader'], { changed: true });
      else flushSync(() => root.render(<div />));
      expect(visit.isRetired).toBe(true);
      expect(visit.review.total).toBe(0);
    });
    await act(async () => root.render(<div />));
    queryClient.clear();
  }
});

test('all eight locales retain outcome distinctions and interpolate review operands', () => {
  for (const locale of ['en', 'de', 'es', 'fr', 'ja', 'ko', 'zh-Hans', 'zh-Hant'] as const) {
    setLocale(locale, { reload: false });
    expect(m.library_consolidation_destination({ name: 'Exact target' })).toContain('Exact target');
    expect(m.library_consolidation_reviewed({ count: 4, total: 5 })).toContain('4');
    expect(m.library_consolidation_moved()).not.toBe(m.library_consolidation_source_retained());
    const added = m.library_consolidation_target_added({ target: target.name });
    const existing = m.library_consolidation_target_existing({ target: target.name });
    expect(added).toContain(target.name);
    expect(existing).toContain(target.name);
    expect(added).not.toBe(existing);
    expect(m.library_consolidation_source_not_removed({ source: label.name })).toContain(label.name);
    expect(m.library_consolidation_changed()).not.toBe(m.library_consolidation_capacity());
  }
  setLocale('en', { reload: false });
});
afterAll(async () => {
  await act(async () => root.unmount());
  releases.forEach((release) => release());
  mock.restore();
  restoreDomGlobals();
  await window.happyDOM.close();
});
