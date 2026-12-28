import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useMemo, useRef, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { AppShell } from '../shell/shell';
import { PatternStory } from '../stories/page';
import {
  EPISODE_RETAINED_PAGE,
  redactedRow,
  type ChecklistRow,
  type ChecklistViewerBinding,
} from './episode-checklist/contract';
import { EpisodeChecklistVisit } from './episode-checklist/visit';
import { readyVisit } from './episode-checklist/controller';
import type { EpisodeSender } from './episode-checklist/commands';

const sessionId = '0192f3a0-6c1e-7b2a-9d4e-000000000020';
const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const episodeId = '019a1b2c-3d4e-7f00-8a00-000000000001';
const viewerId = '0192f3a0-6c1e-7b2a-9d4e-0000000000aa';

type Example = 'mixed' | 'detached' | 'sparse' | 'uncertain' | 'large';

const episodeCount = 243;
const cursorPrefix = 'illustrative-episode-page:';
function largePage(start: number) {
  const end = Math.min(start + EPISODE_RETAINED_PAGE, episodeCount);
  const rows = Array.from({ length: end - start }, (_, offset): ChecklistRow => {
    const number = start + offset + 1;
    return {
      episodeSubjectId: `019a1b2c-3d4e-7f00-8a00-${String(number).padStart(12, '0')}`,
      completed: true,
      membership: number % 11 === 0 ? 'detached' : 'member',
      ordinal: String(number),
      label: `Recorded episode ${number}`,
      source: 'retained',
    };
  });
  return { rows, next: end < episodeCount ? `${cursorPrefix}${end}` : null, revision: 3 };
}

function row(
  id: string,
  completed: boolean,
  membership: 'member' | 'detached',
  source: ChecklistRow['source'] = 'retained',
): ChecklistRow {
  return {
    episodeSubjectId: id,
    completed,
    membership,
    ordinal: 'Special 2',
    label: 'The Lantern Episode',
    source,
  };
}

function mixedPage(): ChecklistRow[] {
  const episode = (number: number, completed = false, membership: 'member' | 'detached' = 'member') =>
    row(episodeId.slice(0, -1) + number, completed, membership, 'inspect');
  return [
    ...[1, 2, 3].map((number) => ({ ...episode(number), ordinal: '4' })),
    { ...episode(4, true), ordinal: 'SP 1', label: 'Midnight Station' },
    redactedRow(),
    episode(5),
    { ...episode(6, false, 'detached'), ordinal: 'SP 3', label: null },
    { ...episode(7, true, 'detached'), ordinal: 'SP 4', label: null },
  ];
}

function binding(locale: string): ChecklistViewerBinding {
  return { viewer: viewerId, locale, subjectId, sessionId, revision: 3 };
}

function EpisodeChecklistExample({ example = 'detached' }: { example?: Example }) {
  const locale = getLocale();
  const currentBinding = useMemo(() => binding(locale), [locale]);
  const initial = useMemo(() => {
    if (example === 'mixed') return { ...readyVisit(currentBinding, mixedPage()), catalogue: { next: null } };
    if (example === 'large') {
      const first = largePage(0);
      return readyVisit(currentBinding, first.rows, { membership: 'admitted', retainedNext: first.next });
    }
    const initialRows =
      example === 'sparse'
        ? [row(episodeId, true, 'detached')]
        : example === 'uncertain'
          ? [row(episodeId, false, 'member', 'membership')]
          : [row(episodeId, true, 'detached')];
    return readyVisit(currentBinding, initialRows, {
      membership: 'admitted',
      retainedNext: example === 'sparse' ? 'opaque:cursor/first-page' : null,
    });
  }, [currentBinding, example]);
  const attempts = useRef<Parameters<EpisodeSender>[0][]>([]);
  const [continuedCursor, setContinuedCursor] = useState<string>();
  const [exactReplay, setExactReplay] = useState(false);
  const sender = useCallback<EpisodeSender>(
    async (input) => {
      attempts.current.push(input);
      setExactReplay(attempts.current.length === 2 && JSON.stringify(attempts.current[0]) === JSON.stringify(input));
      if (example === 'uncertain' && attempts.current.length === 1) throw new Error('Illustrative lost response');
      return { ok: true, revision: input.revision + 1 };
    },
    [example],
  );
  const continueRetained = useCallback(async (cursor?: string) => {
    setContinuedCursor(cursor);
    if (cursor?.startsWith(cursorPrefix)) return largePage(Number(cursor.slice(cursorPrefix.length)));
    if (cursor === 'opaque:cursor/first-page') {
      return { rows: [], next: 'opaque:cursor/after-sparse-page', revision: 3 };
    }
    return { rows: [row(episodeId, true, 'detached')], next: null, revision: 3 };
  }, []);

  return (
    <PatternStory visitor="Signed In" path={`/library/progress/${sessionId}`}>
      <AppShell>
        <div className="mx-auto w-full max-w-4xl space-y-6 p-4 sm:p-8">
          <h1 className="text-3xl font-semibold">Series progress</h1>
          <p className="text-sm text-muted-foreground">
            Illustrative checklist fixture; no native response was recorded.
          </p>
          <EpisodeChecklistVisit
            binding={currentBinding}
            credential={() => ({ 'X-CSRF-Token': 'illustrative-only' })}
            isCurrent={() => true}
            sender={sender}
            initial={initial}
            {...(example === 'mixed'
              ? {
                  inspect: async (ids: readonly string[]) => {
                    const rows = mixedPage().filter(
                      (item) => item.episodeSubjectId && ids.includes(item.episodeSubjectId),
                    );
                    for (const { intent } of attempts.current) {
                      for (const item of rows) {
                        const id = item.episodeSubjectId!;
                        if (intent.kind === 'clear' || intent.remove.includes(id)) item.completed = false;
                        else if (intent.add.includes(id)) item.completed = true;
                      }
                    }
                    return { rows, revision: currentBinding.revision + attempts.current.length };
                  },
                }
              : {})}
            {...(example === 'uncertain'
              ? {
                  inspect: async () => {
                    const sent = attempts.current.at(-1)!;
                    const marked = sent.intent.kind === 'patch' && sent.intent.add.includes(episodeId);
                    return { rows: [row(episodeId, marked, 'member', 'inspect')], revision: sent.revision + 1 };
                  },
                }
              : {})}
            {...(example === 'sparse' || example === 'large' ? { continueRetained } : {})}
          />
          <div data-testid="episode-story-replay" data-exact={String(exactReplay)} />
          <div data-testid="episode-story-cursor" data-value={continuedCursor ?? ''} />
        </div>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Library/Progress/Episode Checklist',
  id: 'pages-library-canonical-episode-checklist',
  component: EpisodeChecklistExample,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Illustrative default-visit states supplied by local fixtures. They do not claim recorded native reads or writes.',
      },
    },
  },
} satisfies Meta<typeof EpisodeChecklistExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const MixedCataloguePage: Story = {
  args: { example: 'mixed' },
};

export const RetainedDetachedCompletion: Story = {
  args: { example: 'detached' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const retained = await canvas.findByRole('listitem');
    await expect(retained).toHaveTextContent('The Lantern Episode');
    await expect(retained).toHaveTextContent(m.library_progress_episodes_detached());
    await expect(canvas.getByRole('checkbox')).toBeEnabled();
  },
};

export const SparseNextPage: Story = {
  args: { example: 'sparse' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_progress_episodes_continue() }));
    await expect(await canvas.findByText(m.library_progress_episodes_empty())).toBeVisible();
    await expect(canvas.queryAllByRole('listitem')).toHaveLength(0);
    await expect(canvas.getByRole('button', { name: m.library_progress_episodes_continue() })).toBeVisible();
    await expect(canvas.getByTestId('episode-story-cursor')).toHaveAttribute('data-value', 'opaque:cursor/first-page');
  },
};

export const UncertainExactReplay: Story = {
  args: { example: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('checkbox'));
    await userEvent.click(await canvas.findByRole('button', { name: m.library_progress_episodes_apply() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.library_progress_confirm_correction() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.library_progress_measures_retry() }));
    await canvas.findByText(m.library_progress_episodes_accepted());
    await expect(await canvas.findByRole('checkbox', { checked: true })).toBeEnabled();
    await expect(canvas.getByTestId('episode-story-replay')).toHaveAttribute('data-exact', 'true');
  },
};

export const LargeChecklist: Story = {
  args: { example: 'large' },
};

export const LargeChecklistPagination: Story = {
  tags: ['!dev'],
  args: { example: 'large' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Recorded episode 1', { exact: true })).toBeVisible();
    const next = () => userEvent.click(canvas.getByRole('button', { name: m.library_progress_episodes_continue() }));
    await next();
    await expect(await canvas.findByText('Recorded episode 21', { exact: true })).toBeVisible();
    await expect(canvas.queryByText('Recorded episode 1', { exact: true })).toBeNull();
    for (let episode = 41; episode <= 241; episode += EPISODE_RETAINED_PAGE) {
      await next();
      await canvas.findByText(new RegExp(`^Recorded episode ${episode}(?:$| ·)`));
    }
    await expect(await canvas.findByText('Recorded episode 243', { exact: true })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.library_progress_episodes_continue() })).toBeNull();
  },
};
