import { visitedPageName } from '../../support/visited-page-name';
import { chooseSelectOptionByName } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { expect, userEvent, within } from 'storybook/test';
import type { ReleaseFidelityTransport } from '../../../features/catalogue/release-fidelity/view';
import { ReleaseFidelityPage } from '../../../features/catalogue/release-fidelity/view';
import { releaseFidelityFixture, releaseSubject } from '../../../kernel/fake/release-fidelity';
import { candidateContext } from '../../../subject/candidates';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { bookEditions } from '../../../kernel/fixtures/book-showcase';
import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory, PatternStory } from '../../page';

type ReadingScenario = 'admitted' | 'detail-unavailable';

function ReleaseFidelityReadingStory({ scenario = 'admitted' }: { scenario?: ReadingScenario }) {
  const locale = getLocale();
  const fixture = useMemo(
    () => releaseFidelityFixture(scenario === 'admitted' ? 'ready' : scenario, locale, 22),
    [locale, scenario],
  );
  const transport = useMemo<ReleaseFidelityTransport>(
    () => ({
      read: fixture.read,
      facts: {
        read: async () => ({ ok: false, reason: 'unavailable' }),
        propose: async () => ({ ok: false, reason: 'uncertain' }),
      } as never,
      relation: () => ({
        read: async () => ({ ok: false, reason: 'unavailable' }),
        propose: async () => ({ ok: false, reason: 'unavailable' }),
        confirm: async () => ({ ok: false, reason: 'unavailable' }),
      }),
      review: () => ({}) as never,
    }),
    [fixture],
  );
  const path = `/subjects/${releaseSubject}/japanese-paperback/release`;
  const route = useMemo(
    () =>
      createRootRoute({
        component: () => (
          <AppShell>
            <div className="min-w-0">
              <ReleaseFidelityPage
                id={releaseSubject}
                context={candidateContext}
                locale={locale}
                transport={transport}
                search={async () => []}
              />
            </div>
          </AppShell>
        ),
      }),
    [locale, transport],
  );
  const router = useMemo(
    () =>
      createRouter({
        routeTree: route,
        history: createMemoryHistory({ initialEntries: [path] }),
      }),
    [path, route],
  );
  return (
    <PatternStory path={path} visitor="Signed Out">
      <RouterProvider router={router} />
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Releases/Release Details',
  id: 'pages-catalogue-release-fidelity-reading',
  component: ReleaseFidelityReadingStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A current release visit with a bounded later relation page, one explicitly selected detail and the existing relation correction. Fixture data does not establish native or rendered acceptance.',
      },
    },
  },
} satisfies Meta<typeof ReleaseFidelityReadingStory>;
export default meta;
type Story = StoryObj<typeof meta>;

async function laterReleases(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await chooseSelectOptionByName(await canvas.findByRole('combobox', { name: m.work_parts_relation() }), 'based on');
  const next = await canvas.findByRole('button', { name: visitedPageName('next') });
  const related = within(next.closest<HTMLElement>('[data-slot="release-related"]')!);
  await userEvent.click(next);
  // A pending read retains the previous rows. Wait for the admitted page before picking an occurrence.
  await expect(await related.findByRole('button', { name: visitedPageName('previous') })).toBeEnabled();
  await expect(related.queryByRole('button', { name: visitedPageName('next') })).toBeNull();
  const repeated = related.getAllByRole('button', { name: m.release_fidelity_select_detail() });
  await expect(repeated).toHaveLength(2);
  for (const button of repeated) await expect(button.closest('li')).toHaveTextContent('Repeated hardcover');
  return repeated;
}

export const AdmittedLaterPage: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const repeated = await laterReleases(canvasElement);
    await expect(repeated[0]!).toHaveAccessibleDescription(/anidb:rel:0020/);
    await expect(repeated[1]!).not.toHaveAccessibleDescription(/anidb:rel:0020/);
    const chosen = repeated[0]!.closest('li')!;
    await userEvent.click(repeated[0]!);
    const occurrence = within(chosen);
    await expect(await occurrence.findByText('978-1-11-000020-0')).toBeVisible();
    await expect(chosen.querySelector('time[datetime="2019-11"]')).toBeVisible();
    await expect(chosen).toHaveAttribute('aria-current', 'location');
    await expect(repeated[1]!).toHaveAttribute('aria-expanded', 'false');
    await expect(canvasElement.querySelector('[data-slot="release-detail"]')?.closest('li')).toBe(chosen);
    await userEvent.click(occurrence.getByRole('button', { name: m.correction_title() }));
    await canvas.findByRole('region', { name: m.relation_title() });
    await userEvent.click(canvas.getByRole('button', { name: m.work_parts_draft_close() }));
    await expect(occurrence.getByText('978-1-11-000020-0')).toBeVisible();
    await expect(occurrence.getByRole('heading', { name: m.release_fidelity_inspector_title() })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    const restored = await canvas.findAllByRole('button', { name: m.release_fidelity_select_detail() });
    await expect(restored).toHaveLength(2);
    await expect(restored[0]).toHaveFocus();
    await expect(chosen.querySelector('[data-slot="release-detail"]')).toBeNull();
  },
};

export const DetailUnavailable: Story = {
  args: { scenario: 'detail-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const repeated = await laterReleases(canvasElement);
    await userEvent.click(repeated[0]!);
    await canvas.findByText(m.release_fidelity_detail_unavailable());
    await expect(canvasElement.querySelectorAll('[data-slot="release-related"] > ul > li')).toHaveLength(2);
  },
};

export const CheckAnEdition: Story = {
  render: () => {
    const edition = bookEditions[1]!;
    const href = subjectHref({ id: edition.id, label: edition.labels.en! }, getLocale()).href;
    return (
      <PageStory
        prepareSessionOnEntry
        visitor="Signed Out"
        prepareFixture={prepareBookShowcase}
        path={`${href}/release`}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const edition = bookEditions[1]!;
    const canvas = within(canvasElement);
    const href = subjectHref({ id: edition.id, label: edition.labels.en! }, getLocale()).href;
    expect(await canvas.findByRole('link', { name: edition.labels.en! })).toHaveAttribute('href', href);
    const action = canvas.getByRole('link', { name: m.release_fidelity_current_edit() });
    const signIn = new URL(action.getAttribute('href')!, 'https://rezics.invalid');
    const target = new URL(signIn.searchParams.get('return_to')!, signIn);
    expect(target.pathname).toBe(`${href}/release`);
    expect(target.searchParams.get('context')).toBe(candidateContext);
    expect(canvas.queryByRole('form')).toBeNull();
  },
};
