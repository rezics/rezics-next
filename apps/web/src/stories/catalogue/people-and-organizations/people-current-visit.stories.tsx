import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRouter, useRouterState } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { AuthoredField } from '../../../features/catalogue/authored-field-view';
import { synopsisVisit } from '../../../features/pages/subject-summary-reading/visit';
import { authoredFixture, authoredProperty } from '../../../kernel/fake/authored-field';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useMemo } from 'react';
import { candidateContext } from '../../../subject/candidates';
import { PeopleCurrentVisitView } from '../../../features/catalogue/people-current-visit-view';
import {
  peopleCurrentVisitHref,
  peopleCurrentVisitReturnHref,
  validatePeopleCurrentVisitSearch,
  type PeopleCurrentVisitSearch,
} from '../../../features/catalogue/people-current-visit';
import { PeopleProfileEditor } from '../../../features/catalogue/people-profile-view';
import { peopleProfileFixture, peoplePersonId } from '../../../kernel/fake/catalogue-people-profile';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const otherContext = '00000000-0000-4000-8000-000000000801';
const realm = '00000000-0000-4000-8000-000000000802';
const localeNames = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'fr', 'de', 'es'] as const;
type VisitState =
  | 'global'
  | 'unsupported'
  | 'selected-global'
  | 'unavailable-return'
  | 'removed-selection'
  | 'cancelled-focus';

function PeopleCurrentVisitStory({ state }: { state: VisitState }) {
  const locale = getLocale();
  const fixture = useMemo(() => peopleProfileFixture('ready', locale, 'person'), [locale]);
  const context = state === 'global' || state === 'cancelled-focus' ? candidateContext : otherContext;
  const sourceAddress = `/${locale}/subjects/${peoplePersonId}/mira-sato?context=${context}${state === 'unsupported' ? `&realm=${realm}` : ''}`;
  const entry = peopleCurrentVisitHref({
    id: peoplePersonId,
    label: 'Mira Sato',
    locale,
    context,
    ...(state === 'unsupported' ? { realm } : {}),
    definition: 'released:sha256-story-release',
    reader: 'person-page-reader-story',
    sourceAddress,
  });
  const url = new URL(entry, 'https://rezics.invalid');
  const search = Object.fromEntries(url.searchParams.entries());
  const parsed = validatePeopleCurrentVisitSearch(search, peoplePersonId, locale);
  const visit: PeopleCurrentVisitSearch =
    parsed.kind === 'origin' && state === 'selected-global' ? { ...parsed, correction: 'global' } : parsed;

  if (state === 'unavailable-return' || state === 'removed-selection')
    return (
      <PatternStory visitor="Signed Out" path={sourceAddress}>
        <AppShell>
          <article className="mx-auto w-full max-w-3xl space-y-4 p-4 sm:p-6">
            <h1 className="text-2xl font-semibold">{m.people_profile_title()}</h1>
            <p role="status">
              {state === 'removed-selection' ? m.people_facts_changed() : m.subject_view_unavailable()}
            </p>
            <a className="underline" href={sourceAddress}>
              {m.people_current_visit_return()}
            </a>
          </article>
        </AppShell>
      </PatternStory>
    );

  return (
    <PatternStory visitor="Signed In" path={entry}>
      <AppShell>
        <BiographyJourney fixture={fixture} initial={visit} />
      </AppShell>
    </PatternStory>
  );
}

// Follow only the two local catalogue routes with the actual addresses and the shell's memory history.
function BiographyJourney({
  fixture,
  initial,
}: {
  fixture: ReturnType<typeof peopleProfileFixture>;
  initial: PeopleCurrentVisitSearch;
}) {
  const locale = getLocale();
  const router = useRouter();
  const href = useRouterState({ select: (state) => state.location.href });
  const url = new URL(href, 'https://rezics.invalid');
  const writing = url.pathname.endsWith('/authored');
  const visit = url.hash
    ? validatePeopleCurrentVisitSearch(Object.fromEntries(url.searchParams), peoplePersonId, locale, url.hash)
    : initial;
  const source = synopsisVisit(url.searchParams.get('via'), peoplePersonId, locale);
  const proposed = useMemo(
    () => authoredFixture('no-selection', locale, { contributorSubject: fixture.person }),
    [fixture, locale],
  );
  const read = useQuery({
    queryKey: ['people-biography', href],
    enabled: writing,
    retry: false,
    queryFn: () => proposed.transport.read(authoredProperty),
  });
  return (
    <div
      className="contents"
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey ||
          !(event.target instanceof Element)
        )
          return;
        const anchor = event.target.closest<HTMLAnchorElement>('a[href]');
        if (!anchor || anchor.target || anchor.origin !== window.location.origin) return;
        const next = new URL(anchor.href);
        if (!next.pathname.includes('/subjects/' + peoplePersonId + '/')) return;
        if (
          next.pathname.endsWith('/authored')
            ? next.searchParams.get('property') !== authoredProperty
            : !next.pathname.endsWith('/people')
        )
          return;
        event.preventDefault();
        router.history.push(next.pathname + next.search + next.hash);
      }}
    >
      {writing ? (
        source.kind === 'ordinary' && source.returnTo ? (
          read.data ? (
            <AuthoredField
              initial={read.data}
              locale={locale}
              returnTo={{ href: source.returnTo, label: m.people_biography_return() }}
              transport={proposed.transport}
              confirm={proposed.confirm}
            />
          ) : (
            <p role="status">{m.candidate_loading()}</p>
          )
        ) : (
          <p role="alert">{m.authored_public_invalid()}</p>
        )
      ) : (
        <PeopleCurrentVisitView
          locale={locale}
          pathname={url.pathname}
          visit={visit}
          renderEditor={(origin, returnHref) => (
            <PeopleProfileEditor
              id={peoplePersonId}
              locale={locale}
              {...(origin
                ? { currentVisit: origin, returnHref: peopleCurrentVisitReturnHref(origin) }
                : returnHref
                  ? { returnHref }
                  : {})}
              session="signed-in"
              transport={fixture.transport}
              search={async () => []}
              propose={fixture.propose}
              review={fixture.review}
              onNavigate={() => {}}
            />
          )}
        />
      )}
    </div>
  );
}

function AllLocales() {
  return (
    <div className="grid gap-4 p-4 md:grid-cols-2">
      {localeNames.map((locale) => {
        const address = `/${locale}/subjects/${peoplePersonId}/mira-sato?context=${otherContext}`;
        const visit = validatePeopleCurrentVisitSearch(
          {
            visit: JSON.stringify({
              version: 1,
              id: peoplePersonId,
              context: otherContext,
              locale,
              definition: 'released:sha256-story-release',
              reader: 'person-page-reader-story',
              returnAddress: address,
            }),
          },
          peoplePersonId,
          locale,
        );
        return (
          <section key={locale} lang={locale} className="min-w-0 border-t border-border pt-4">
            <p className="mb-3 text-xs font-medium uppercase">{locale}</p>
            <PeopleCurrentVisitView
              locale={locale}
              pathname={`/${locale}/subjects/${peoplePersonId}/mira-sato/people`}
              visit={visit}
              renderEditor={() => null}
            />
          </section>
        );
      })}
    </div>
  );
}

const meta = {
  title: 'Catalogue/People and Organizations/Person Correction Current Visit',
  id: 'pages-catalogue-person-correction-current-visit',
  component: PeopleCurrentVisitStory,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'The selected public Person origin remains return intent. Unsupported Context and Realm visits require a deliberate fresh Global choice. Return uses the existing public reader; the stories do not establish native execution or browser acceptance.',
      },
    },
  },
} satisfies Meta<typeof PeopleCurrentVisitStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Global: Story = { args: { state: 'global' } };
export const BiographyReturn: Story = {
  args: { state: 'global' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const write = await canvas.findByRole('link', { name: m.people_biography_add() });
    write.focus();
    await userEvent.keyboard('{Enter}');
    const field = await canvas.findByRole('combobox', { name: m.candidate_field() });
    await expect(field).toHaveTextContent(m.people_biography_title());
    const text = 'Mira Sato translated Lantern Songs.';
    await userEvent.type(await canvas.findByRole('textbox', { name: m.authored_text() }), text);
    await userEvent.type(canvas.getByRole('textbox', { name: m.authored_language() }), 'en');
    await userEvent.type(canvas.getByRole('textbox', { name: m.authored_licence() }), 'CC-BY-4.0');
    await userEvent.type(canvas.getByRole('textbox', { name: m.authored_citation() }), 'https://example.org/credits');
    await userEvent.click(canvas.getByRole('checkbox', { name: m.authored_original() }));
    await userEvent.click(canvas.getByRole('button', { name: m.authored_preview_draft() }));
    await userEvent.click(canvas.getByRole('button', { name: m.authored_continue_review() }));
    await userEvent.click(canvas.getByRole('button', { name: m.authored_submit_contribution() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.correction_review() }));
    const candidate = await canvas.findByRole('region', { name: m.authored_candidate() });
    await expect(candidate).toHaveTextContent(text);
    await canvas.findByRole('heading', { name: m.candidate_proposed() });
    await expect(canvas.getByText(m.candidate_read_only_comparison())).toBeVisible();
    await expect(canvas.queryByRole('region', { name: m.candidate_selection_draft() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.candidate_accept() })).toBeNull();
    const back = canvas.getByRole('link', { name: m.people_biography_return() });
    back.focus();
    await userEvent.keyboard('{Enter}');
    const returned = await canvas.findByRole('article', { name: m.people_biography_title() });
    await waitFor(() => expect(returned).toHaveFocus());
    await expect(returned).toHaveTextContent(m.people_biography_absent());
    await expect(canvas.getByRole('link', { name: m.people_current_visit_return() })).toHaveAttribute(
      'href',
      expect.stringContaining('#person-biography'),
    );
  },
};
export const UnsupportedOrigin: Story = { args: { state: 'unsupported' } };
export const DeliberateGlobalChoice: Story = { args: { state: 'selected-global' } };
export const UnavailableFreshReturn: Story = { args: { state: 'unavailable-return' } };
export const RemovedSelection: Story = { args: { state: 'removed-selection' } };
export const CancelledFocus: Story = {
  args: { state: 'cancelled-focus' },
  play: async ({ canvasElement }) => {
    const choice = await within(canvasElement).findByRole('link', { name: m.people_current_visit_choose_global() });
    const returnLink = await within(canvasElement).findByRole('link', { name: m.people_current_visit_return() });
    choice.focus();
    await expect(choice).toHaveFocus();
    await expect(returnLink).not.toHaveFocus();
  },
};
export const AllLocalesUnsupported: Story = {
  args: { state: 'unsupported' },
  render: () => <AllLocales />,
  globals: { locale: 'en' },
};
