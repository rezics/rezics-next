import {
  assessReadingChoice,
  type ChoiceBook,
  type ReadingChoicePage,
  type ReadingSelection,
} from '@rezics/client/reading-choice';
import type { ReadingSignals } from '@rezics/operations/reading-signals';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Button } from '@rezics/ui/shadcn/button';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { HostedTransport } from '../../ai/hosted-access';
import { useHostedFixture } from '../../ai/hosted-fixture';
import { bookId } from '../../kernel/fixtures/book-showcase';
import { discoveryArtwork } from '../../kernel/fixtures/manga-anime-discovery-artwork';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PatternStory } from '../../stories/page';
import { choiceCopy } from './copy';
import type { ChoicePort } from './port';
import { BookChoice } from './view';

const meta = {
  title: 'Books/Pick a book',
  id: 'books-choice',
  parameters: {
    docs: {
      description: {
        component: 'Simulated shelf, catalogue, interrupted scan and queue confirmations. No live model or account.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const titles = [
  '河畔的修理铺',
  '慢船到春天',
  '候鸟来信',
  '在星期三见面',
  '白昼旅行社',
  '夏日书信',
  '慢船到春天',
  '海风面包店',
];
const images = [3, 8, 10, 9, 7, 6, 5, 2];
const viewer = bookId(31);

function candidate(n: number, personal: boolean): ChoiceBook {
  const title = titles[n]!;
  const owned = personal && n > 1;
  return {
    title,
    subjectId: bookId(60 + n),
    type: n === 0 ? 'schema:Book' : 'bf:Instance',
    workId: bookId(n === 0 ? 60 : n === 6 ? 81 : 80 + n),
    workTitle: title,
    cover: discoveryArtwork('0193c100-0001-7000-8000-' + String(images[n]).padStart(12, '0'), '#8d9088'),
    languages: n === 3 ? null : ['zh-Hans'],
    characterCount: n === 4 ? 200001 : n === 7 ? 200000 : 114300 + n * 1569,
    owned: personal ? owned : null,
    purchased: personal ? (n === 5 ? null : n >= 6) : null,
    planned: personal ? n % 2 === 1 : null,
    read: personal ? n === 0 : null,
    started: personal ? n === 0 : null,
  };
}

function opinions(n: number, subjectId: string): ReadingSignals {
  return {
    subjectId,
    readers: 9,
    moods: [
      { value: 'lighthearted', count: 7 },
      { value: 'funny', count: 4 },
    ],
    pace: [{ value: 'steady', count: 5 }],
    focus: [{ value: 'character', count: 3 }],
    difficulty: [],
    dnfReason: [],
    warnings: n === 2 ? [{ warning: 'tragedy', intensity: 'moderate', count: 1 }] : [],
    creator: n === 2 || n === 7 ? { warnings: [] } : null,
    noWarnings: n === 3 ? 0 : 6,
  };
}

function windowOf({ cursor, source, plan, includeLibrary }: ReadingSelection, revised: boolean): ReadingChoicePage {
  const at = Number(cursor ?? 0);
  const page: ReadingChoicePage = {
    examinedSubjects: [],
    matches: [],
    uncertain: [],
    rejected: 0,
    exclusions: {},
    next: at < 4 ? String(at + 1) : null,
    unavailable: 0,
  };
  for (const n of [[], [0, 1], [2, 3, 4], [5], revised ? [1] : [6, 7]][at] ?? []) {
    const book = candidate(n, !!includeLibrary || source.kind !== 'catalogue');
    if (revised && at === 4) book.characterCount = 128000;
    if ((source.kind === 'owned' && !book.owned) || (source.kind === 'planned' && !book.planned)) continue;
    page.examinedSubjects.push(book.subjectId);
    const { evidence, rejected } = assessReadingChoice(book, opinions(n, book.subjectId), plan);
    if (rejected.length) {
      page.rejected++;
      for (const key of rejected) page.exclusions[key] = (page.exclusions[key] ?? 0) + 1;
    } else if (evidence.missing.length) page.uncertain.push(evidence);
    else page.matches.push(evidence);
  }
  return page;
}

function fixture(guest: boolean, interrupt: boolean, revised: boolean): ChoicePort {
  let failed = false;
  let prior: string | undefined;
  let revision = 3;
  return {
    viewer: guest ? null : viewer,
    capabilities: { catalogue: true, lists: false, progress: !guest, shelf: !guest, overlay: !guest },
    current: () => true,
    async load(selection, signal) {
      signal.throwIfAborted();
      if (interrupt && !failed && selection.cursor === '2') {
        failed = true;
        return { kind: 'unavailable' };
      }
      return { kind: 'page', page: windowOf(selection, revised) };
    },
    ...(!guest && {
      taste: async (year: number) => ({
        year,
        basedOn: 19,
        moodAnswers: 18,
        paceAnswers: 11,
        moods: ['lighthearted' as const],
        pace: 'steady' as const,
      }),
      readQueue: async () => revision,
      add: async (change: Parameters<NonNullable<ChoicePort['add']>>[0]) => {
        if (interrupt && !prior) {
          prior = change.idempotencyKey;
          return 'unknown';
        }
        if ((prior && change.idempotencyKey !== prior) || change.revision !== revision) return 'changed';
        revision++;
        prior = undefined;
        return 'saved';
      },
    }),
  };
}

function Example({
  guest = false,
  interrupt = false,
  revised = false,
}: {
  guest?: boolean;
  interrupt?: boolean;
  revised?: boolean;
}) {
  const [port] = useState(() => fixture(guest, interrupt, revised));
  const copy = choiceCopy[getLocale()];
  return (
    <PatternStory visitor={guest ? 'Signed Out' : 'Signed In'} accountId={viewer}>
      <Dialog defaultOpen>
        <DialogTrigger render={<Button type="button" />}>{m.book_pick()}</DialogTrigger>
        <DialogContent className="max-h-[92dvh] min-w-0 gap-3 overflow-y-auto sm:max-w-2xl">
          <DialogTitle className="ui-overlay-heading pe-8">{m.book_pick()}</DialogTitle>
          <BookChoice port={port} start={guest ? 'catalogue' : 'shelf'} draft={guest ? '' : copy.example} />
        </DialogContent>
      </Dialog>
    </PatternStory>
  );
}

function Comparison({
  scenario = 'answer',
}: {
  scenario?: 'answer' | 'waiting' | 'lost' | 'late' | 'revised' | 'waiting-plan';
}) {
  const request = useHostedFixture(scenario === 'waiting-plan' ? 'waiting' : 'answer');
  const compare = useHostedFixture(scenario === 'waiting' || scenario === 'lost' ? scenario : 'answer');
  return (
    <HostedTransport
      value={async (command, signal) => {
        if (command.kind !== 'access' && command.task.purpose === 'book_shortlist') return compare(command, signal);
        if (scenario === 'late' && command.kind === 'run' && command.task.purpose === 'book_plan')
          await new Promise((resolve) => setTimeout(resolve, 2000));
        return request(command, signal);
      }}
    >
      <Example revised={scenario === 'revised'} />
    </HostedTransport>
  );
}

export const PlatformComparison: Story = { render: () => <Comparison /> };
export const PendingComparison: Story = { render: () => <Comparison scenario="waiting" /> };
export const InterruptedComparison: Story = { render: () => <Comparison scenario="lost" /> };
export const DelayedPlan: Story = { render: () => <Comparison scenario="late" /> };
export const RevisedIntroduction: Story = { render: () => <Comparison scenario="revised" /> };

async function approve(scope: ReturnType<typeof within>) {
  await userEvent.click(await scope.findByText(m.ai_hosted_title()));
  await userEvent.click(await scope.findByRole('button', { name: m.ai_hosted_quote() }));
  await userEvent.click(await scope.findByRole('button', { name: m.ai_hosted_send() }));
}

export const PlanInProgress: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Protect manual filters and past reading choices during a paid request',
  render: () => <Comparison scenario="waiting-plan" />,
  play: async ({ canvasElement }) => {
    const copy = choiceCopy[getLocale()];
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.click(dialog.getByText(copy.taste));
    await userEvent.click(dialog.getByRole('button', { name: copy.reviewYear }));
    const apply = await dialog.findByRole('button', { name: copy.applyTaste });
    const manual = dialog.getByRole('button', { name: copy.manual });
    await userEvent.click(dialog.getByText(copy.interpret));
    await approve(dialog);
    await dialog.findByText(m.ai_hosted_keep());
    await expect(manual).toBeDisabled();
    await expect(apply).toBeDisabled();
    await expect(dialog.getByRole('textbox', { name: m.feeds_ai_paste() })).toBeDisabled();
    await userEvent.click(dialog.getByRole('button', { name: m.ai_hosted_stop() }));
    await userEvent.click(await dialog.findByRole('button', { name: m.ai_hosted_noted() }));
    await expect(manual).toBeEnabled();
    await expect(apply).toBeEnabled();
  },
};

export const LeaveDevicePlan: Story = {
  ...PlatformComparison,
  tags: ['!dev', 'interaction'],
  name: 'Cancel an unfinished device reply when the reader starts searching',
  play: async ({ canvasElement }) => {
    const copy = choiceCopy[getLocale()];
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    const browser = canvasElement.ownerDocument.defaultView!;
    const original = Object.getOwnPropertyDescriptor(browser, 'LanguageModel');
    const started = Promise.withResolvers<AbortSignal>();
    const answer = Promise.withResolvers<string>();
    const model = {
      availability: async () => 'available',
      create: async () => ({
        prompt: (_prompt: string, { signal }: { signal: AbortSignal }) => {
          started.resolve(signal);
          return answer.promise;
        },
        destroy() {},
      }),
    };
    Object.defineProperty(browser, 'LanguageModel', { configurable: true, value: model });
    try {
      await userEvent.click(dialog.getByRole('button', { name: copy.manual }));
      await userEvent.click(dialog.getByText(copy.interpret));
      await userEvent.click(await dialog.findByRole('button', { name: m.feeds_ai_run() }));
      const signal = await started.promise;
      await userEvent.click(dialog.getByRole('button', { name: copy.find }));
      await dialog.findByRole('button', { name: m.ai_handoff_books_refine() });
      await expect(signal.aborted).toBe(true);
    } finally {
      answer.resolve('{}');
      if (original) Object.defineProperty(browser, 'LanguageModel', original);
      else Reflect.deleteProperty(browser, 'LanguageModel');
    }
  },
};

export const RevisedBookPayment: Story = {
  ...RevisedIntroduction,
  tags: ['!dev', 'interaction'],
  name: 'Keep the receipt but discard the introduction when a later scan corrects the same edition',
  play: async ({ canvasElement }) => {
    const copy = choiceCopy[getLocale()];
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.click(dialog.getByText(copy.interpret));
    await approve(dialog);
    await dialog.findByText(m.ai_hosted_history());
    await userEvent.click(dialog.getByRole('button', { name: copy.find }));
    const book = within((await dialog.findByText(titles[1]!)).closest('li')!);
    await userEvent.click(book.getByText(copy.preview));
    await approve(book);
    await book.findByText(m.ai_hosted_history());
    const introduction = book.getByRole('status').textContent;
    const reference = book.getByText(m.ai_hosted_reference()).textContent;
    await userEvent.click(dialog.getByRole('button', { name: copy.remaining }));
    await userEvent.click(await book.findByText(m.economy_wallet_view_receipt()));
    await expect(book.getByText(m.ai_hosted_reference()).textContent).toBe(reference);
    await expect(book.queryByRole('status')?.textContent).not.toBe(introduction);
    await expect(book.getByText(m.ai_hosted_history())).toBeVisible();
  },
};

export const MyShelf: Story = { render: () => <Example /> };
export const Guest: Story = { render: () => <Example guest /> };
export const Interrupted: Story = { render: () => <Example interrupt /> };
