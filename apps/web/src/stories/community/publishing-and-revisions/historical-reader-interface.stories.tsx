import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fromPlainText } from '@rezics/document';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { PageAuthor } from '../../../identity/read';
import { m } from '../../../paraglide/messages.js';
import { openRevisionDetails } from '../post-details-interaction';
import { getLocale } from '../../../paraglide/runtime.js';
import { ExactRevisionView } from '../../../threads/exact-revision-view';
import { RevisionEntry } from '../../../threads/post-history';
import { exactRevisionHref } from '../../../threads/exact-revision-href';
import { threadLocation } from '../../../threads/thread-href';
import { exactRevisionViewports, identity, ready, selected } from './exact-revision/fixture';

// Constructed presentation examples only; no reader admission, cache or native response is manufactured.
const subjectReference = `source-${'immutable-reference-'.repeat(12)}`;
const questionReference = `question-${'original-citation-'.repeat(12)}`;
const ending = 'The last paragraph of this immutable document remains complete.';
const author = {
  id: selected.authorId,
  kind: 'actor',
  state: 'active',
  displayName: 'A reader with a complete historical name '.repeat(6).trim(),
  handle: 'historical_reader_'.repeat(8),
  automated: false,
  operatorId: null,
} satisfies PageAuthor;
const subjectLabel = 'A complete source title with a long descriptive label '.repeat(6).trim();
const subjects = [{ id: selected.subjectIds[0]!, label: subjectLabel, labels: {}, types: [], cover: null }];
const revision = {
  ...selected,
  subjectIds: [selected.subjectIds[0]!, subjectReference],
  voteCitation: { ...selected.voteCitation!, questionId: questionReference },
  body: fromPlainText(
    [
      ...Array.from(
        { length: 12 },
        (_, index) => `Historical paragraph ${index + 1}: ${'A complete reading. '.repeat(6)}`,
      ),
      'An unbroken document word: ' + 'original'.repeat(40),
      ending,
    ].join('\n\n'),
    'blocks',
  ),
};
const page = {
  ...ready,
  authors: { [author.id]: author },
  revision,
  thread: { ...ready.thread, differentHead: true },
};

async function readable(element: HTMLElement) {
  await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
}

async function usableControl(control: HTMLElement) {
  const bounds = control.getBoundingClientRect();
  await expect(bounds.height).toBeGreaterThanOrEqual(44);
  await expect(bounds.width).toBeGreaterThanOrEqual(44);
  await expect(getComputedStyle(control).whiteSpace).toBe('normal');
  await readable(control);
}

function HistoricalReaders({ direction = 'ltr' }: { direction?: 'ltr' | 'rtl' }) {
  return (
    <main dir={direction} className="mx-auto flex min-w-0 max-w-3xl flex-col gap-10 p-4 sm:p-8">
      <section aria-label="Repeated history entries">
        <h2 className="mb-4 text-xl font-semibold">{m.thread_history_heading()}</h2>
        <ol className="flex min-w-0 flex-col gap-5">
          {[1, 2].map((number) => (
            <RevisionEntry
              key={number}
              revision={revision}
              number={number}
              authors={page.authors}
              mentions={ready.mentions}
              documentMedia={ready.documentMedia}
              now={ready.now}
              subjects={subjects}
              currentVote={undefined}
              review
            />
          ))}
        </ol>
      </section>
      {[1, 2].map((number) => (
        <section key={number} aria-label={`Exact reader ${number}`}>
          <ExactRevisionView identity={identity} page={page} />
        </section>
      ))}
    </main>
  );
}

const meta = {
  title: 'Community/Publishing and Revisions/Historical Reader Interface',
  id: 'patterns-community-historical-reader-interface',
  component: HistoricalReaders,
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Constructed same-identity readers with long documents and references. Use phone390/desktop1280, locale and theme globals. Plays are authored, UNRUN; native disclosure, physical layout and accessibility acceptance remain separate.',
      },
    },
  },
} satisfies Meta<typeof HistoricalReaders>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SameImmutableRevision: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await readable(canvasElement.querySelector('main')!);
    const entries = canvasElement.querySelectorAll('section > ol > li > article');
    await expect(entries).toHaveLength(2);
    const headings = [...entries].map((entry) => entry.querySelector('h4')!);
    await expect(new Set(headings.map((heading) => heading.id)).size).toBe(2);
    for (const [index, entry] of [...entries].entries()) {
      await expect(entry).toHaveAttribute('aria-labelledby', headings[index]!.id);
      await expect(entry.querySelector('h4 a')).toHaveAttribute('href', exactRevisionHref(identity, getLocale()));
      await expect(within(entry as HTMLElement).getByText(ending)).toBeVisible();
      await expect(within(entry as HTMLElement).getByText(selected.licence, { exact: false })).toBeVisible();
      await expect(within(entry as HTMLElement).getByText(subjectLabel)).toBeVisible();
      await expect(within(entry as HTMLElement).getByText(author.displayName)).toBeVisible();
      await readable(entry as HTMLElement);
    }
    const readers = [
      canvas.getByRole('region', { name: 'Exact reader 1' }),
      canvas.getByRole('region', { name: 'Exact reader 2' }),
    ];
    const actions = (reader: HTMLElement) =>
      within(reader).getByRole('button', { name: m.thread_content_more_actions() });
    const trigger = actions(readers[0]!);
    for (const reader of readers) {
      await readable(reader);
      await expect(within(reader).queryByText(identity.revisionId, { exact: true })).toBeNull();
      await expect(within(reader).getByText(selected.licence, { exact: false })).toBeVisible();
      await expect(within(reader).getByRole('link', { name: m.exact_revision_back() })).toHaveAttribute(
        'href',
        threadLocation(getLocale(), page.thread, undefined, selected.id),
      );
    }
    // Reach the actual primitive through the keyboard; no controlled open state is supplied.
    const source = within(readers[0]!).getByRole('link', { name: m.exact_revision_back() });
    source.focus();
    const unfocusedRing = getComputedStyle(trigger).boxShadow;
    for (let step = 0; step < 20 && source.ownerDocument.activeElement !== trigger; step += 1) await userEvent.tab();
    await expect(trigger).toHaveFocus();
    await expect(trigger.matches(':focus-visible')).toBe(true);
    await waitFor(() => expect(getComputedStyle(trigger).boxShadow).not.toBe(unfocusedRing));
    const details = await openRevisionDetails(readers[0]!);
    await expect(details.getByText(shortenIdentifier(identity.postId), { exact: true })).toBeVisible();
    await expect(details.getByText(shortenIdentifier(identity.revisionId), { exact: true })).toBeVisible();
    await userEvent.click(details.getByText(m.discussion_provenance_details_heading()));
    const reference = shortenIdentifier(subjectReference);
    await expect(details.getByText(reference)).toBeVisible();
    await expect(details.getByText((text) => text.includes(shortenIdentifier(questionReference)))).toBeVisible();
    await readable(details.getByText(reference).closest<HTMLElement>('[role="dialog"]')!);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(actions(readers[0]!)).toHaveFocus());
    const second = await openRevisionDetails(readers[1]!);
    await expect(second.getByText(reference)).not.toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(actions(readers[1]!)).toHaveFocus());
    const reopened = await openRevisionDetails(readers[0]!);
    await expect(reopened.getByText(reference)).toBeVisible();
  },
};

export const RightToLeft: Story = { ...SameImmutableRevision, args: { direction: 'rtl' } };

const retry = fn();
export const LocalStates: Story = {
  render: () => (
    <main className="mx-auto flex min-w-0 max-w-3xl flex-col gap-10 p-4 sm:p-8">
      <ExactRevisionView identity={identity} page={{ state: 'loading' }} />
      <ExactRevisionView
        identity={identity}
        page={{ state: 'problem', status: 503, code: 'dependency_unavailable' }}
        onRetry={retry}
      />
      <ExactRevisionView identity={identity} page={{ state: 'unavailable', status: 404 }} />
    </main>
  ),
  play: async ({ canvasElement }) => {
    retry.mockClear();
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.exact_revision_loading())).toBeVisible();
    await expect(canvas.getByRole('alert')).toHaveTextContent(m.exact_revision_problem());
    await expect(canvas.getByText(m.exact_revision_unavailable())).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot="document-body"], img, picture')).toBeNull();
    const button = canvas.getByRole('button', { name: m.exact_revision_retry() });
    await usableControl(button);
    await userEvent.tab();
    await expect(button).toHaveFocus();
    await expect(button.matches(':focus-visible')).toBe(true);
    await userEvent.keyboard('{Enter}');
    await expect(retry).toHaveBeenCalledTimes(1);
  },
};
