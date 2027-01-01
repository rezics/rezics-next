import { useMemo, useRef, useState } from 'react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { OwnClassificationsWorkspace } from '../../../ratings/own-classifications/page';
import { OwnVotesDeparture, type OwnVotesDepartureControl } from '../../../ratings/own-votes/departure';
import type {
  OwnClassification,
  OwnClassificationsPage,
  OwnClassificationsState,
} from '../../../ratings/own-classifications/types';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { PageStory, pageReady } from '../../page';

const subjectId = '00000000-0000-8000-8000-000000000010';
const associationId = '00000000-0000-8000-8000-000000000011';
const targetId = '00000000-0000-8000-8000-000000000012';
const path = `/v1/subjects/${subjectId}/classification-associations/${associationId}/assessment`;
const available: OwnClassification = {
  state: 'available',
  subjectId,
  associationId,
  subject: {
    id: subjectId,
    type: 'schema:Book',
    label: 'The Left Hand of Darkness',
    href: `/v1/subjects/${subjectId}`,
  },
  target: { id: targetId, type: 'skos:Concept', label: 'Science fiction', href: `/v1/subjects/${targetId}` },
  association: {
    subjectId,
    associationId,
    targetId,
    slotId: associationId,
    contextId: PAGE_GLOBAL_CONTEXT,
    origin: 'global',
    property: 'schema:keywords',
    release: 'release',
    revision: 1,
    bindingHash: 'ab'.repeat(32),
    statementDigest: 'cd'.repeat(32),
    qualifiersDigest: 'ef'.repeat(32),
  },
  own: { assessment: 'support', falsePositive: true, revision: '1', pending: 'pending' },
  aggregate: { associationId, state: 'suppressed', pending: 'unknown' },
  actions: {
    state: 'editable',
    set: `${path}?expectedRevision=1`,
    clear: `${path}?expectedRevision=1`,
    readback: path,
  },
};
type Mode =
  | 'ready'
  | 'time-loop'
  | 'empty'
  | 'sparse'
  | 'withheld'
  | 'binding-mismatch'
  | 'read-only'
  | 'unavailable'
  | 'long'
  | 'uncertain'
  | 'selected'
  | 'first-twenty'
  | 'preparing'
  | 'withdraw-only'
  | 'identity-changed'
  | 'question-changed';
function occurrence(index: number): OwnClassification {
  const row = structuredClone(available);
  if (row.state !== 'available') return row;
  const id = index === 0 ? associationId : `00000000-0000-8000-8000-${String(index + 100).padStart(12, '0')}`;
  row.associationId = row.association.associationId = row.association.slotId = id;
  if (row.aggregate) row.aggregate.associationId = id;
  const exact = `/v1/subjects/${subjectId}/classification-associations/${id}/assessment`;
  row.actions = {
    state: 'editable',
    set: `${exact}?expectedRevision=1`,
    clear: `${exact}?expectedRevision=1`,
    readback: exact,
  };
  row.target.label =
    ['Science fiction', 'First contact', 'Political fiction', 'Anthropology'][index] ??
    `Speculative fiction · Reading group ${index + 1}`;
  return row;
}
function sample(mode: Mode): OwnClassificationsPage {
  let row = structuredClone(available);
  if (mode === 'ready') row.own.pending = 'current';
  if (mode === 'time-loop' && row.state === 'available') {
    // Independent example of keeping the flag on the second Time loop in Assess Tags.
    const book = '00000000-0000-4000-8000-000000000001';
    const concept = '00000000-0000-4000-8000-000000000101';
    const assignment = '00000000-0000-4000-8000-000000000201';
    row.subjectId = row.association.subjectId = row.subject.id = book;
    row.associationId = row.association.associationId = row.association.slotId = assignment;
    row.association.targetId = row.target.id = concept;
    row.association.property = 'schema:genre';
    row.association.release = 'storybook-release';
    row.subject.label = 'The Summer We Remember';
    row.target.label = 'Time loop';
    row.subject.href = `/v1/subjects/${book}`;
    row.target.href = `/v1/subjects/${concept}`;
    row.own.pending = 'current';
    if (row.aggregate) row.aggregate.associationId = assignment;
    const exact = `/v1/subjects/${book}/classification-associations/${assignment}/assessment`;
    row.actions = {
      state: 'editable',
      set: `${exact}?expectedRevision=1`,
      clear: `${exact}?expectedRevision=1`,
      readback: exact,
    };
  }
  if (mode === 'long' && row.state === 'available') {
    row.subject.label = 'A long disclosed title with several parts and a changing current destination · '.repeat(20);
    row.target.label = 'A carefully qualified classification concept · '.repeat(20);
  }
  if (mode === 'read-only') row.actions = { state: 'read-only', set: null, clear: null, readback: path };
  if (mode === 'withdraw-only')
    row.actions = { state: 'withdraw-only', set: null, clear: `${path}?expectedRevision=1`, readback: null };
  if (mode === 'identity-changed' && row.state === 'available') {
    row.subject.label = 'Current subject identity after replacement';
    row.association.revision = 2;
  }
  if (mode === 'question-changed' && row.state === 'available') {
    row.target.label = 'Current classification concept after question revision';
    row.association.revision = 2;
  }
  if (mode === 'withheld' || mode === 'binding-mismatch')
    row = {
      ...row,
      state: 'withheld',
      subject: null,
      target: null,
      association: null,
      aggregate: null,
      own: { ...row.own, pending: 'unknown' },
      actions: {
        state: mode === 'withheld' ? 'withdraw-only' : 'withheld',
        set: null,
        readback: null,
        clear: mode === 'withheld' ? `${path}?expectedRevision=1` : null,
      },
    };
  const items = mode === 'empty' || mode === 'sparse' ? [] : [row];
  if (mode === 'first-twenty' || mode === 'selected') {
    items.splice(
      0,
      items.length,
      ...Array.from({ length: mode === 'selected' ? 21 : 20 }, (_, index) => occurrence(index)),
    );
    if (mode === 'selected') items.splice(7, 0, items.pop()!);
  }
  return {
    viewer: { accountId: subjectId },
    inventory: { kind: 'current-retained', complete: false, generation: '1', cleanup: 'settled' },
    items,
    traversal: mode === 'sparse' ? 'more' : 'complete',
    next: mode === 'sparse' ? 'opaque raw continuation' : null,
  };
}
function StoryScreen({ mode }: { mode: Mode }) {
  const refreshed = useRef<OwnClassificationsPage | null>(null);
  const [page, replace] = useState(() => sample(mode));
  const [cursor, setCursor] = useState<string | null>(null);
  const [state, setState] = useState<OwnClassificationsState>(
    mode === 'unavailable' ? 'unavailable' : mode === 'preparing' ? 'preparing' : 'ready',
  );
  const departure = useRef<OwnVotesDepartureControl | null>(null);
  const frontier = {
    cursor,
    selected: mode === 'selected' ? { subjectId, associationId: occurrence(20).associationId } : null,
  };
  return (
    <OwnClassificationsWorkspace
      state={state}
      page={page}
      frontier={frontier}
      locale={getLocale()}
      isCurrent={() => true}
      onRetry={async () => {
        replace(refreshed.current ?? sample('sparse'));
        setState('ready');
      }}
      onNext={(next) => {
        setCursor(next.cursor);
        replace(sample(next.cursor ? 'ready' : 'sparse'));
      }}
      commands={{
        confirmMovement: {
          get current() {
            return departure.current?.confirm ?? null;
          },
        },
        departure: (dirty, locked, current, retire) => (
          <OwnVotesDeparture
            owner={page}
            dirty={dirty}
            locked={locked}
            isCurrent={current}
            onLeave={retire}
            confirmMovement={departure}
          />
        ),
        read: {
          state: 'ready',
          page,
          frontier,
          subject: subjectId,
          locale: getLocale(),
          source: 'content.classification-ballot-own-page.v1',
          credential: 'ab'.repeat(32),
          observation: 'cd'.repeat(32),
        },
        csrfToken: () => 'story-csrf',
        send: async (intent) => {
          if (mode === 'uncertain') return { kind: 'uncertain' };
          const next = structuredClone(page);
          if (intent.method === 'DELETE')
            next.items = next.items.filter(
              (item) => item.associationId !== intent.associationId || item.subjectId !== intent.subjectId,
            );
          else {
            const item = next.items.find(
              (item) => item.associationId === intent.associationId && item.subjectId === intent.subjectId,
            );
            if (item && intent.body) {
              const revision = String(Number(item.own.revision) + 1);
              item.own = { ...item.own, ...intent.body, revision };
              if (mode === 'time-loop' && intent.readback) {
                const change = `${intent.readback}?expectedRevision=${revision}`;
                item.actions = { state: 'editable', set: change, clear: change, readback: intent.readback };
              } else {
                item.actions = { state: 'read-only', set: null, clear: null, readback: intent.readback };
              }
            }
          }
          refreshed.current = next;
          return { kind: 'acknowledged' };
        },
        review: async () => ({
          kind: 'current',
          own: {
            associationId,
            hasBallot: false,
            assessment: null,
            falsePositive: false,
            revision: '2',
            pending: true,
          },
        }),
      }}
    />
  );
}
function Story({ mode }: { mode: Mode }) {
  const locale = getLocale();
  const router = useMemo(
    () =>
      createRouter({
        routeTree: createRootRoute({
          component: () => (
            <main>
              <StoryScreen key={locale} mode={mode} />
            </main>
          ),
        }),
        history: createMemoryHistory({ initialEntries: ['/'] }),
      }),
    [mode, locale],
  );
  return <RouterProvider router={router} />;
}
const meta = {
  title: 'Library/Labels/My Classification Assessments',
  id: 'pages-library-my-classification-assessments',
  component: Story,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Recorded native response shapes presented with a supplied command adapter. The examples show returned states; the Kernel journey separately exercises current Access and native writes.',
      },
    },
  },
} satisfies Meta<typeof Story>;
export default meta;
type StoryType = StoryObj<typeof meta>;
export const Ready: StoryType = {
  args: { mode: 'time-loop' },
  parameters: {
    docs: {
      description: {
        story:
          'A separate example of a saved vote on the narrative structure in The Summer We Remember. Changes in the work story stay in that story.',
      },
    },
  },
};
export const InspectReferences: StoryType = {
  args: { mode: 'ready' },
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const opener = await canvas.findByRole('button', { name: m.subject_classification_assessment_inspect() });
    const subject = canvas.getByRole('link', { name: 'The Left Hand of Darkness' });
    await expect(subject).toHaveAttribute('href', expect.stringContaining(`/subjects/${subjectId}/`));
    await expect(subject.getAttribute('href')).not.toContain('darkness');
    const title = 'The Left Hand of Darkness · Science fiction';
    const heading = canvas.getByRole('heading', { level: 2, name: title });
    await expect(heading).toContainElement(subject);
    const concept = within(heading).getByRole('link', { name: 'Science fiction' });
    await expect(concept).toBeVisible();
    await expect(concept).toHaveAttribute('href', expect.stringContaining(`/subjects/${targetId}/`));
    await expect(concept.getAttribute('href')).not.toContain('fiction');
    await expect(opener).toHaveAccessibleDescription(title);
    await userEvent.click(opener);
    const region = canvas.getByRole('region');
    await expect(region).toHaveAccessibleName(title);
    await expect(region).toHaveAttribute('aria-labelledby', heading.id);
    const definition = within(region).getByRole('link', { name: m.subject_classification_meaning() });
    await expect(definition).toHaveAttribute('href', concept.getAttribute('href') + '/concepts');
    const details = within(region).getByText(m.own_classifications_technical()).closest('summary')!;
    await expect(details.closest('details')).toHaveProperty('open', false);
    await userEvent.click(details);
    await expect(details.closest('details')).toHaveProperty('open', true);
    await expect(within(region).getByText(m.own_classifications_snapshot_current())).toBeVisible();
    for (const value of [subjectId, associationId, targetId, 'ab'.repeat(32)]) {
      await expect(within(region).getAllByText(value)[0]!.closest('button')).toBeVisible();
    }
    await expect(within(region).queryByText('bindingHash')).toBeNull();
    await expect(canvas.getByRole('button', { name: m.subject_classification_assessment_withdraw() })).toBeVisible();
  },
};
export const InvalidSelection: StoryType = {
  args: { mode: 'ready' },
  render: () => (
    <PageStory visitor="Signed In" path={`/library/classification-assessments?selectedSubjectId=${subjectId}`} />
  ),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(canvasElement).getByRole('main');
    const view = within(main);
    await expect(await view.findByText(m.own_classifications_invalid())).toBeVisible();
    await expect(view.getByRole('link', { name: m.library_collections_first_page() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/classification-assessments`,
    );
    await expect(main.querySelector('ol, fieldset, a[href*="/subjects/"]')).toBeNull();
  },
};
export const Empty: StoryType = { args: { mode: 'empty' } };
export const Sparse: StoryType = { args: { mode: 'sparse' } };
export const Withheld: StoryType = { args: { mode: 'withheld' } };
export const BindingMismatch: StoryType = { args: { mode: 'binding-mismatch' } };
export const ReadOnly: StoryType = { args: { mode: 'read-only' } };
export const RevokedSet: StoryType = { args: { mode: 'withdraw-only' } };
export const IdentityChanged: StoryType = { args: { mode: 'identity-changed' } };
export const QuestionChanged: StoryType = { args: { mode: 'question-changed' } };
export const Unavailable: StoryType = { args: { mode: 'unavailable' } };
export const LongLocalized: StoryType = { args: { mode: 'long' } };

export const InterruptedChange: StoryType = {
  args: { mode: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.subject_classification_assessment_inspect() }));
    await userEvent.click(canvas.getByRole('radio', { name: m.subject_classification_assessment_oppose() }));
    await userEvent.click(canvas.getByRole('checkbox'));
    await userEvent.click(canvas.getByRole('button', { name: m.subject_classification_assessment_change() }));
    await expect(await canvas.findByText(m.subject_classification_assessment_uncertain())).toBeVisible();
    await expect(canvasElement.querySelector('[data-assessment="loaded"]')).toHaveTextContent(
      m.subject_classification_assessment_support(),
    );
    const request = canvasElement.querySelector('[data-assessment="request"]');
    await expect(request).toHaveTextContent(m.subject_classification_assessment_oppose());
    await expect(request).toHaveTextContent(m.subject_classification_assessment_no_flag());
    await userEvent.click(canvas.getByRole('button', { name: m.own_classifications_readback() }));
    await expect(await canvas.findByText(m.own_classifications_readback_separate())).toBeVisible();
    await expect(canvasElement.querySelector('[data-assessment="latest"]')).toHaveTextContent(
      m.subject_classification_assessment_absent(),
    );
    await expect(canvas.getByText(m.own_classifications_snapshot_pending())).toBeVisible();
    await expect(canvas.queryByText(m.subject_classification_assessment_pending())).toBeNull();
    await expect(canvas.queryByRole('radiogroup')).toBeNull();
  },
};

export const UncertainWithdrawal: StoryType = {
  args: { mode: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.subject_classification_assessment_inspect() }));
    await userEvent.click(canvas.getByRole('button', { name: m.subject_classification_assessment_withdraw() }));
    await userEvent.click(canvas.getByRole('button', { name: m.subject_classification_assessment_confirm() }));
    await expect(canvas.getByText(m.subject_classification_assessment_uncertain())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.own_classifications_readback() }));
    await expect(canvas.getByText(m.own_classifications_readback_separate())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.subject_classification_assessment_retry() })).toBeEnabled();
  },
};

export const WithheldClearRequiresPreparation: StoryType = {
  args: { mode: 'withheld' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.subject_classification_assessment_inspect() }));
    await expect(canvas.getByRole('heading', { name: m.own_classifications_withheld() })).toBeVisible();
    await expect(canvas.getByText(m.own_classifications_snapshot_unknown())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.subject_classification_assessment_withdraw() })).toBeVisible();
  },
};
export const LongTitleKeyboardInspection: StoryType = {
  args: { mode: 'long' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const inspect = canvas.getByRole('button', { name: m.subject_classification_assessment_inspect() });
    inspect.focus();
    await userEvent.keyboard('{Enter}');
    await expect(inspect).toHaveAttribute('aria-expanded', 'true');
    await expect(inspect).toHaveFocus();
    await expect(canvas.getByRole('status')).toHaveTextContent(m.own_classifications_coverage());
    await expect(canvas.getByRole('heading', { name: /A long disclosed title/ })).toBeVisible();
    const row = canvas.getByRole('listitem');
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
  },
};
export const KeyboardAssessmentChange: StoryType = {
  args: { mode: 'ready' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const inspect = canvas.getByRole('button', { name: m.subject_classification_assessment_inspect() });
    inspect.focus();
    await userEvent.keyboard('{Enter}');
    canvas.getByRole('radio', { name: m.subject_classification_assessment_support() }).focus();
    await userEvent.keyboard('{ArrowRight}');
    await expect(canvas.getByRole('radio', { name: m.subject_classification_assessment_oppose() })).toBeChecked();
    await expect(canvasElement.querySelector('[data-assessment="draft"]')).toHaveTextContent(
      m.subject_classification_assessment_own_lie(),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.subject_classification_assessment_change() }));
    await expect(await canvas.findByText(m.subject_classification_assessment_saved())).toBeVisible();
    await expect(canvas.getByText(m.own_classifications_acknowledged())).toBeVisible();
    await expect(canvas.getByText(m.subject_classification_assessment_request())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.own_classifications_refresh() })).toBeNull();
    await expect(canvas.queryByRole('radiogroup')).toBeNull();
  },
};
export const SelectedOffPage: StoryType = { args: { mode: 'selected' } };
export const LocateSelection: StoryType = {
  ...SelectedOffPage,
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.own_classifications_jump() }));
    const selected = canvas.getByRole('button', { name: m.own_classifications_close() });
    await expect(selected).toHaveFocus();
    await expect(selected).toHaveAccessibleDescription(/Reading group 21$/);
  },
};
export const FirstOfTwenty: StoryType = {
  args: { mode: 'first-twenty' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const inspect = canvas.getAllByRole('button', { name: m.subject_classification_assessment_inspect() })[0]!;
    inspect.focus();
    await userEvent.keyboard('{Enter}');
    await expect(inspect).toHaveFocus();
    await expect(inspect).toHaveAccessibleName(m.own_classifications_close());
    await userEvent.tab();
    await expect(canvas.getByRole('radio', { checked: true })).toHaveFocus();
    await expect(canvas.getByRole('region').parentElement).toBe(canvas.getAllByRole('listitem')[0]);
  },
};
export const ProtectedClose: StoryType = {
  args: { mode: 'ready' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole('button', { name: m.subject_classification_assessment_inspect() }));
    const draft = canvas.getByRole('checkbox');
    await userEvent.click(draft);
    await userEvent.click(canvas.getByRole('button', { name: m.own_classifications_close() }));
    await expect(body.getByRole('alertdialog')).toBeVisible();
    await userEvent.click(body.getByRole('button', { name: m.library_my_ratings_stay() }));
    await expect(draft).not.toBeChecked();
    await expect(canvas.getByRole('button', { name: m.own_classifications_close() })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(body.getByRole('alertdialog')).toBeVisible();
  },
};
export const Preparing: StoryType = { args: { mode: 'preparing' } };
