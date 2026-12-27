import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useRef, useState, type ComponentProps } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { PersonalEntry } from '@rezics/client';
import { entryTargetScope } from '../../../library/entry-title';
import { RichPrivateEntry } from '../../../library/rich-private-entry/view';
import { m } from '../../../paraglide/messages.js';
import { PatternStory } from '../../page';

const meta = {
  title: 'Library/Private Data/Private Priority Review',
  id: 'patterns-library-private-priority-review',
  parameters: { layout: 'padded', admitted: ['personal_library'] },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
type Scenario = 'reload' | 'conflict' | 'preservation' | 'stale' | 'uncertain' | 'retired';
const subject = { id: '0192f3a0-6c1e-7b2a-9d4e-000000000010', label: 'Kokoro' };
const initial: PersonalEntry = {
  subjectId: subject.id,
  annotationRevision: 4,
  note: 'Read the original edition next.',
  priority: 7,
  annotationUpdatedAt: '2026-01-01T00:00:00Z',
  sourceObservations: [
    {
      provider: 'reading-list',
      recordId: 'book-10',
      revision: 2,
      privacy: { status: 'unknown', sourceValue: 'friends-only' },
      sourceCreated: { status: 'known', value: '2025-01', precision: 'month', zone: 'unknown' },
      sourceUpdated: { status: 'absent' },
      recordedAt: '2026-01-01T00:00:00Z',
    },
  ],
};

// Stable illustrative receiver states; running-product/native evidence belongs to the controller walkthrough.
function Review({ scenario, value = initial }: { scenario: Scenario; value?: PersonalEntry }) {
  const entry = useRef(value);
  const unavailable = useRef(scenario === 'reload');
  const firstRequest = useRef<string | null>(null);
  const target =
    scenario === 'reload' || scenario === 'uncertain'
      ? {
          ...subject,
          label: [subject.label, entryTargetScope({ ...subject, type: 'bf:Instance', detail: '2018' })].join(' · '),
        }
      : subject;
  const [guard, setGuard] = useState({ incarnationId: subject.id, currentRevision: 3 });
  const transport = useMemo<NonNullable<ComponentProps<typeof RichPrivateEntry>['transport']>>(
    () => ({
      read: async ({ data }) => {
        if (data.subjectId !== subject.id) throw new Error('Unexpected private entry');
        if (unavailable.current) {
          unavailable.current = false;
          return { kind: 'unavailable' };
        }
        return {
          kind: 'ready',
          viewer: 'story-reader',
          csrfToken: 'story-csrf-token',
          credential: 'story-captured-credential',
          entry: entry.current,
        };
      },
      annotations: async ({ data }) => {
        if (scenario === 'uncertain') {
          if (firstRequest.current === null) {
            firstRequest.current = JSON.stringify(data);
            return { kind: 'uncertain' };
          }
          if (firstRequest.current !== JSON.stringify(data)) return { kind: 'denied' };
        }
        if (scenario === 'retired') return { kind: 'retired' };
        if (scenario === 'conflict') {
          entry.current = { ...entry.current, annotationRevision: 5, note: 'A newer note for the same entry.' };
          unavailable.current = true;
          return { kind: 'conflict' };
        }
        if (scenario === 'stale') {
          entry.current = { ...entry.current, note: 'A newer private note from another visit.' };
          setGuard({ incarnationId: '0192f3a0-6c1e-7b2a-9d4e-000000000011', currentRevision: 1 });
          return { kind: 'conflict' };
        }
        entry.current = {
          ...entry.current,
          annotationRevision: entry.current.annotationRevision + 1,
          note:
            data.body.note.op === 'set'
              ? data.body.note.value
              : data.body.note.op === 'clear'
                ? null
                : entry.current.note,
          priority:
            data.body.priority.op === 'set'
              ? data.body.priority.value
              : data.body.priority.op === 'clear'
                ? null
                : entry.current.priority,
        };
        return { kind: 'saved', entry: entry.current };
      },
      sourceCorrection: async () => ({ kind: 'uncertain' }),
    }),
    [scenario],
  );
  return (
    <PatternStory visitor="Signed In" path={`/subjects/${subject.id}/kokoro`}>
      <div className="mx-auto max-w-3xl">
        <RichPrivateEntry
          subject={target}
          session={{ state: 'signed-in', subject: 'story-reader', csrfToken: 'story-csrf-token' }}
          admitted
          returnTo={`/en/subjects/${subject.id}/kokoro`}
          entryGuard={guard}
          origin={{ lifetime: scenario, isCurrent: () => true, refreshEntry: async () => true }}
          transport={transport}
        />
      </div>
    </PatternStory>
  );
}

export const SimilarRecords: Story = {
  render: () => {
    const observation = initial.sourceObservations[0]!;
    const copies = ['a', 'b'].map((letter) => ({
      ...observation,
      recordId: `book/2025/private-import/${letter}/first-printing-000010`,
    }));
    return (
      <Review
        scenario="preservation"
        value={{
          ...initial,
          sourceObservations: [
            ...copies,
            { ...observation, sourceCreated: { status: 'absent' } },
            { ...copies[0]!, provider: 'second-shelf' },
          ],
        }}
      />
    );
  },
};

async function setRank(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const rank = await canvas.findByRole('textbox', { name: m.library_rich_entry_priority() });
  await userEvent.click(rank);
  await userEvent.clear(rank);
  await userEvent.type(rank, '1');
  await userEvent.click(canvas.getByRole('button', { name: m.library_annotation_review() }));
  await userEvent.click(canvas.getByRole('button', { name: m.library_rich_entry_save() }));
  return canvas;
}
export const Preservation: Story = {
  render: () => <Review scenario="preservation" />,
  play: async ({ canvasElement }) => {
    const canvas = await setRank(canvasElement);
    await expect(canvas.getByRole('textbox', { name: m.library_rich_entry_note() })).toHaveValue(initial.note);
    await expect(canvas.getByText('friends-only', { exact: false })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.library_rich_entry_clear_priority() }));
    await userEvent.click(canvas.getByRole('button', { name: m.library_annotation_review() }));
    await userEvent.click(canvas.getByRole('button', { name: m.library_rich_entry_save() }));
    await expect(canvas.getAllByText(m.library_rich_entry_unranked())[0]!).toBeVisible();
  },
};
export const ReloadPrivateDetails: Story = {
  name: 'Reload the private details of the 2018 edition',
  globals: { viewport: { value: 'phone390' } },
  render: () => <Review scenario="reload" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('button', { name: m.library_rich_entry_reload() })).toBeEnabled();
    await expect(canvas.getByText(/Kokoro.*2018/)).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.library_rich_entry_retry() })).toBeNull();
  },
};

export const InterruptedConflictRead: Story = {
  name: 'A failed refresh keeps a draft on the same entry',
  render: () => <Review scenario="conflict" />,
  play: async ({ canvasElement }) => {
    const canvas = await setRank(canvasElement);
    const retry = await canvas.findByRole('button', { name: m.library_rich_entry_reload() });
    await waitFor(() => expect(retry).toBeEnabled());
    await userEvent.click(retry);
    await expect(await canvas.findByRole('button', { name: m.library_rich_entry_review_latest() })).toBeEnabled();
    await expect(canvas.getByRole('textbox', { name: m.library_rich_entry_priority() })).toHaveValue('1');
    await expect(canvas.getByText('A newer note for the same entry.')).toBeVisible();
  },
};

export const StaleIncarnation: Story = {
  render: () => <Review scenario="stale" />,
  play: async ({ canvasElement }) => {
    const canvas = await setRank(canvasElement);
    await waitFor(() =>
      expect(canvas.getByRole('textbox', { name: m.library_rich_entry_note() })).toHaveValue(
        'A newer private note from another visit.',
      ),
    );
    await expect(canvas.getByRole('textbox', { name: m.library_rich_entry_priority() })).toHaveValue('7');
    await expect(canvas.queryByRole('button', { name: m.library_rich_entry_review_latest() })).toBeNull();
  },
};
export const Uncertain: Story = {
  render: () => <Review scenario="uncertain" />,
  globals: {},
  play: async ({ canvasElement }) => {
    const canvas = await setRank(canvasElement);
    const retry = await canvas.findByRole('button', { name: m.library_rich_entry_retry() });
    await expect(retry).toBeEnabled();
    await expect(retry).toHaveAccessibleDescription(/Kokoro.*2018/);
    await expect(canvas.getByText(m.library_rich_entry_uncertain())).toBeVisible();
  },
};
export const Retired: Story = {
  render: () => <Review scenario="retired" />,
  play: async ({ canvasElement }) => {
    const canvas = await setRank(canvasElement);
    await expect(await canvas.findByText(m.library_rich_entry_source_retired())).toBeVisible();
    await expect(canvas.queryByRole('textbox')).toBeNull();
  },
};
