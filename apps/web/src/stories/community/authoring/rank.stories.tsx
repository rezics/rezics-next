import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { getLocale, localizeUrl } from '../../../paraglide/runtime.js';
import { PageStory, type PageStoryContext } from '../../page';
import { productLink } from '../../../product-entry-navigation';
import { classicBooks } from '../../../kernel/fixtures/classic-books';
import { createBoard } from '../../../threads/subject-boards/layout';
import { boardInput } from '../../../threads/subject-boards/editor-input';

const meta = {
  id: 'pages-rank',
  title: 'Community/Authoring/Rank',
  component: PageStory,
  parameters: { layout: 'fullscreen' },
  args: { path: '/rank', visitor: 'Signed Out', credentialMode: 'anonymous' },
} satisfies Meta<typeof PageStory>;
export default meta;
type Story = StoryObj<typeof meta>;
type Play = Parameters<NonNullable<Story['play']>>[0];

export const Blank: Story = {};
const entries = classicBooks.slice(0, 4).map((work) => work.title.en!);
const title = 'Reading circle · spring';
async function fill({ canvas, userEvent }: Play) {
  const name = await canvas.findByRole('textbox', { name: m.board_layout_title() }, { timeout: 15000 });
  await userEvent.type(name, title);
  const input = canvas.getByRole('textbox', { name: m.board_layout_text() });
  await userEvent.click(input);
  for (const item of entries) await userEvent.keyboard(item + '{Enter}');
}
const select = (index: number, position: number) =>
  m.board_layout_select({ name: entries[index]!, number: position, cell: m.board_layout_ranked() });
export const ReadingCircle: Story = { play: fill };

async function alternative(context: Play) {
  const { canvas, canvasElement, userEvent } = context;
  await fill(context);
  const item = canvas.getByRole('button', { name: select(2, 3) });
  item.focus();
  await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
  await expect(item).toHaveAccessibleName(select(2, 2));
  await userEvent.click(canvas.getByRole('button', { name: m.editor_undo() }));
  await expect(item).toHaveAccessibleName(select(2, 3));
  await userEvent.click(canvas.getByRole('button', { name: m.editor_redo() }));
  await expect(item).toHaveAccessibleName(select(2, 2));
  await userEvent.click(canvas.getByRole('button', { name: m.rank_trial() }));
  const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: title });
  const inside = within(dialog);
  await userEvent.click(inside.getByRole('button', { name: select(3, 4) }));
  await userEvent.click(inside.getByRole('button', { name: m.board_layout_earlier() }));
  await userEvent.click(inside.getByRole('button', { name: m.board_rerank_compare() }));
  const table = await inside.findByRole('table', { name: m.board_compare_title() });
  await expect(table).toHaveTextContent(m.board_compare_up({ count: 1 }));
  await userEvent.click(inside.getByRole('button', { name: m.board_compare_differences() }));
  await expect(table).not.toHaveTextContent(entries[0]!);
  return { dialog, inside };
}
export const TwoOrders: Story = {
  play: async (ctx) => {
    await alternative(ctx);
  },
};
export const TryAndReview: Story = {
  tags: ['interaction'],
  play: async (ctx) => {
    const { canvas, userEvent } = ctx;
    const { inside, dialog } = await alternative(ctx);
    await userEvent.click(inside.getByRole('button', { name: m.rank_use_order() }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await expect(canvas.getByRole('button', { name: select(3, 3) })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.rank_review() }));
    const link = canvas.getByRole('link', { name: m.rank_sign_in() });
    await expect(link).toBeVisible();
    const url = new URL(link.getAttribute('href')!, 'https://rezics.invalid');
    await expect(url.searchParams.get('return_to')).toBe(
      '/' + getLocale() + '/discussions/new/' + PAGE_GLOBAL_CONTEXT + '#rank',
    );
  },
};

function rankSite({ router }: PageStoryContext) {
  const site = {
    entry: { mode: 'site', product: 'rank', origin: router.origin },
    website: 'https://main.example.test',
  } as const;
  router.update({ rewrite: { ...router.options.rewrite, output: ({ url }) => productLink(localizeUrl(url), site) } });
}

// The sign-in return carries a picker hint, without a previous tab's saved board or private order.
export const GuestContinuation: Story = {
  args: {
    path: '/discussions/new/' + PAGE_GLOBAL_CONTEXT + '#rank',
    onReady: rankSite,
    visitor: 'Signed In',
    credentialMode: 'session',
    prepareSessionOnEntry: true,
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const picker = await waitFor(
      async () => {
        const dialog = page.getByRole('dialog', { name: m.board_preview_board() });
        await expect(dialog).toBeVisible();
        return dialog;
      },
      { timeout: 20000 },
    );
    const choices = within(picker);
    await expect(choices.getByRole('button', { name: m.rank_saved_boards() })).toBeVisible();
    await expect(choices.getByRole('button', { name: m.rank_open_file() })).toBeVisible();
    await expect(choices.queryByText(m.rank_device_help())).toBeNull();
    await expect(canvasElement.querySelector('[data-board-layout]')).toBeNull();
  },
};

async function openDraft(ctx: Play, retry = false) {
  const { canvas, canvasElement, userEvent } = ctx;
  await fill(ctx);
  await userEvent.click(canvas.getByRole('button', { name: m.rank_review() }));
  const start = await canvas.findByRole('button', { name: m.board_start_thread() });
  if (retry) {
    await userEvent.click(start);
    await expect(await canvas.findByText(m.board_start_unavailable())).toBeVisible();
    await expect(canvas.getByText(entries[3]!)).toBeVisible();
    await expect(start).toBeEnabled();
  }
  await userEvent.click(start);
  const page = within(canvasElement.ownerDocument.body);
  const apply = await page.findByRole('button', { name: m.editor_apply() }, { timeout: 20000 });
  const dialog = within(apply.closest<HTMLElement>('[role="dialog"]')!);
  await expect(dialog.getByRole('textbox', { name: m.board_layout_title() })).toHaveValue(title);
  await userEvent.click(apply);
  await expect(
    await canvas.findByRole('button', { name: m.board_preview_edit({ name: m.board_layout_ranked() }) }),
  ).toBeVisible();
  await expect(canvas.getByRole('button', { name: m.own_drafts_publish() })).toBeDisabled();
}

const writer = { visitor: 'Signed In', credentialMode: 'session', prepareSessionOnEntry: true } as const;

export const AccountBoards: Story = {
  args: { ...writer, accountId: '00000000-0000-4000-8000-000000000042' },
};

export const DiscussionDraft: Story = {
  args: writer,
  tags: ['interaction'],
  play: (ctx) => openDraft(ctx),
};

export const RankSiteRetry: Story = {
  tags: ['interaction'],
  args: {
    ...writer,
    onReady: (visit: PageStoryContext) => {
      rankSite(visit);
      let first = true;
      return visit.router.history.block({
        blockerFn: ({ nextLocation }) => {
          if (!first || nextLocation.hash !== '#rank') return false;
          first = false;
          return true;
        },
      });
    },
  },
  play: (ctx) => openDraft(ctx, true),
};

export const LongBoard: Story = {
  play: async ({ canvasElement, canvas, userEvent }) => {
    await canvas.findByRole('textbox', { name: m.board_layout_title() }, { timeout: 15000 });
    const board = {
      ...createBoard('ranking'),
      title: 'A year of short stories',
      items: Array.from({ length: 200 }, (_, i) => ({ cell: 0, key: String(i + 1), label: 'Story ' + (i + 1) })),
    };
    const file = new File([JSON.stringify(boardInput(board))], 'winter.rezics-board.json', {
      type: 'application/json',
    });
    await userEvent.upload(canvasElement.querySelector<HTMLInputElement>('input[type=file][accept*="json"]')!, file);
    const last = await canvas.findByRole('button', {
      name: m.board_layout_select({ name: 'Story 200', number: 200, cell: m.board_layout_ranked() }),
    });
    last.scrollIntoView({ block: 'center' });
    last.focus();
    await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
    await expect(last).toHaveAccessibleName(
      m.board_layout_select({ name: 'Story 200', number: 199, cell: m.board_layout_ranked() }),
    );
  },
};

export const SaveAndReturn: Story = {
  tags: ['interaction'],
  play: async (context) => {
    const { canvas, canvasElement, userEvent } = context;
    const page = within(canvasElement.ownerDocument.body);
    await fill(context);
    const name = title + ' · ' + crypto.randomUUID().slice(0, 6);
    const field = canvas.getByRole('textbox', { name: m.board_layout_title() });
    await userEvent.clear(field);
    await userEvent.type(field, name);
    await userEvent.click(canvas.getByRole('button', { name: m.library_copy_save() }));
    await userEvent.click(await page.findByRole('button', { name: m.rank_save_device() }));
    await canvas.findByText(m.rank_saved());
    await userEvent.click(canvas.getByRole('button', { name: m.rank_new() }));
    await waitFor(() => expect(canvas.getByRole('textbox', { name: m.board_layout_title() })).toHaveValue(''));
    await userEvent.click(canvas.getByRole('button', { name: m.rank_saved_boards() }));
    await userEvent.click(await page.findByText(name));
    await waitFor(() => expect(canvas.getByRole('textbox', { name: m.board_layout_title() })).toHaveValue(name));
    await expect(canvas.getByRole('button', { name: select(3, 4) })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.rank_saved_boards() }));
    await userEvent.click(await page.findByRole('button', { name: m.library_remove() + ' ' + name }));
    await userEvent.click(page.getByRole('button', { name: m.library_remove() }));
    await waitFor(() => expect(page.queryByText(name)).not.toBeInTheDocument());
    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByRole('button', { name: select(3, 4) })).toBeVisible();
  },
};

export const SubjectAndText: Story = {
  tags: ['interaction'],
  play: async (context) => {
    const { canvas, canvasElement, userEvent } = context;
    const page = within(canvasElement.ownerDocument.body);
    await fill(context);
    await userEvent.click(canvas.getByRole('button', { name: m.rank_add_records() }));
    const { bookStorySubject } = await import('../../../kernel/fake/book-showcase');
    const search = await page.findByRole('combobox', { name: m.search_label() });
    await userEvent.type(search, bookStorySubject('rich').id);
    await userEvent.click(await page.findByRole('option', {}, { timeout: 10000 }));
    await userEvent.click(page.getByRole('button', { name: m.board_preview_add({ count: 1 }) }));
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-board-key]')).toHaveLength(5));
    await waitFor(() =>
      expect(
        canvasElement.querySelector('[data-board-key]:last-of-type [data-slot=subject-preview]'),
      ).not.toHaveAttribute('aria-busy', 'true'),
    );
  },
};

// The second appearance starts outside the numbered order. Its note travels with it.
export const FindRank: Story = {
  play: async ({ canvasElement, canvas, userEvent }) => {
    await canvas.findByRole('textbox', { name: m.board_layout_title() }, { timeout: 15000 });
    const name = entries[0]!;
    const board = {
      ...createBoard('ranking'),
      title,
      items: [
        ...entries.map((label, i) => ({ key: String(i), label, cell: 0 })),
        { key: 'audio', label: name, note: 'Audiobook', cell: -1 },
      ],
    };
    const file = new File([JSON.stringify(boardInput(board))], 'reading.rezics-board.json', {
      type: 'application/json',
    });
    await userEvent.upload(canvasElement.querySelector<HTMLInputElement>('input[type=file][accept*="json"]')!, file);
    await userEvent.click(
      await canvas.findByRole('button', {
        name: m.board_layout_select({ name, number: 1, cell: m.board_layout_pool() }),
      }),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.rank_find_action() }));
    const page = within(canvasElement.ownerDocument.body);
    const dialog = within(await page.findByRole('dialog', { name: m.rank_find_action() }));
    await userEvent.click(await dialog.findByRole('button', { name: /Audiobook/ }));
    await userEvent.click(dialog.getByRole('button', { name: /Audiobook/ }));
    await userEvent.click(dialog.getByRole('button', { name: /^#1 / }));
    await expect(dialog.getByRole('button', { name: m.rank_find_apply({ rank: 2 }) })).toBeVisible();
    await expect(dialog.getByText('Audiobook')).toBeVisible();
  },
};

const crew = ['Cove', 'Rowan', 'Tarn', 'Lark', 'Kestrel'];
function crewFile(kind: 'tier' | 'ranking', placements: number[], names = crew) {
  const board = {
    ...createBoard(kind),
    title: 'Harbour crew',
    items: names.map((label, i) => ({ key: 'crew-' + i, label, cell: placements[i]! })),
  };
  return new File([JSON.stringify(boardInput(board))], 'crew.rezics-board.json', { type: 'application/json' });
}

async function challenge({ canvas, canvasElement, userEvent }: Play, file: File) {
  await canvas.findByRole('textbox', { name: m.board_layout_title() }, { timeout: 15000 });
  await userEvent.upload(canvasElement.querySelector<HTMLInputElement>('input[type=file][accept*="json"]')!, file);
  await userEvent.click(await canvas.findByRole('button', { name: m.rank_challenge_action() }));
  return within(
    await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.rank_challenge_action() }),
  );
}

export const Challenge: Story = {
  play: async (ctx) => {
    const visit = await challenge(ctx, crewFile('ranking', [-1, -1, -1, -1, -1]));
    await ctx.userEvent.click(await visit.findByRole('button', { name: m.rank_challenge_guide() }));
    await ctx.userEvent.click(await visit.findByRole('button', { name: m.rank_challenge_start() }));
  },
};

export const ChallengeDisagreements: Story = {
  play: async (ctx) => {
    const visit = await challenge(ctx, crewFile('ranking', [0, 0, 0, 0, -1]));
    const compare = await visit.findByRole('button', { name: m.rank_challenge_compare() });
    await ctx.userEvent.upload(
      compare.parentElement!.querySelector<HTMLInputElement>('input[type=file]')!,
      crewFile('tier', [1, 0, 0, 2, -1], ['Cove', 'Rowan', 'Tarn', 'Kestrel', 'Gale']),
    );
    await ctx.userEvent.click(await visit.findByRole('button', { name: new RegExp('Cove') }));
  },
};

export const ChallengeGroup: Story = {
  play: async (ctx) => {
    const visit = await challenge(ctx, crewFile('ranking', [-1, -1, -1, -1, -1]));
    await ctx.userEvent.click(await visit.findByRole('button', { name: m.rank_circle_action() }));
    const dialog = await within(ctx.canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.rank_challenge_action(),
    });
    await ctx.userEvent.upload(dialog.querySelector<HTMLInputElement>('input[multiple]')!, [
      crewFile('ranking', [0, 0, 0, 0, -1]),
      crewFile('tier', [1, 0, 0, 2, -1], ['Cove', 'Rowan', 'Tarn', 'Kestrel', 'Gale']),
      // Lark ties Tarn here. Differences only should put Tarn ahead of Cove.
      crewFile('tier', [0, 0, 1, 1], ['Cove', 'Rowan', 'Tarn', 'Lark']),
    ]);
    await visit.findByText(m.rank_circle_count({ count: 3 }));
    await ctx.userEvent.click(visit.getByRole('button', { name: m.rank_circle_results() }));
  },
};

// A new book shifts Linen without reversing any of its shared pairs. The two Hollow editions trade places.
export const EarlierVersion: Story = {
  play: async (ctx) => {
    const titles = ['Hollow', 'Hollow', 'Reeds', 'Blue quay', 'Linen', 'Anchor', 'Low sun', 'Sails', 'Pebble', 'Glass'];
    function copy(month: string, order: number[], unplaced: number) {
      const board = {
        ...createBoard('ranking'),
        title: month,
        items: order.map((i) => ({
          key: 'edition-' + i,
          label: titles[i]!,
          cell: i === unplaced ? -1 : 0,
          ...(i < 2 && { note: i === 0 ? 'First edition' : 'Large print' }),
        })),
      };
      return new File([JSON.stringify(boardInput(board))], month + '.json', { type: 'application/json' });
    }
    const visit = await challenge(ctx, copy('December', [2, 3, 1, 0, 4, 5, 6, 7], 7));
    const compare = await visit.findByRole('button', { name: m.rank_history_compare() });
    await ctx.userEvent.upload(
      compare.parentElement!.querySelector<HTMLInputElement>('input[type=file]')!,
      copy('September', [8, 0, 3, 2, 1, 4, 6, 7, 9], 6),
    );
  },
};
