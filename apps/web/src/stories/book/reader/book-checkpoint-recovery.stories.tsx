import { openReaderPanel } from '../../support/reader-panel';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { HostedBookCheckpoint } from '../../../books/reader/checkpoint';
import type { CheckpointView, CheckpointWrite } from '../../../books/reader/checkpoint-api';
import type { CheckpointTransport } from '../../../books/reader/checkpoint-intent';
import { HostedBookReader } from '../../../books/reader/hosted-book-reader';
import { createIllustrativeHostedBook, illustrativeBookIds as ids } from '../../../books/reader/illustrative-source';
import type { BookChapterAddress } from '../../../books/reader/source';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';

type Scenario =
  | 'saved'
  | 'unknown-save'
  | 'unknown-clear'
  | 'delayed-retry'
  | 'applied'
  | 'denied'
  | 'failed-read'
  | 'replaced-visit';
type Runtime = {
  book: ReturnType<typeof createIllustrativeHostedBook>;
  address: BookChapterAddress;
  transport: CheckpointTransport;
};

function recoveryTransport(
  scenario: Scenario,
  chapter: BookChapterAddress,
  pending: (complete: () => void) => void,
): CheckpointTransport {
  if (!('postId' in chapter.selection.body)) throw new Error('Expected an illustrative Post chapter');
  const saved: CheckpointView = {
    state: 'saved',
    subjectId: ids.subject,
    revision: '7',
    address: {
      catalogueId: chapter.publication.id,
      publicationRevisionId: chapter.publication.releaseRevisionId!,
      occurrenceId: chapter.selection.occurrenceId,
      targetPostId: chapter.selection.body.postId,
      targetRevisionId: chapter.selection.body.revisionId,
      targetSha256: chapter.selection.body.sha256,
      documentPosition: { blockId: `${chapter.selection.body.revisionId}-2`, offset: 4 },
    },
    resume: {
      availability: 'available',
      position: 0,
      title: 'Dawn / 黎明 · The observatory and the long journey home',
      targetPostId: chapter.selection.body.postId,
    },
  };
  let value: CheckpointView =
    scenario === 'saved' || scenario === 'unknown-clear'
      ? saved
      : { state: 'none', subjectId: ids.subject, revision: '0' };
  let reads = 0;
  let writes = 0;
  return {
    read: async () => {
      if (scenario === 'failed-read' && reads++ === 0) return { state: 'unavailable' };
      return { state: 'ready', value, csrfToken: 'illustrative-checkpoint-csrf' };
    },
    write: async ({ data: { command } }) => {
      const revision = String(BigInt(command.expectedRevision) + 1n);
      let next: CheckpointView = { state: 'none', subjectId: ids.subject, revision };
      if (command.kind === 'save') {
        const { bodyLanguage, ...address } = command.address;
        next = {
          ...saved,
          address: { ...address, ...(bodyLanguage === undefined ? {} : { bodyLanguage }) },
          revision,
        };
      }
      const result = { state: 'ready', value: next } as const;
      const first = writes++ === 0;
      if (scenario === 'denied') return { state: 'denied', access: 'denied' };
      if (scenario === 'applied') return { state: 'applied' };
      if (scenario === 'delayed-retry' && writes === 2) return { state: 'retry', retryAfterSeconds: 2 };
      if ((scenario === 'unknown-save' || scenario === 'unknown-clear' || scenario === 'delayed-retry') && first) {
        // Native may have applied it; only replaying the original command can settle its outcome.
        value = result.value;
        return { state: 'uncertain' };
      }
      if (scenario === 'replaced-visit' && first) {
        return new Promise<CheckpointWrite>((resolve) => pending(() => resolve(result)));
      }
      value = result.value;
      return result;
    },
  };
}

function CheckpointVisit({
  scenario,
  pending,
  reload,
}: {
  scenario: Scenario;
  pending: (complete: () => void) => void;
  reload: () => void;
}) {
  const locale = getLocale();
  const [runtime, setRuntime] = useState<Runtime | null>(null);
  useEffect(() => {
    let live = true;
    const book = createIllustrativeHostedBook('nested', true);
    void book.chapter().then((address) => {
      if (live) setRuntime({ book, address, transport: recoveryTransport(scenario, address, pending) });
    });
    return () => {
      live = false;
    };
  }, [scenario, locale, pending]);
  if (!runtime) return <p role="status">{m.book_reader_loading({}, { locale })}</p>;
  return (
    <HostedBookReader
      address={runtime.address}
      source={runtime.book.source}
      readingIdentity={runtime.book}
      locale={locale}
      renderCheckpoint={(page, isCurrent, position) => (
        <HostedBookCheckpoint
          page={page}
          isCurrent={isCurrent}
          position={position}
          locale={locale}
          viewer={ids.author}
          subjectId={ids.subject}
          transport={runtime.transport}
          reload={reload}
        />
      )}
    />
  );
}

function BookCheckpointRecovery({ scenario = 'saved' }: { scenario?: Scenario }) {
  const [client] = useState(() => {
    const value = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    value.setQueryData(['session'], {
      state: 'signed-in',
      subject: ids.author,
      csrfToken: 'illustrative-checkpoint-csrf',
    });
    return value;
  });
  useEffect(() => () => client.clear(), [client]);
  const [generation, setGeneration] = useState(0);
  const [pending, setPending] = useState(false);
  const late = useRef<(() => void) | null>(null);
  const [capturePending] = useState(() => (complete: () => void) => {
    late.current = complete;
    setPending(true);
  });
  return (
    <QueryClientProvider client={client}>
      <main className="min-w-0">
        {scenario === 'replaced-visit' ? (
          <aside className="fixed inset-x-2 bottom-2 z-50 flex flex-wrap justify-center gap-2">
            <Button variant="outline" disabled={!pending} onClick={() => setGeneration((value) => value + 1)}>
              Replace reading visit
            </Button>
            <Button
              variant="outline"
              disabled={!pending || generation === 0}
              onClick={() => {
                late.current?.();
                setPending(false);
              }}
            >
              Deliver retired response
            </Button>
          </aside>
        ) : null}
        <CheckpointVisit
          key={`${scenario}:${generation}:${getLocale()}`}
          scenario={generation === 0 ? scenario : 'unknown-save'}
          pending={capturePending}
          reload={() => setGeneration((value) => value + 1)}
        />
      </main>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Book/Reader/Checkpoint Recovery',
  id: 'interfaces-book-checkpoint-recovery',
  component: BookCheckpointRecovery,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Saved, unknown save/clear, failed observation and replaced visit. Native-format fixtures establish interface behavior only.',
      },
    },
  },
} satisfies Meta<typeof BookCheckpointRecovery>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Saved: Story = {
  args: { scenario: 'saved' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openReaderPanel(canvasElement, 'checkpoint-panel');
    const resume = await canvas.findByRole('link', { name: m.book_reader_checkpoint_resume() });
    const link = new URL(resume.getAttribute('href')!, canvasElement.ownerDocument.baseURI);
    await expect(link.searchParams.get('subject')).toBe(ids.subject);
    await expect(link.searchParams.get('release')).toBe(ids.release);
    await expect(link.searchParams.get('occurrence')).toBe(ids.first);
    await expect(link.searchParams.get('bodyPost')).toBe(ids.post);
    await expect(link.searchParams.get('bodyRevision')).toBe(ids.revision);
    const chapter = 'Dawn / 黎明 · The observatory and the long journey home';
    await expect(resume).toHaveAccessibleDescription(`${chapter} · ${m.book_reader_current_publication()}`);
    const name = m.book_reader_checkpoint_details();
    await userEvent.click(canvas.getByRole('button', { name }));
    const details = within(await within(canvasElement.ownerDocument.body).findByRole('dialog', { name }));
    await expect(details.getByText(chapter)).toBeVisible();
    await expect(details.getByRole('button', { name: m.book_reader_checkpoint_clear() })).toBeEnabled();
  },
};
export const DelayedRetry: Story = { args: { scenario: 'delayed-retry' } };
export const Applied: Story = { args: { scenario: 'applied' } };
export const Denied: Story = { args: { scenario: 'denied' } };

export const UnknownSave: Story = {
  args: { scenario: 'unknown-save' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openReaderPanel(canvasElement, 'checkpoint-panel');
    const save = await canvas.findByRole('button', { name: m.book_reader_checkpoint_save() });
    await userEvent.click(save);
    const replay = await canvas.findByRole('button', { name: m.book_reader_checkpoint_retry_save() });
    await expect(save).toBeDisabled();
    await expect(canvas.getByText(m.book_reader_checkpoint_observed_none())).toBeVisible();
    await userEvent.click(replay);
    await canvas.findByText(m.book_reader_checkpoint_saved());
    await expect(canvas.getByRole('button', { name: m.book_reader_checkpoint_details() })).toBeVisible();
  },
};
export const UnknownClear: Story = {
  args: { scenario: 'unknown-clear' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openReaderPanel(canvasElement, 'checkpoint-panel');
    await canvas.findByRole('link', { name: m.book_reader_checkpoint_resume() });
    const name = m.book_reader_checkpoint_details();
    await userEvent.click(canvas.getByRole('button', { name }));
    const details = within(await within(canvasElement.ownerDocument.body).findByRole('dialog', { name }));
    await userEvent.click(details.getByRole('button', { name: m.book_reader_checkpoint_clear() }));
    const replay = await canvas.findByRole('button', { name: m.book_reader_checkpoint_retry_clear() });
    await expect(canvas.getByRole('button', { name: m.book_reader_checkpoint_save() })).toBeDisabled();
    await userEvent.click(replay);
    await expect(await canvas.findByText(m.book_reader_checkpoint_cleared())).toBeVisible();
  },
};
export const FailedRead: Story = {
  args: { scenario: 'failed-read' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openReaderPanel(canvasElement, 'checkpoint-panel');
    await userEvent.click(await canvas.findByRole('button', { name: m.book_reader_checkpoint_retry_read() }));
    await expect(await canvas.findByText(m.book_reader_checkpoint_none())).toBeVisible();
  },
};
export const ReplacedVisit: Story = {
  args: { scenario: 'replaced-visit' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openReaderPanel(canvasElement, 'checkpoint-panel');
    await userEvent.click(await canvas.findByRole('button', { name: m.book_reader_checkpoint_save() }));
    await canvas.findByText(m.book_reader_checkpoint_saving());
    await userEvent.click(canvas.getByRole('button', { name: 'Replace reading visit' }));
    await canvas.findByText(m.book_reader_checkpoint_none());
    await userEvent.click(canvas.getByRole('button', { name: 'Deliver retired response' }));
    await expect(canvas.queryByText(m.book_reader_checkpoint_saved())).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.book_reader_checkpoint_resume() })).toBeNull();
  },
};
