import { prepareHistoryRecording } from '../../../kernel/fake/subject-history-visit';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useMemo } from 'react';
import { SubjectChanges, SubjectChangesPage } from '../../../features/catalogue/subject-changes-page';
import type { ChangeSummary } from '../../../features/catalogue/subject-changes';
import { catalogueChangesFixture, type ChangesScenario } from '../../../kernel/fake/catalogue-changes';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { pagePaths, PatternStory, PageStory } from '../../page';
import { AppShell } from '../../../shell/shell';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { pageText } from '../../../features/pages/shared';
import { sourceDefinitions } from '../../../kernel/fake/catalogue-sources';
import { languageName } from '../../../subject/language';
import { subjectHref } from '../../../subject/subject-href';

const explanations: Partial<Record<number, ChangeSummary>> = {
  2: {
    kind: 'terms',
    fields: [
      { field: 'labels', languages: ['fr'] },
      { field: 'descriptions', languages: ['en'] },
    ],
  },
  4: {
    kind: 'decision',
    decision: 'accept',
    head: 1,
    candidate: '00000000-0000-8000-8000-000000000004',
    property: 'schema:datePublished',
    context: '00000000-0000-8000-8000-000000000007',
    reading: { decision: { head: 2, verdict: 'reject', revision: 6 }, selected: false, rank: null },
  },
  5: {
    kind: 'candidate',
    candidate: '00000000-0000-8000-8000-000000000005',
    context: '00000000-0000-8000-8000-000000000000',
    reading: { decision: null, selected: false, rank: null },
    property: 'schema:datePublished',
  },
};

/** Isolated presentation samples use the delivered terms field/language structure, without native proof. */
function ChangesStory({
  scenario = 'ready',
  limited = false,
  detailLoading = false,
  timeline = false,
  revision,
}: {
  scenario?: ChangesScenario;
  limited?: boolean;
  detailLoading?: boolean;
  timeline?: boolean;
  revision?: number;
}) {
  const locale = getLocale();
  const fixture = useMemo(
    () =>
      catalogueChangesFixture(scenario, locale, async (_client, input) =>
        detailLoading
          ? new Promise(() => {})
          : {
              kind: 'ready',
              detail: {
                id: input.id,
                revision: input.revision,
                ...(!limited && (input.revision === 4 || input.revision === 5)
                  ? { propertyLabel: pageText(sourceDefinitions.properties['schema:datePublished']?.labels, locale) }
                  : {}),
                summary: limited ? { kind: 'limited' } : (explanations[input.revision] ?? { kind: 'limited' }),
              },
            },
      ),
    [scenario, locale, limited, detailLoading],
  );
  const transport = useMemo(
    () => ({
      ...fixture.transport,
      list: async (...args: Parameters<typeof fixture.transport.list>) => {
        const result = await fixture.transport.list(...args);
        if (result.kind !== 'ready') fixture.recover();
        // Supply a mixed final window after the fixture's empty continuation.
        if (timeline && result.kind === 'ready' && result.page.next === null && result.page.revisions.length) {
          return {
            ...result,
            page: {
              ...result.page,
              revisions: [{ revision: 3, kind: 'reject' }, ...result.page.revisions, { revision: 1, kind: 'adopt' }],
            },
          };
        }
        return result;
      },
      detail: async (...args: Parameters<typeof fixture.transport.detail>) => {
        const result = await fixture.transport.detail(...args);
        fixture.recover();
        return result;
      },
    }),
    [fixture, timeline],
  );
  const path = `${pagePaths.subject}/changes${revision === undefined ? '' : `?revision=${revision}`}`;
  return (
    <PatternStory key={path} path={path} visitor="Signed Out">
      <AppShell>
        <SubjectChanges
          key={`${locale}:${scenario}:${limited}:${detailLoading}:${timeline}`}
          locale={locale}
          guest
          transport={transport}
          currentHref={`/${locale}/subjects/${fixture.id}`}
          {...(revision === undefined ? {} : { exact: { id: fixture.id, revision } })}
        />
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Changes and Corrections/Changes',
  id: 'pages-catalogue-changes',
  component: ChangesStory,
  parameters: { layout: 'fullscreen' },
  render: (args) => (
    <ChangesStory key={`${getLocale()}:${args.scenario}:${args.limited}:${args.detailLoading}`} {...args} />
  ),
} satisfies Meta<typeof ChangesStory>;
export default meta;
type Story = StoryObj<typeof meta>;
const select = async (canvasElement: HTMLElement, revision: number) => {
  const canvas = within(canvasElement);
  await userEvent.click(
    await canvas.findByRole('button', { name: new RegExp(m.changes_revision({ revision: String(revision) })) }),
  );
  return canvas;
};
function prepareHistory(replaced = false, recovery = false) {
  const releaseRequests = prepareStoryServerRequests();
  const releaseHistory = prepareHistoryRecording(replaced, recovery);
  return () => {
    releaseHistory();
    releaseRequests();
  };
}
const replacedHistory = () => prepareHistory(true);
const recoveringHistory = () => prepareHistory(false, true);
function historyRoute(path: string, prepareFixture = prepareHistory) {
  return (
    <PageStory
      path={pagePaths.subject + path}
      visitor="Signed Out"
      prepareFixture={prepareFixture}
      previewNewTabs
      prepareSessionOnEntry
    />
  );
}
export const FromWork: Story = { render: () => historyRoute('') };
export const FromWorkRecovery: Story = { render: () => historyRoute('', recoveringHistory) };
export const Revisions: Story = { render: () => historyRoute('/changes') };
export const Proposal: Story = {
  render: () => historyRoute('/changes?revision=23'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.changes_proposal_live())).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.value_why() })).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.changes_proposal_accepted({ revision: '24' }) })).toHaveAttribute(
      'href',
      expect.stringContaining('revision=24'),
    );
  },
};
export const ReplacedProposal: Story = {
  name: 'Same date from a different statement',
  render: () => historyRoute('/changes?revision=23', replacedHistory),
};
export const FilterLoadedHistory: Story = {
  tags: ['!dev', 'interaction'],
  args: { timeline: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const region = await canvas.findByRole('region', { name: m.changes_revisions() });
    const history = within(region);
    const controls = within(history.getByRole('toolbar', { name: m.wikitimeline_filter() }));
    const adoptions = controls.getByRole('button', { name: m.changes_adoptions_only() });
    const proposals = controls.getByRole('button', { name: m.wikitimeline_proposals() });
    const reviews = controls.getByRole('button', { name: m.wikitimeline_reviews() });
    const more = () => history.getByRole('button', { name: m.changes_more() });
    const selected = m.changes_revision({ revision: '5' });
    const forward = region.matches(':dir(rtl)') ? '{ArrowLeft}' : '{ArrowRight}';
    adoptions.focus();
    await userEvent.keyboard(forward);
    expect(proposals).toHaveFocus();
    await userEvent.keyboard(' ');
    expect(proposals).toHaveAttribute('aria-pressed', 'true');
    expect(history.getAllByRole('listitem')).toHaveLength(1);
    const proposal = history.getByRole('button', { name: (name: string) => name.includes(selected) });
    proposal.focus();
    await userEvent.keyboard('{Enter}');
    expect(await history.findByText(m.candidate_unresolved())).toBeVisible();
    expect(history.getByRole('heading', { name: selected })).toHaveFocus();

    await userEvent.click(adoptions);
    expect(history.queryByRole('region', { name: selected })).toBeNull();
    expect(history.getByText(m.changes_adoptions_empty_page())).toBeVisible();
    expect(history.queryByText(m.changes_empty())).toBeNull();
    more().focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(region.querySelector('[data-changes-focus="batch"]')).toHaveFocus());
    expect(history.queryByRole('listitem')).toBeNull();
    expect(more()).toBeEnabled();

    await userEvent.click(reviews);
    expect(adoptions).toHaveAttribute('aria-pressed', 'false');
    expect(history.getByText(m.changes_acceptance())).toBeVisible();
    more().focus();
    await userEvent.keyboard('{Enter}');
    const rejection = await history.findByText(m.changes_rejection());
    expect(rejection.closest('li')?.querySelector('[data-changes-focus="batch"]')).toHaveFocus();
    expect(history.getAllByRole('listitem')).toHaveLength(2);
    expect(history.queryByRole('button', { name: m.changes_more() })).toBeNull();
    await userEvent.click(adoptions);
    expect(history.getAllByRole('listitem')).toHaveLength(1);
    expect(history.getByText(m.changes_adoption())).toBeVisible();
    history.getByRole('button', { name: m.wikitimeline_reset() }).focus();
    await userEvent.keyboard('{Enter}');
    expect(adoptions).toHaveFocus();
    expect(history.getAllByRole('listitem')).toHaveLength(5);
    expect(history.getByRole('region', { name: selected })).toBeVisible();
    expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth + 1);
  },
};
export const ContinueAndExplain: Story = {
  tags: ['!dev', 'interaction'],
  parameters: {
    docs: {
      description: {
        story:
          'UNRUN: actual Changes continuation, revision selection and current-reading link target/text geometry at phone390. Browser, visual and native verification are deferred. The same story supports desktop1280 through the viewport global.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const revisions = within(await canvas.findByRole('region', { name: m.changes_revisions() }));
    const document = canvasElement.ownerDocument;
    const page = canvas.getByRole('article');
    const minimum = document.defaultView!.matchMedia('(max-width: 767px), (pointer: coarse)').matches ? 44 : 32;
    const contained = (element: HTMLElement) => {
      const bounds = element.getBoundingClientRect();
      const pageBounds = page.getBoundingClientRect();
      expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
      expect(bounds.left).toBeGreaterThanOrEqual(Math.max(0, pageBounds.left) - 1);
      expect(bounds.right).toBeLessThanOrEqual(Math.min(document.documentElement.clientWidth, pageBounds.right) + 1);
    };
    const targets = () => {
      contained(page);
      for (const target of [
        ...revisions.getAllByRole('button'),
        ...revisions.queryAllByRole('link'),
        canvas.getByRole('link', { name: m.changes_current() }),
      ]) {
        contained(target);
        const bounds = target.getBoundingClientRect();
        expect(bounds.height).toBeGreaterThanOrEqual(minimum);
        expect(bounds.width).toBeGreaterThanOrEqual(44);
        const text = document.createTreeWalker(target, 4 /* SHOW_TEXT */);
        while (text.nextNode()) {
          if (!text.currentNode.textContent?.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(text.currentNode);
          for (const line of range.getClientRects()) {
            expect(line.left).toBeGreaterThanOrEqual(bounds.left - 1);
            expect(line.right).toBeLessThanOrEqual(bounds.right + 1);
            expect(line.top).toBeGreaterThanOrEqual(bounds.top - 1);
            expect(line.bottom).toBeLessThanOrEqual(bounds.bottom + 1);
          }
        }
      }
    };
    targets();
    await userEvent.click(await revisions.findByRole('button', { name: m.changes_more() }));
    await waitFor(() => expect(revisions.getByRole('button', { name: m.changes_more() })).toBeEnabled());
    expect(revisions.getAllByRole('listitem')).toHaveLength(2);
    expect(revisions.getByText(m.changes_proposal())).toBeTruthy();
    expect(revisions.getByText(m.changes_acceptance())).toBeTruthy();
    targets();
    await userEvent.click(await revisions.findByRole('button', { name: m.changes_more() }));
    const revision = await revisions.findByRole('button', {
      name: new RegExp(m.changes_revision({ revision: '2' })),
    });
    expect(within(revision).getByText(m.changes_terms_kind())).toBeTruthy();
    expect(within(revision).queryByText(m.changes_adoption())).toBeNull();
    expect(revisions.getAllByRole('listitem')).toHaveLength(3);
    expect(revisions.queryByRole('button', { name: m.changes_more() })).toBeNull();
    targets();
    await userEvent.click(revision);
    const detail = within(await canvas.findByRole('region', { name: m.changes_revision({ revision: '2' }) }));
    expect(await detail.findByText(m.changes_terms())).toBeTruthy();
    expect(revision).toHaveAttribute('aria-pressed', 'true');
    const fields = within(detail.getByLabelText(m.changes_fields()));
    expect(within(fields.getByText(m.changes_name()).parentElement!).getByRole('definition')).toHaveTextContent(
      languageName('fr', getLocale())!,
    );
    expect(within(fields.getByText(m.changes_description()).parentElement!).getByRole('definition')).toHaveTextContent(
      languageName('en', getLocale())!,
    );
    expect(detail.getByText(m.changes_current_notice())).toBeTruthy();
    expect(detail.getByText(m.rwdecisionpath_current())).toBeVisible();
    const current = canvas.getByRole('link', { name: m.changes_current() }).getAttribute('href');
    expect(current).toContain('/subjects/');
    const permalink = revisions.getByRole('link', { name: m.rwhistref_link({ revision: '2' }) });
    expect(permalink).toHaveAttribute('href', `${current}/changes?revision=2`);
    expect(revision.closest('li')).toContainElement(permalink);
    contained(permalink);
    const panel = canvas.getByRole('region', { name: m.changes_revision({ revision: '2' }) });
    contained(panel);
    expect(revision.closest('li')).toContainElement(panel);
    expect(revision).toHaveAttribute('aria-controls', panel.id);
    targets();
    const filter = revisions.getByRole('button', { name: m.changes_adoptions_only() });
    await userEvent.click(filter);
    expect(revisions.getByText(m.changes_adoptions_empty_page())).toBeVisible();
    expect(revisions.queryByRole('region', { name: m.changes_revision({ revision: '2' }) })).toBeNull();
    expect(revisions.queryByRole('link', { name: m.rwhistref_link({ revision: '2' }) })).toBeNull();
    await userEvent.click(filter);
    expect(revisions.getByRole('region', { name: m.changes_revision({ revision: '2' }) })).toBeVisible();
  },
};
export const LinkedRevision: Story = {
  args: { revision: 2 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const linked = await canvas.findByRole('region', { name: m.changes_revision({ revision: '2' }) });
    expect(await within(linked).findByText(m.changes_terms())).toBeVisible();
    expect(within(linked).getByText(m.changes_current_notice())).toBeVisible();
    const current = canvas.getByRole('link', { name: m.changes_current() });
    const back = canvas.getByRole('link', { name: m.changes_return_to_changes() });
    expect(back).toHaveAttribute('href', `${current.getAttribute('href')}/changes`);
    current.focus();
    await userEvent.tab();
    expect(back).toHaveFocus();
    expect(canvas.queryByRole('button', { name: m.changes_more() })).toBeNull();
    expect(canvas.queryByRole('region', { name: m.changes_revisions() })).toBeNull();
    expect(linked.scrollWidth).toBeLessThanOrEqual(linked.clientWidth + 1);
  },
};
export const LinkedRevisionRetry: Story = {
  args: { revision: 2, scenario: 'detail-retry' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const retry = await canvas.findByRole('button', { name: m.changes_retry_detail() });
    expect(canvas.getByRole('alert')).toHaveTextContent(m.changes_detail_unavailable());
    expect(canvas.queryByText(m.changes_terms())).toBeNull();
    retry.focus();
    await userEvent.keyboard('{Enter}');
    expect(await canvas.findByText(m.changes_terms())).toBeVisible();
    expect(canvas.getByRole('heading', { name: m.changes_revision({ revision: '2' }) })).toHaveFocus();
  },
};
export const PendingProposal: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await select(canvasElement, 5);
    expect(await canvas.findByText(m.candidate_unresolved())).toBeTruthy();
    expect(canvas.getByText(m.candidate_current())).toBeVisible();
    expect(canvas.getByText(m.changes_proposed_missing())).toBeVisible();
    expect(canvas.getByRole('link', { name: m.changes_review_current() })).toHaveAttribute(
      'href',
      expect.stringContaining('revision%3D5'),
    );
  },
};
export const ContextDecision: Story = {
  name: 'Acceptance later reversed',
  play: async ({ canvasElement }) => {
    const canvas = await select(canvasElement, 4);
    await expect(await canvas.findByText(m.changes_accepted_detail())).toBeVisible();
    const current = within(canvas.getByRole('region', { name: m.changes_current() }));
    await expect(current.getByText(m.changes_proposal_rejected({ revision: '6' }))).toBeVisible();
    await expect(current.getByText(m.value_not_selected())).toBeVisible();
    const overview = canvas.getByRole('link', { name: m.changes_current() }).getAttribute('href')!;
    const detail = within(canvas.getByRole('region', { name: m.changes_revision({ revision: '4' }) }));
    const sources = detail.getByRole('link', { name: m.subject_sources() });
    const discussion = detail.getByRole('link', { name: m.subject_discussion() });
    await expect(sources).toHaveAttribute('href', encodeURI(`${overview}/sources`));
    await expect(discussion).toHaveAttribute('href', encodeURI(`${overview}/discussion`));
    await expect(sources).toHaveAccessibleDescription(m.rwdecisionpath_context());
    await expect(discussion).toHaveAccessibleDescription(m.rwdecisionpath_context());
    sources.focus();
    await userEvent.tab();
    await expect(discussion).toHaveFocus();
  },
};
export const SwitchRevision: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = await select(canvasElement, 4);
    await canvas.findByText(m.rwdecisionpath_context());
    await userEvent.click(canvas.getByRole('button', { name: new RegExp(m.changes_revision({ revision: '5' })) }));
    await expect(await canvas.findByText(m.candidate_unresolved())).toBeVisible();
    await expect(canvas.queryByText(m.rwdecisionpath_context())).toBeNull();
  },
};
export const LimitedSafeDetail: Story = {
  args: { limited: true },
  play: async ({ canvasElement }) => {
    const canvas = await select(canvasElement, 5);
    expect(await canvas.findByText(m.changes_limited())).toBeTruthy();
  },
};
export const Loading: Story = { args: { scenario: 'loading' } };
export const Empty: Story = { args: { scenario: 'empty' } };
export const Denied: Story = { args: { scenario: 'denied' } };
export const Invalid: Story = { args: { scenario: 'invalid' } };
export const Conflict: Story = { args: { scenario: 'conflict' } };
export const Concealed: Story = { args: { scenario: 'missing' } };
export const UnavailableRetry: Story = {
  args: { scenario: 'unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.changes_retry() }));
    expect(await canvas.findByRole('heading', { name: m.changes_revisions() })).toBeTruthy();
  },
};
export const DetailUnavailable: Story = {
  name: 'Retry a revision explanation',
  args: { scenario: 'detail-retry' },
  play: async ({ canvasElement }) => {
    await select(canvasElement, 5);
  },
};
export const DetailRetry: Story = {
  tags: ['!dev', 'interaction'],
  args: { scenario: 'detail-retry' },
  play: async ({ canvasElement }) => {
    const canvas = await select(canvasElement, 5);
    await userEvent.click(await canvas.findByRole('button', { name: m.changes_retry_detail() }));
    expect(await canvas.findByText(m.candidate_unresolved())).toBeTruthy();
  },
};

export const DetailLoading: Story = {
  args: { detailLoading: true },
  play: async ({ canvasElement }) => {
    const canvas = await select(canvasElement, 5);
    expect(await canvas.findByText(m.changes_detail_loading())).toBeTruthy();
  },
};

/** Supplied presentation data only; this does not replace the native fixture's unavailable detail. */
export const CurrentReading: Story = {
  name: 'Selected proposal without a public value',
  render: () => {
    const locale = getLocale();
    const { id, read } = catalogueChangesFixture();
    const title = pageText(read.subject.labels, locale);
    return (
      <PatternStory path="/" visitor="Signed Out">
        <AppShell>
          <SubjectChangesPage
            locale={locale}
            state={{
              page: {
                id,
                title,
                typeLabel: pageText(sourceDefinitions.types[read.subject.type]?.labels, locale),
                href: subjectHref({ id, label: title.text }, locale).href,
                revisions: [{ revision: 5, kind: 'propose' }],
                next: null,
              },
              selected: 5,
              detail: {
                kind: 'ready',
                detail: {
                  id,
                  revision: 5,
                  propertyLabel: pageText(sourceDefinitions.properties['schema:datePublished']?.labels, locale),
                  summary: {
                    kind: 'candidate',
                    candidate: '00000000-0000-8000-8000-000000000005',
                    property: 'schema:datePublished',
                    context: read.subject.context,
                    reading: {
                      decision: { head: 8, verdict: 'accept', revision: 6 },
                      selected: true,
                      rank: 'preferred',
                    },
                  },
                },
              },
            }}
          />
        </AppShell>
      </PatternStory>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const current = within(await canvas.findByRole('region', { name: m.changes_current() }));
    await expect(current.getByText(m.changes_proposal_accepted({ revision: '6' }))).toBeVisible();
    await expect(current.getByText(m.changes_proposal_selected())).toBeVisible();
    await expect(current.getByText(new RegExp(m.candidate_rank_preferred()))).toBeVisible();
    expect(canvas.queryByText(m.changes_current_notice())).toBeNull();
    const history = within(canvas.getByRole('region', { name: m.changes_revisions() }));
    await userEvent.click(history.getByRole('button', { name: m.wikitimeline_reviews() }));
    expect(history.getByText(m.wikitimeline_empty())).toBeVisible();
    expect(history.queryByText(m.changes_empty())).toBeNull();
    expect(history.queryByRole('region', { name: m.changes_current() })).toBeNull();
    await userEvent.click(history.getByRole('button', { name: m.wikitimeline_proposals() }));
    expect(history.getByText(m.changes_proposal())).toBeVisible();
    expect(history.getByText(m.changes_proposal_accepted({ revision: '6' }))).toBeVisible();
    expect(history.getByText(m.changes_proposal_selected())).toBeVisible();
  },
};

export const LimitedEvidence: Story = {
  args: { limited: true },
  parameters: {
    docs: {
      description: {
        story: 'A limited revision displays one neutral notice and the link to the public entry.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = await select(canvasElement, 5);
    await expect(await canvas.findByText(m.changes_limited())).toBeVisible();
    await expect(canvas.queryByText(m.changes_current_notice())).toBeNull();
    expect(canvas.queryByRole('region', { name: m.changes_current() })).toBeNull();
    expect(canvas.queryByRole('link', { name: m.subject_sources() })).toBeNull();
    expect(canvas.queryByRole('link', { name: m.subject_discussion() })).toBeNull();
    expect(canvas.getByRole('link', { name: m.changes_current() }).getAttribute('href')).toContain('/subjects/');
  },
};

/** UNRUN: supplied bounded native-shaped responses; no backend, SSR or geometry proof is claimed. */
function IndependentHistoryFamily({ rtl = false }: { rtl?: boolean }) {
  const locale = getLocale();
  const fixtures = useMemo(
    () =>
      [0, 1].map((index) => {
        const fixture = catalogueChangesFixture('ready', locale, undefined, (revision) =>
          Response.json({
            subject: fixture.id,
            revision: { revision, kind: revision === 2 ? 'terms' : 'propose', release: fixture.read.subject.release },
            change:
              revision === 2
                ? {
                    kind: 'terms',
                    fields: [
                      { field: 'labels', languages: ['en', 'fr', 'de', 'ja', 'ko', 'zh-Hant', 'zh-Hans', 'es'] },
                      { field: 'descriptions', languages: ['ja', 'de', 'fr'] },
                      { field: 'aliases', languages: ['es', 'en', 'ko'] },
                    ],
                  }
                : {
                    kind: 'candidate',
                    candidate: '00000000-0000-8000-8000-000000000005',
                    property: 'schema:datePublished',
                    context: fixture.read.subject.context,
                    reading: {
                      decision: { head: 8, verdict: 'accept', revision: 6 },
                      selected: true,
                      rank: 'preferred',
                    },
                  },
          }),
        );
        fixture.read.subject.labels[locale] =
          `${index + 1} · 星の旅 — Édition originale — رحلة طويلة ${'A complete supplied catalogue title '.repeat(8)}`;
        return fixture;
      }),
    [locale],
  );
  return (
    <PatternStory path="/" visitor="Signed Out">
      <AppShell>
        <div dir={rtl ? 'rtl' : 'ltr'} className="grid min-w-0 gap-12">
          {fixtures.map((fixture, index) => (
            <SubjectChanges key={index} locale={locale} transport={fixture.transport} />
          ))}
        </div>
      </AppShell>
    </PatternStory>
  );
}

// Real browser assertions are authored only. DOM-only tests below do not substitute for them.
function assertHistoryGeometry(page: HTMLElement) {
  const document = page.ownerDocument;
  const contained = (element: HTMLElement) => {
    const bounds = element.getBoundingClientRect();
    expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
    expect(bounds.left).toBeGreaterThanOrEqual(-1);
    expect(bounds.right).toBeLessThanOrEqual(document.documentElement.clientWidth + 1);
    const walker = document.createTreeWalker(element, 4);
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      for (const line of range.getClientRects()) {
        expect(line.left).toBeGreaterThanOrEqual(bounds.left - 1);
        expect(line.right).toBeLessThanOrEqual(bounds.right + 1);
      }
    }
  };
  contained(page);
  for (const target of [...page.querySelectorAll<HTMLElement>('button, a')].filter(
    (node) =>
      (node.tagName === 'BUTTON' && !node.closest('[data-slot="subject-frame"]')) ||
      node.textContent === m.changes_current() ||
      node.textContent === m.subject_sources() ||
      node.textContent === m.subject_discussion(),
  )) {
    contained(target);
    const bounds = target.getBoundingClientRect();
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    expect(bounds.width).toBeGreaterThanOrEqual(44);
  }
  for (const evidence of page.querySelectorAll<HTMLElement>('section, dl, dt, dd')) contained(evidence);
}

export const IndependentHistory: Story = {
  tags: ['!dev', 'interaction'],
  parameters: {
    docs: {
      description: {
        story:
          'UNRUN: two actual history readers, own h2 associations, native keyboard selection, sparse continuation, current versus historical evidence and fully wrapping multilingual text. Supports all launch locales; no native authority or visual result is claimed.',
      },
    },
  },
  render: () => <IndependentHistoryFamily />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getAllByRole('region', { name: m.changes_revisions() })).toHaveLength(2));
    const pages = [...canvasElement.querySelectorAll<HTMLElement>('[data-slot="subject-changes"]')];
    const ids = pages.map((page) => page.querySelector('section[aria-labelledby]')!.getAttribute('aria-labelledby')!);
    expect(new Set(ids).size).toBe(2);
    for (const [index, page] of pages.entries()) {
      const own = within(page);
      const heading = page.ownerDocument.getElementById(ids[index]!);
      expect(page.contains(heading)).toBe(true);
      expect(heading?.tagName).toBe('H2');
      const current = own.getByRole('link', { name: m.changes_current() });
      current.focus();
      await userEvent.tab();
      expect(own.getByRole('button', { name: m.changes_adoptions_only() })).toHaveFocus();
      await userEvent.tab();
      const first = own.getByRole('button', { name: new RegExp(m.changes_revision({ revision: '5' })) });
      expect(first).toHaveFocus();
      expect(first.matches(':focus-visible')).toBe(true);
      await userEvent.keyboard('{Enter}');
      const reading = within(await own.findByRole('region', { name: m.changes_current() }));
      expect(reading.getByText(m.changes_proposal_accepted({ revision: '6' }))).toBeVisible();
      expect(reading.getByText(m.changes_proposal_selected())).toBeVisible();
      expect(reading.getByText(new RegExp(m.candidate_rank_preferred()))).toBeVisible();
      expect(first).toHaveAttribute('aria-pressed', 'true');
      expect(own.queryByText(m.changes_current_notice())).toBeNull();
      assertHistoryGeometry(page);
      const revisions = within(own.getByRole('region', { name: m.changes_revisions() }));
      await userEvent.click(revisions.getByRole('button', { name: m.changes_more() }));
      await waitFor(() => expect(revisions.getByRole('button', { name: m.changes_more() })).toBeEnabled());
      expect(revisions.getAllByRole('listitem')).toHaveLength(2);
      await userEvent.click(revisions.getByRole('button', { name: m.changes_more() }));
      const terms = await revisions.findByRole('button', { name: new RegExp(m.changes_revision({ revision: '2' })) });
      terms.focus();
      await userEvent.keyboard(' ');
      const fields = await own.findByLabelText(m.changes_fields());
      expect(fields.querySelectorAll('dt')).toHaveLength(3);
      for (const term of fields.querySelectorAll('dt')) {
        expect(term.nextElementSibling?.tagName).toBe('DD');
        expect(term.nextElementSibling?.textContent?.length).toBeGreaterThan(0);
      }
      expect(revisions.getAllByRole('listitem')).toHaveLength(3);
      expect(own.getByText(m.changes_current_notice())).toBeVisible();
      expect(own.queryByRole('region', { name: m.changes_current() })).toBeNull();
      expect(page.querySelector('section[aria-labelledby]')?.getAttribute('aria-labelledby')).toBe(ids[index]);
      assertHistoryGeometry(page);
    }
  },
};

export const IndependentHistoryRtl: Story = {
  ...IndependentHistory,
  render: () => <IndependentHistoryFamily rtl />,
};

/** Explicit supplied presentation evidence; the original connected/native witnesses remain unchanged. */
export const LongRevisionCurrentAndFields: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'UNRUN: full long revision/property evidence, all three terms fields, independent current/historical regions and current links at phone390. Select desktop1280 and any launch locale for the same authored geometry assertions. These supplied snapshots perform no reads.',
      },
    },
  },
  render: () => {
    const locale = getLocale();
    const fixture = catalogueChangesFixture();
    const revision = 2147483647;
    const label = `星の旅 — رحلة طويلة ${'Complete supplied title '.repeat(12)}`;
    const page = {
      id: fixture.id,
      title: { text: label, lang: 'en' },
      typeLabel: pageText(sourceDefinitions.types[fixture.read.subject.type]?.labels, locale),
      href: subjectHref({ id: fixture.id, label }, locale).href,
      revisions: [{ revision, kind: 'terms' }],
      next: null,
    };
    const common = {
      id: fixture.id,
      revision,
      propertyLabel: { text: `A full supplied property label ${'星 Édition رحلة '.repeat(32)}`, lang: 'en' },
    };
    return (
      <PatternStory path="/" visitor="Signed Out">
        <AppShell>
          <div dir="rtl" className="grid min-w-0 gap-12">
            <SubjectChangesPage
              locale={locale}
              state={{
                page,
                selected: revision,
                detail: {
                  kind: 'ready',
                  detail: {
                    ...common,
                    summary: {
                      kind: 'candidate',
                      candidate: '00000000-0000-8000-8000-000000000005',
                      property: 'schema:isbn',
                      reading: {
                        decision: { head: 8, verdict: 'accept', revision: 6 },
                        selected: true,
                        rank: 'preferred',
                      },
                    },
                  },
                },
              }}
            />
            <SubjectChangesPage
              locale={locale}
              state={{
                page,
                selected: revision,
                detail: {
                  kind: 'ready',
                  detail: {
                    ...common,
                    summary: {
                      kind: 'terms',
                      fields: [
                        { field: 'labels', languages: ['en', 'de', 'es', 'fr', 'ja', 'ko', 'zh-Hans', 'zh-Hant'] },
                        { field: 'descriptions', languages: ['ja', 'de', 'fr'] },
                        { field: 'aliases', languages: ['es', 'en', 'ko'] },
                      ],
                    },
                  },
                },
              }}
            />
          </div>
        </AppShell>
      </PatternStory>
    );
  },
  play: async ({ canvasElement }) => {
    const pages = [...canvasElement.querySelectorAll<HTMLElement>('[data-slot="subject-changes"]')];
    expect(pages).toHaveLength(2);
    const ids = pages.map((page) => page.querySelector('section[aria-labelledby]')!.getAttribute('aria-labelledby'));
    expect(new Set(ids).size).toBe(2);
    for (const page of pages) {
      assertHistoryGeometry(page);
      const current = within(page).getByRole('link', { name: m.changes_current() });
      current.focus();
      expect(current).toHaveFocus();
      expect(current.getAttribute('href')).toContain('/subjects/');
      expect(page.textContent).toContain('A full supplied property label');
      expect(
        within(page).getByRole('heading', { name: m.changes_revision({ revision: '2147483647' }) }),
      ).toHaveProperty('tagName', 'H2');
    }
    const reading = within(within(pages[0]!).getByRole('region', { name: m.changes_current() }));
    expect(reading.getByText(m.context_selected())).toBeVisible();
    expect(reading.getByText(new RegExp(m.candidate_rank_preferred()))).toBeVisible();
    const fields = within(pages[1]!).getByLabelText(m.changes_fields());
    expect(fields.querySelectorAll('dt')).toHaveLength(3);
    const labels = [m.changes_name(), m.changes_description(), m.changes_aliases()];
    for (const [index, term] of [...fields.querySelectorAll('dt')].entries()) {
      expect(term.textContent).toBe(labels[index]);
      expect(term.nextElementSibling?.tagName).toBe('DD');
      expect(term.nextElementSibling).toBeVisible();
    }
    expect(within(pages[1]!).getByText(m.changes_current_notice())).toBeVisible();
  },
};
