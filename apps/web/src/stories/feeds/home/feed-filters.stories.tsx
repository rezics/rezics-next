import { chooseSelectOptionByName, chooseSelectValue } from '../../support/select-option';
import { ChoiceField } from '@rezics/ui/choice-field';
import { FeedBrowsingMode } from '../../../features/feed/browsing';
import { prepareDirectories } from '../../discover/browse-directories';
import { PageStory, pagePaths, pageReady } from '../../page';
import { homeKindDescriptions } from '../../../features/pages/home-kind-descriptions';
import { useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HomeFeedConsumer } from '../../../features/feed/home-feed';
import type { FeedInput, HomeFeedResult } from '../../../features/pages/home-feed-read';
import type { QuestionPointResult } from '../../../features/pages/home-feed-questions';
import {
  homeFeedStoryPage,
  homeKindStoryPage,
  homeQuestionStoryPage,
  homeStorySpace,
} from '../../../kernel/fake/home-feed-stories';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { homeKindChoice } from '../../../features/pages/home-feed-kinds';
import { Button } from '@rezics/ui/shadcn/button';

type State = 'ready' | 'preparing' | 'denied' | 'lost' | 'delayed' | 'refused';
function PreparedContext({ long = false, initial = 'ready' }: { long?: boolean; initial?: State }) {
  const locale = getLocale();
  const [client] = useState(() => new QueryClient());
  const [account, setAccount] = useState('A');
  const [state, setState] = useState<State>(initial);
  const currentState = useRef(state);
  currentState.current = state;
  const [reads, setReads] = useState(0);
  const [input, setInput] = useState<FeedInput>({ stream: 'home' });
  const pending = useRef<Array<() => void>>([]);
  const question = {
    ...homeQuestionStoryPage().ratingQuestions[0]!,
    ...(long
      ? {
          label:
            'Prepared question — the meaning of a lasting impression, across a long and carefully considered reading experience',
        }
      : {}),
  };
  const space = {
    ...homeStorySpace,
    ...(long
      ? {
          title: 'Prepared Reading Room — a place for long conversations about books, characters and remembered worlds',
        }
      : {}),
  };
  const page = { ...homeFeedStoryPage(locale, false, 'empty'), next: 'prepared-feed-next' };
  const result: HomeFeedResult = { state: 'ready', page };
  return (
    <QueryClientProvider client={client}>
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <aside className="space-y-2" aria-label="Prepared filter fixture">
          <p>Prepared Home selections. Illustrative metadata and feed responses, not native acceptance.</p>
          <div className="flex flex-wrap gap-2">
            <ChoiceField<State>
              label="Prepared source state"
              value={state}
              onValueChange={setState}
              items={(['ready', 'preparing', 'denied', 'lost', 'delayed', 'refused'] as const).map((value) => ({
                value,
                label: value,
              }))}
            />
            <Button type="button" variant="outline" onClick={() => setAccount(account === 'A' ? 'B' : 'A')}>
              Prepared account {account}: replace
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setState('ready');
                for (const release of pending.current.splice(0)) release();
              }}
            >
              Release prepared selection
            </Button>
          </div>
          <output aria-label="Prepared feed reads">{reads}</output>
          <output aria-label="Prepared current request" className="block break-all text-xs">
            {JSON.stringify(input)}
          </output>
        </aside>
        <HomeFeedConsumer
          key={account}
          initial={result}
          locale={locale}
          signedIn
          origin="https://rezics.example"
          read={async (next) => {
            setReads((value) => value + 1);
            setInput(next);
            if (next.ratingQuestionId && currentState.current === 'refused')
              return { state: 'unavailable', code: 'dependency_unavailable' };
            return { state: 'ready', page };
          }}
          readKinds={async (cursor) =>
            currentState.current === 'preparing'
              ? { status: 'preparing' }
              : currentState.current === 'denied'
                ? { status: 'denied' }
                : { status: 'ready', kinds: homeKindDescriptions(homeKindStoryPage(cursor)), asOf: page.asOf }
          }
          readRealm={async () =>
            currentState.current === 'denied' ? { status: 'denied' } : { status: 'ready', realm: space }
          }
          readQuestions={async (cursor) =>
            currentState.current === 'denied'
              ? { status: 'denied', code: 'prepared' }
              : {
                  status: 'ready',
                  page: cursor
                    ? homeQuestionStoryPage(cursor)
                    : { ...homeQuestionStoryPage(), ratingQuestions: [question] },
                }
          }
          readQuestion={async (): Promise<QuestionPointResult> => {
            if (currentState.current === 'delayed') await new Promise<void>((resolve) => pending.current.push(resolve));
            return currentState.current === 'lost'
              ? { status: 'lost', code: 'prepared_missing' }
              : currentState.current === 'denied'
                ? { status: 'denied', code: 'prepared_denied' }
                : { status: 'ready', question };
          }}
        />
      </div>
    </QueryClientProvider>
  );
}
const meta = {
  decorators: [
    (Story) => (
      <FeedBrowsingMode value="continuous">
        <Story />
      </FeedBrowsingMode>
    ),
  ],
  title: 'Feeds/Home/Feed Filters',
  id: 'pages-discovery-home-filter-context',
  render: (args) => <PreparedContext {...args} />,
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof PreparedContext>;
export default meta;
type Story = StoryObj<typeof meta>;

function filterTrigger(canvasElement: HTMLElement) {
  const header = canvasElement.querySelector('main > header');
  if (!(header instanceof HTMLElement)) throw new Error('Home must expose a filter toolbar');
  return within(header).getByRole('button', {
    name: (name) => name === m.search_filters() || name === m.feeds_options(),
  });
}

async function chooseQuestion(dialog: ReturnType<typeof within>, label: string | RegExp) {
  const select = dialog.getByRole('combobox', { name: m.home_question_label() });
  await waitFor(() => expect(select).toBeEnabled());
  await chooseSelectOptionByName(select, label);
}

async function journey({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  const reads = canvas.getByLabelText('Prepared feed reads');
  const request = canvas.getByLabelText('Prepared current request');
  await waitFor(() => expect(reads).not.toHaveTextContent(/^0$/));
  const before = reads.textContent;
  const trigger = filterTrigger(canvasElement);
  trigger.focus();
  await userEvent.keyboard('{Enter}');
  const panel = await canvas.findByRole('dialog', {
    name: (name) => name === m.home_filter_title() || name === m.feeds_options(),
  });
  const dialog = within(panel);
  const phone = window.matchMedia('(max-width: 639px)').matches;
  await expect(panel).toHaveAttribute('data-home-filter-surface', phone ? 'sheet' : 'panel');
  await expect(panel.getAttribute('aria-modal')).toBe(phone ? 'true' : null);
  await expect(reads.textContent).toBe(before);

  const kind = homeKindChoice(homeKindStoryPage().values[0]!, getLocale());
  const type = dialog.getByRole('combobox', { name: m.home_kind_label() });
  await waitFor(() => expect(type).toBeEnabled());
  await chooseSelectOptionByName(type, kind.text);
  await userEvent.type(dialog.getByRole('textbox', { name: m.home_realm_label() }), homeStorySpace.address);
  await userEvent.click(dialog.getByRole('button', { name: m.home_realm_lookup() }));
  await userEvent.click(await dialog.findByRole('button', { name: m.home_realm_select() }));
  const question = homeQuestionStoryPage().ratingQuestions[0]!;
  await chooseQuestion(dialog, question.label);
  const selected = dialog.getByRole('list', { name: m.refinement_selected() });
  await expect(selected).toBeVisible();
  await expect(within(selected).getAllByRole('listitem')).toHaveLength(3);
  await waitFor(() => expect(request).toHaveTextContent(question.id));
  await expect(request).toHaveTextContent(homeStorySpace.realmId);
  await expect(request).toHaveTextContent(kind.id);
  await expect(canvas.getAllByRole('list', { name: m.refinement_selected() })).toHaveLength(1);
  await expect(Boolean(trigger.closest('[inert]'))).toBe(phone);
  await expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
  await userEvent.click(
    within(selected).getByRole('button', { name: m.refinement_remove({ value: homeStorySpace.title }) }),
  );
  await expect(request).not.toHaveTextContent('realmId');
  await expect(
    within(selected).getByRole('button', { name: m.refinement_remove({ value: question.label }) }),
  ).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(trigger).toHaveFocus());
  await expect(trigger.closest('[inert]')).toBeNull();
  await expect(trigger).toHaveAttribute('aria-description', '2');
  await expect(canvas.queryByRole('list', { name: m.refinement_selected() })).toBeNull();

  // The sparse result has its own opener. Closing must return there without changing the page.
  const results = canvas.getByRole('region', { name: m.home_feed_discovery() });
  const recovery = within(results).getByRole('button', { name: m.search_filters() });
  const retainedReads = reads.textContent;
  recovery.focus();
  await userEvent.keyboard('{Enter}');
  await expect(panel).toBeVisible();
  await expect(dialog.getByRole('list', { name: m.refinement_selected() })).toHaveTextContent(question.label);
  await userEvent.click(dialog.getByRole('button', { name: m.feeds_view_results() }));
  await waitFor(() => expect(recovery).toHaveFocus());
  await expect(reads.textContent).toBe(retainedReads);

  await userEvent.click(canvas.getByRole('button', { name: m.home_feed_following() }));
  await userEvent.click(canvas.getByRole('button', { name: m.home_feed_older() }));
  await waitFor(() => expect(request).toHaveTextContent('prepared-feed-next'));
  await expect(request).toHaveTextContent(kind.id);
  await expect(request).toHaveTextContent(question.id);
  await userEvent.click(trigger);
  const clear = dialog.getByRole('button', { name: m.refinement_clear() });
  const previousReads = Number(reads.textContent);
  await userEvent.click(clear);
  await waitFor(() => expect(Number(reads.textContent)).toBe(previousReads + 1));
  await expect(request.textContent).toBe('{"stream":"following"}');
  await expect(dialog.queryByRole('list', { name: m.refinement_selected() })).toBeNull();
  await expect(dialog.getByRole('button', { name: m.feeds_options_close() })).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(trigger).toHaveFocus());
}
export const Journey: Story = {
  name: 'Filter activity from people and subjects you follow',
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} prepareFixture={prepareDirectories} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Letters from B-612' });
    await userEvent.click(canvas.getByRole('button', { name: m.home_feed_following() }));
    await canvas.findByRole('link', { name: 'Books I come back to' });
    await userEvent.click(
      canvas.getByRole('button', { name: (name) => name === m.search_filters() || name === m.feeds_options() }),
    );
    const panel = within(
      await canvas.findByRole('dialog', {
        name: (name) => name === m.home_filter_title() || name === m.feeds_options(),
      }),
    );
    await userEvent.click(panel.getByRole('combobox', { name: m.home_kind_label() }));
    await expect(await panel.findByRole('listbox')).toBeVisible();
    await userEvent.keyboard('{Escape}');
  },
};

export const SparseRecovery: Story = {
  tags: ['!dev', 'interaction'],
  play: journey,
};

export const LongStrings: Story = {
  tags: ['!dev', 'interaction'],
  args: { long: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(filterTrigger(canvasElement));
    const dialog = within(canvas.getByRole('dialog'));
    await chooseQuestion(dialog, /^Prepared question/);
    const selected = dialog.getByRole('list', { name: m.refinement_selected() });
    await expect(selected).toHaveTextContent(/Prepared question/);
    await expect(selected.scrollWidth).toBeLessThanOrEqual(selected.clientWidth);
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};
export const Keyboard: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const opener = filterTrigger(canvasElement);
    opener.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = canvas.getByRole('dialog');
    await expect(dialog.contains(document.activeElement)).toBe(true);
    for (let index = 0; index < 12; index++) {
      await userEvent.tab();
      await expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await userEvent.keyboard('{Escape}');
    await expect(opener).toHaveFocus();
  },
};
export const UnavailableRetainedChoice: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(filterTrigger(canvasElement));
    let dialog = within(canvas.getByRole('dialog'));
    await chooseQuestion(dialog, homeQuestionStoryPage().ratingQuestions[0]!.label);
    await userEvent.keyboard('{Escape}');
    await chooseSelectValue(canvas.getByLabelText('Prepared source state'), 'lost');
    await userEvent.click(filterTrigger(canvasElement));
    dialog = within(canvas.getByRole('dialog'));
    const retry = dialog.getByRole('button', { name: m.home_question_refresh() });
    await userEvent.click(retry);
    const question = dialog.getByRole('combobox', { name: m.home_question_label() });
    await waitFor(() => expect(question).toHaveAccessibleDescription(m.home_questions_lost()));
    await expect(retry).toHaveAccessibleDescription(m.home_questions_lost());
    await expect(question).toHaveTextContent(homeQuestionStoryPage().ratingQuestions[0]!.label);
  },
};
export const QuestionFeedRefusal: Story = {
  tags: ['!dev', 'interaction'],
  args: { initial: 'refused' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = homeQuestionStoryPage().ratingQuestions[0]!;
    const trigger = filterTrigger(canvasElement);
    await userEvent.click(trigger);
    const dialog = within(canvas.getByRole('dialog'));
    await chooseQuestion(dialog, first.label);
    const question = dialog.getByRole('combobox', { name: m.home_question_label() });
    await waitFor(() => expect(question).toHaveAccessibleDescription(m.home_question_feed_unavailable()));
    await userEvent.keyboard('{Escape}');
    const summary = within(canvas.getByRole('list', { name: m.refinement_selected() }));
    await userEvent.click(summary.getByText(m.home_question_feed_unavailable()));
    await userEvent.click(canvas.getByRole('button', { name: 'Release prepared selection' }));
    await userEvent.click(summary.getByRole('button', { name: m.home_question_refresh() }));
    await waitFor(() => expect(canvas.queryByRole('list', { name: m.refinement_selected() })).toBeNull());
    await expect(trigger).toHaveAttribute('aria-description', '1');
    await expect(canvas.getByLabelText('Prepared current request')).toHaveTextContent(first.id);
    await expect(trigger).toHaveFocus();
  },
};
export const OpenSheetAccountReplacement: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(filterTrigger(canvasElement));
    const dialog = within(canvas.getByRole('dialog'));
    await chooseQuestion(dialog, homeQuestionStoryPage().ratingQuestions[0]!.label);
    // An external account observation can replace a visit while the modal contains keyboard focus.
    canvas.getByRole('button', { name: 'Prepared account A: replace', hidden: true }).click();
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
  },
};
