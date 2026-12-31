import { chooseSelectValue } from '../../support/select-option';
import { ChoiceField } from '@rezics/ui/choice-field';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, userEvent, within } from 'storybook/test';
import { HomeFeed } from '../../../features/feed/home-feed';
import type { HomeFeedResult } from '../../../features/pages/home-feed-read';
import { homeFeedStoryPage, homeKindStoryPage, homeStorySpace } from '../../../kernel/fake/home-feed-stories';
import { homeKindChoice } from '../../../features/pages/home-feed-kinds';
import type { HomeFeedFilterSummary } from '../../../features/feed/home-feed-filter-summary';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { Button } from '@rezics/ui/shadcn/button';

const scenarios = [
  'discovery',
  'following',
  'filtered',
  'continuation',
  'sparse',
  'partial',
  'partial-rows',
  'preparing',
  'loading',
  'auth',
  'closed',
  'denied',
  'cursor',
  'deadline',
  'request',
  'unavailable',
] as const;
type Scenario = (typeof scenarios)[number];

const recoverySpace = (long?: boolean) =>
  long ? 'Home Reading Room for Readers, Translators and Collectors of Illustrated Editions' : homeStorySpace.title;

function Recovery({ initial = 'discovery', long = false }: { initial?: Scenario; long?: boolean }) {
  const locale = getLocale();
  const [client] = useState(() => new QueryClient());
  const [scenario, setScenario] = useState<Scenario>(initial);
  const [actions, setActions] = useState(0);
  const [kind, setKind] = useState(true);
  const [realm, setRealm] = useState(true);
  const [pending, setPending] = useState(false);
  const filtered = scenario === 'filtered' && (kind || realm);
  const type = homeKindChoice(homeKindStoryPage().values[0]!, locale);
  const space = recoverySpace(long);
  const selections: HomeFeedFilterSummary[] = [];
  if (filtered && kind)
    selections.push({
      key: 'kind',
      label: m.home_kind_label(),
      value: type.text,
      lang: type.lang,
      onRemove: () => setKind(false),
    });
  if (filtered && realm)
    selections.push({
      key: 'realm',
      label: m.home_realm_selected(),
      value: space,
      onRemove: () => setRealm(false),
    });
  const base = homeFeedStoryPage(locale, true, scenario === 'partial-rows' ? 'partial' : 'empty');
  let result: HomeFeedResult;
  if (['loading', 'auth', 'closed', 'denied', 'cursor', 'deadline', 'request', 'unavailable'].includes(scenario)) {
    result = {
      state: scenario as 'loading' | 'auth' | 'closed' | 'denied' | 'cursor' | 'deadline' | 'request' | 'unavailable',
      code: 'prepared-recovery-state',
    };
  } else {
    result = {
      state: 'ready',
      page: {
        ...base,
        feedItems: scenario === 'partial-rows' ? base.feedItems : [],
        next: scenario === 'sparse' ? 'prepared-next-page' : null,
        sources:
          scenario === 'partial' || scenario === 'preparing'
            ? { ...base.sources, discovery: scenario === 'preparing' ? 'preparing' : 'unavailable' }
            : base.sources,
      },
    };
  }
  const recover = () => {
    setActions((value) => value + 1);
    setScenario('discovery');
  };
  return (
    <QueryClientProvider client={client}>
      <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-8">
        <aside aria-label="Prepared recovery scenarios" className="space-y-3">
          <ChoiceField<Scenario>
            label="Prepared state"
            value={scenario}
            onValueChange={(value) => {
              setScenario(value);
              setPending(false);
              setKind(true);
              setRealm(true);
            }}
            items={scenarios.map((value) => ({ value, label: value }))}
          />
          <Button type="button" variant="outline" size="sm" onClick={() => setPending(!pending)}>
            Prepared background refresh
          </Button>
          <output aria-label="Prepared explicit actions">{actions}</output>
        </aside>
        <HomeFeed
          result={result}
          locale={locale}
          signedIn
          busy={pending}
          background={pending}
          stream={scenario === 'following' ? 'following' : 'home'}
          input={{
            stream: scenario === 'following' ? 'following' : 'home',
            ...(scenario === 'continuation' ? { cursor: 'prepared-next-page' } : {}),
            ...(filtered && kind ? { kind: type.id } : {}),
            ...(filtered && realm ? { realmId: homeStorySpace.realmId } : {}),
          }}
          filterSelections={selections}
          onClearFilters={() => {
            setKind(false);
            setRealm(false);
          }}
          kindControl={
            <Button
              type="button"
              variant="outline"
              aria-pressed={filtered && kind}
              onClick={() => {
                setScenario('filtered');
                setKind(!(filtered && kind));
                if (!filtered) setRealm(false);
              }}
            >
              {type.text}
            </Button>
          }
          realmControl={
            <Button
              type="button"
              variant="outline"
              aria-pressed={filtered && realm}
              onClick={() => {
                setScenario('filtered');
                setRealm(!(filtered && realm));
                if (!filtered) setKind(false);
              }}
            >
              {space}
            </Button>
          }
          onSelect={(stream) => {
            setActions((value) => value + 1);
            setScenario(stream === 'following' ? 'following' : 'discovery');
          }}
          onRetry={recover}
          onRestart={recover}
          onNext={() => {
            setActions((value) => value + 1);
            setScenario('continuation');
          }}
        />
      </div>
    </QueryClientProvider>
  );
}
const meta = {
  title: 'Feeds/Home/Recovery',
  id: 'patterns-feed-empty-recovery',
  component: Recovery,
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof Recovery>;
export default meta;
type Story = StoryObj<typeof meta>;

const journey: Story['play'] = async ({ canvasElement, args }) => {
  const canvas = within(canvasElement);
  const selector = canvas.getByRole('combobox', { name: 'Prepared state' });
  const select = async (state: Scenario) => {
    await chooseSelectValue(selector, state);
  };
  const frame = () => canvasElement.querySelector('[data-slot=empty-state]') as HTMLElement;
  const live = () => frame().querySelector('[role=status], [role=alert]')!;
  await expect(canvas.getByRole('heading', { name: m.home_feed_empty() })).toBeVisible();
  await select('following');
  await userEvent.click(within(frame()).getByRole('button', { name: m.home_switch_to_home() }));
  await expect(canvas.getByRole('heading', { name: m.home_feed_empty() })).toBeVisible();
  await select('filtered');
  const filters = within(frame()).getByRole('button', { name: m.search_filters() });
  filters.focus();
  await userEvent.keyboard('{Enter}');
  const panel = within(canvas.getByRole('dialog'));
  const kind = homeKindChoice(homeKindStoryPage().values[0]!, getLocale());
  await expect(
    panel.queryByRole('tab', { name: m.home_filter_title() }) ?? panel.getByRole('button', { name: kind.text }),
  ).toHaveFocus();
  const selected = within(panel.getByRole('list', { name: m.refinement_selected() }));
  await userEvent.click(selected.getByRole('button', { name: m.refinement_remove({ value: kind.text }) }));
  await expect(selected.getByRole('button')).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  await expect(canvas.queryByRole('list', { name: m.refinement_selected() })).toBeNull();
  await expect(canvasElement.querySelector('[data-slot=filter-button]')).toHaveAttribute('aria-description', '1');
  await expect(canvas.getByRole('heading', { name: m.home_empty_filtered_title() })).toBeVisible();
  await select('sparse');
  await expect(live()).toHaveTextContent(m.home_feed_sparse());
  const next = within(frame()).getByRole('button', { name: m.home_feed_more() });
  next.focus();
  await userEvent.keyboard('{Enter}');
  const discover = canvas.getByRole('region', { name: m.home_feed_discovery() });
  await expect(document.activeElement === discover).toBe(true);
  await expect(canvas.getByRole('heading', { name: m.home_empty_end_title() })).toBeVisible();
  await userEvent.click(within(frame()).getByRole('button', { name: m.home_feed_restart() }));
  await select('partial');
  await expect(live()).toHaveTextContent(m.home_feed_source_unavailable({ source: m.home_feed_discovery() }));
  await expect(within(frame()).getByRole('link', { name: m.search_heading() })).toHaveAttribute(
    'href',
    `/${getLocale()}/search`,
  );
  await userEvent.click(within(frame()).getByRole('button', { name: m.home_feed_retry_page() }));
  await select('partial-rows');
  await expect(canvas.getAllByRole('listitem').length).toBeGreaterThan(0);
  await expect(canvasElement.querySelector('[data-slot=empty-state]')).toBeNull();
  const preparedActions = canvas.getByRole('status', { name: 'Prepared explicit actions' });
  const actionCount = preparedActions.textContent;
  await userEvent.click(canvas.getByRole('button', { name: 'Prepared background refresh' }));
  await expect(canvas.getAllByRole('listitem').length).toBeGreaterThan(0);
  await expect(discover).toHaveAttribute('aria-busy', 'true');
  await expect(
    within(discover)
      .getAllByRole('status')
      .filter((status) => status.textContent === m.home_feed_source_unavailable({ source: m.home_feed_following() })),
  ).toHaveLength(1);
  await expect(preparedActions).toHaveTextContent(actionCount ?? '');
  for (const state of [
    'preparing',
    'loading',
    'auth',
    'closed',
    'denied',
    'cursor',
    'deadline',
    'request',
    'unavailable',
  ] as const) {
    await select(state);
    if (state === 'loading') {
      await expect(canvas.getByRole('status', { name: m.home_feed_loading() })).toBeVisible();
      await expect(frame()).toBeNull();
      continue;
    }
    await expect(frame()).toBeVisible();
    await expect(live()).not.toHaveTextContent(m.home_feed_empty());
    if (state === 'auth') {
      const link = within(frame()).getByRole('link', { name: m.account_sign_in() });
      const destination = new URL(link.getAttribute('href')!, window.location.origin);
      await expect(destination.origin).toBe(window.location.origin);
      await expect(destination.pathname).toBe('/auth/sign-in');
      await expect(destination.searchParams.get('return_to')).toBe(`/${getLocale()}`);
    }
    if (state === 'closed' || state === 'denied') await expect(within(frame()).queryByRole('button')).toBeNull();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  }
};
export const RecoveryJourney: Story = { play: journey };

export const LongKeyboard: Story = {
  args: { long: true },
  globals: { locale: 'de' },
  play: journey,
};
