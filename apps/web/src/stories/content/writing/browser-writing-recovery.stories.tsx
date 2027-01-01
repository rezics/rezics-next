import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { AuthoringRecoveryExample, originalRequestJourney } from '../../community/posts/post-editor.stories';
import { useState } from 'react';
import { documentText, fromPlainText } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import {
  LocalWritingDraftControls,
  WritingToolsDialog,
  useLocalWritingDraft,
} from '../../../threads/local-writing-draft-controls';
import {
  BrowserWritingStore,
  type WritingPayload,
  prepareWriting,
  writingIndexKey,
  writingScope,
  type WritingStorage,
} from '../../../threads/local-writing-draft';
import { m } from '../../../paraglide/messages.js';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';

type Scenario = 'writing' | 'preview' | 'unknown' | 'storage' | 'corrupt' | 'attachments';
class PreparedStorage implements WritingStorage {
  values = new Map<string, string>();
  denied = false;
  getItem(key: string) {
    if (this.denied) throw new Error('Prepared storage denial');
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    if (this.denied) throw new Error('Prepared storage denial');
    this.values.set(key, value);
  }
  removeItem(key: string) {
    if (this.denied) throw new Error('Prepared storage denial');
    this.values.delete(key);
  }
}
const actor = 'prepared-writer';
const scope = writingScope({ containerId: 'prepared-thread' })!;
const initialText = 'A private unsent thought. 私の下書き。\n\nA second paragraph to keep after reloading.';

function Example({ scenario, long }: { scenario: Scenario; long: boolean }) {
  const [storage] = useState(() => {
    const value = new PreparedStorage();
    if (['preview', 'unknown', 'attachments'].includes(scenario)) {
      const store = new BrowserWritingStore(value, () => Date.UTC(2026, 10, 1, 10));
      const payload = prepareWriting(
        long ? 'A very long title with multilingual writing and room for wrapping. '.repeat(8) : '',
        fromPlainText(initialText, 'blocks'),
      );
      payload.attachmentRepair = scenario === 'attachments';
      const result = store.save(actor, scope, payload, null);
      if ('saved' in result && scenario === 'unknown') store.mark(result.saved, 'unknown');
    }
    if (scenario === 'corrupt') value.values.set(writingIndexKey, '{broken');
    value.denied = scenario === 'storage';
    return value;
  });
  const [epoch, setEpoch] = useState(0);
  const [retired, setRetired] = useState(false);
  const [store] = useState(() => new BrowserWritingStore(storage));
  const [exportOpen, setExportOpen] = useState(false);
  const [body, setBody] = useState(() =>
    fromPlainText(
      scenario === 'preview'
        ? 'Another paragraph already in this editor.'
        : scenario === 'storage' || scenario === 'corrupt'
          ? initialText
          : '',
      'blocks',
    ),
  );
  const [title, setTitle] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [notice, setNotice] = useState(false);
  const [owner, setOwner] = useState(() => new AbortController());
  const onRestore = (payload: WritingPayload) => {
    setTitle(payload.title);
    setBody(payload.body);
    setNotice(payload.attachmentRepair);
  };
  const { draft, read, state } = useLocalWritingDraft(
    {
      actor,
      scope,
      title,
      body,
      signal: owner.signal,
      current: () => !owner.signal.aborted,
      admitted: !retired,
      live: () => ({ title, body }),
      suspended: unknown,
      restoreDisabled: false,
      flushEditor: () => !unknown,
      onRestore,
    },
    store,
  );
  const reload = () => {
    owner.abort();
    setOwner(new AbortController());
    setBody(fromPlainText('', 'blocks'));
    setTitle('');
    setUnknown(false);
    setConfirmed(false);
    setNotice(false);
    setEpoch((value) => value + 1);
  };
  return (
    <div className="w-full min-w-0">
      <main className="min-h-screen min-w-0 space-y-4 bg-background p-4 text-foreground">
        <p className="rounded border border-border p-3 text-sm">
          This example uses isolated storage and a signed-in writer. The controls simulate a reload, account changes and
          submission outcomes without sending a request.
        </p>
        {retired ? (
          <p role="alert">{m.thread_authoring_session_changed()}</p>
        ) : (
          <>
            <label className="block">
              {m.thread_title_label()}
              <Input className="w-full" value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <label className="block">
              {m.thread_new_body_label()}
              <Textarea
                className="min-h-40 w-full"
                value={documentText(body)}
                onChange={(event) => setBody(fromPlainText(event.target.value, 'blocks'))}
              />
            </label>
            {draft ? (
              <LocalWritingDraftControls
                key={epoch}
                draft={draft}
                read={read}
                suspended={unknown}
                restoreDisabled={false}
                onRestore={onRestore}
              />
            ) : null}
            {state?.pending && <p role="status">{m.thread_draft_unknown()}</p>}
            {exportOpen && (
              <WritingToolsDialog
                mode="export"
                source={read()}
                signal={owner.signal}
                onClose={() => setExportOpen(false)}
                onClear={() => {}}
              />
            )}
            {notice ? <p role="status">{m.thread_draft_attachments()}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button onClick={reload}>Prepared reload</Button>
              <Button onClick={() => setExportOpen(true)}>{m.thread_draft_export()}</Button>
              <output aria-label="Prepared storage">{state?.saved?.state ?? 'empty'}</output>
              <Button
                onClick={() => {
                  if (draft?.beginSubmission()) {
                    draft.settle('success');
                    setBody(fromPlainText('', 'blocks'));
                    setTitle('');
                    setConfirmed(true);
                  }
                }}
              >
                Prepared confirmed submit
              </Button>
              <Button
                onClick={() => {
                  if (draft?.beginSubmission()) {
                    draft.settle('unknown');
                    setUnknown(true);
                  }
                }}
              >
                Prepared lost response
              </Button>
              <Button
                onClick={() => {
                  if (draft?.beginSubmission()) draft.settle('refused');
                }}
              >
                Prepared refusal
              </Button>
              <Button
                onClick={() => {
                  owner.abort();
                  setRetired(true);
                }}
              >
                Prepared account away/back
              </Button>
            </div>
            {confirmed ? <p role="status">Confirmed submission removed its browser copy.</p> : null}
          </>
        )}
      </main>
    </div>
  );
}

const meta = {
  title: 'Content/Writing/Browser Writing Recovery',
  id: 'authoring-browser-writing-recovery',
  tags: ['interaction'],
  component: Example,
  parameters: { layout: 'fullscreen' },
  args: { scenario: 'writing', long: false },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
const journey: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const view = within(canvasElement);
  const body = await view.findByRole('textbox', { name: m.thread_new_body_label() });
  await userEvent.click(body);
  await userEvent.paste(initialText);
  await waitFor(() => expect(view.getByLabelText('Prepared storage')).toHaveTextContent('unsent'), { timeout: 3000 });
  await expect(view.queryByText(m.thread_draft_heading())).toBeNull();
  await userEvent.click(view.getByRole('button', { name: 'Prepared reload' }));
  await waitFor(() => expect(body).toHaveValue(initialText));
  await expect(view.queryByRole('button', { name: m.thread_draft_restore() })).toBeNull();
  await userEvent.click(view.getByRole('button', { name: m.thread_draft_export() }));
  const exported = await screen.findByRole('textbox', { name: m.thread_draft_export_hint() });
  await waitFor(() => expect(exported).toHaveFocus());
  await expect(exported).toHaveValue(initialText);
  await userEvent.keyboard('{Escape}');
  await userEvent.click(view.getByRole('button', { name: 'Prepared confirmed submit' }));
  await userEvent.click(view.getByRole('button', { name: 'Prepared reload' }));
  await expect(body).toHaveValue('');
  await expect(view.getByLabelText('Prepared storage')).toHaveTextContent('empty');
};
export const Journey: Story = { play: journey };

export const LongPreviewKeyboardDiscard: Story = {
  args: { scenario: 'preview', long: true },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const discard = await view.findByRole('button', { name: m.thread_draft_discard() });
    discard.focus();
    await userEvent.keyboard('{Enter}');
    await expect(view.queryByRole('button', { name: m.thread_draft_restore() })).not.toBeInTheDocument();
  },
};
export const UnknownNeverReplays: Story = {
  args: { scenario: 'unknown' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.thread_draft_unknown());
    await expect(view.getByRole('textbox', { name: m.thread_new_body_label() })).toHaveValue('');
    await userEvent.click(view.getByRole('button', { name: 'Prepared refusal' }));
    await expect(view.queryByRole('button', { name: m.thread_draft_restore() })).toBeNull();
    await expect(view.getByRole('textbox', { name: m.thread_new_body_label() })).toHaveValue('');
  },
};
export const StorageDeniedExport: Story = {
  args: { scenario: 'storage' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.thread_draft_storage_error());
    await userEvent.click(view.getByRole('button', { name: m.thread_draft_export() }));
    await expect(await screen.findByRole('textbox', { name: m.thread_draft_export_hint() })).toHaveValue(initialText);
  },
};
export const CorruptStorage: Story = { args: { scenario: 'corrupt' } };
export const AttachmentRepair: Story = {
  args: { scenario: 'attachments' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.thread_draft_attachments());
    await expect(view.getByRole('textbox', { name: m.thread_new_body_label() })).toHaveValue(initialText);
  },
};
export const AwayBackRedactsPreview: Story = {
  args: { scenario: 'preview' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByRole('button', { name: m.thread_draft_restore() });
    await userEvent.click(view.getByRole('button', { name: 'Prepared account away/back' }));
    await expect(view.queryByText(initialText)).not.toBeInTheDocument();
    await view.findByText(m.thread_authoring_session_changed());
  },
};

export const LateAcknowledgementRetainsNewerWriting: Story = {
  render: () => <AuthoringRecoveryExample />,
  play: async (context) => {
    await originalRequestJourney('reply')(context);
    const view = within(context.canvasElement);
    await userEvent.click(view.getByRole('button', { name: m.thread_recovery_complete() }));
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: m.thread_authoring_stay() }));
    await expect(view.getByRole('textbox', { name: m.thread_reply_label() })).toHaveTextContent('Newer working words.');
    await expect(view.queryByText('Prepared deliberate completion')).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.thread_recovery_complete() }));
    const confirmation = await screen.findByRole('alertdialog');
    await userEvent.click(within(confirmation).getByRole('button', { name: m.thread_authoring_discard() }));
    await view.findByText('Prepared deliberate completion');
    await expect(view.getByLabelText('Prepared command count')).toHaveTextContent('2');
  },
};
