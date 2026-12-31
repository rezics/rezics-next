import type { Meta, StoryObj } from '@storybook/react-vite';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Suspense, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { defaultStoryAdmissions } from '../../../../.storybook/admissions';
import { InteractiveClient } from '../../../interactive/context';
import { m } from '../../../paraglide/messages.js';
import { sessionQuery } from '../../../session/query';
import { InlinePostEditor, PostComposer } from '../../../threads/composer';
import { PageStory, PatternStory, newThreadReady } from '../../page';
import { ThreadReadingPreview } from '../threads/thread-reading-preview';
import { interactiveId } from '../../content/studio/studio-interactive-fixture';
import { authorExample, destination, opening, presentation } from './interactive-post-fixture';

const meta = {
  title: 'Community/Authoring/Interactive posts',
  id: 'pages-community-interactive-author',
  parameters: {
    layout: 'fullscreen',
    admitted: [...defaultStoryAdmissions, 'interactive_post.begin', 'interactive_post.admission'],
    docs: {
      description: {
        component:
          'Invited writers use the discussion editor. Files are packaged locally. The supplied transport keeps uploads in this visit and approves submissions on refresh. Launch requires the separate renderer. Ordinary sessions see no interactive controls.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function NewDiscussion({ interrupted = false }: { interrupted?: boolean }) {
  const [call] = useState(() => authorExample(interrupted));
  return (
    <InteractiveClient.Provider value={call}>
      <PageStory visitor="Signed In" credentialMode="session" path={`/discussions/new/${PAGE_GLOBAL_CONTEXT}`} />
    </InteractiveClient.Provider>
  );
}

function ExistingPost({ draft }: { draft: boolean }) {
  useSuspenseQuery(sessionQuery);
  const [call] = useState(() => authorExample());
  const [commands, setCommands] = useState<unknown[]>([]);
  const { postId, threadId, baseRevisionId } = destination;
  const send = async (command: unknown) => {
    setCommands((events) => [...events, command]);
    return { ok: false as const, reason: 'unavailable' as const };
  };
  return (
    <InteractiveClient.Provider value={call}>
      <main className="mx-auto min-w-0 max-w-3xl space-y-4 p-4">
        <h1 className="text-xl font-semibold">Ferry crossings in winter</h1>
        <InlinePostEditor
          {...(draft
            ? { ownDraftContext: { postId, threadId, subjectIds: [] }, onPublish: send, allowPublish: true }
            : { publishedPostId: postId })}
          interactiveEdit={{ presentation }}
          initialTitle="Ferry crossings in winter"
          initialBody={opening}
          revisionId={baseRevisionId}
          idempotencyKey={interactiveId(601)}
          containerId={threadId}
          onCancel={() => undefined}
          onSubmit={send}
          onSuccess={() => undefined}
        />
        {!draft && (
          <PostComposer
            initialKey={interactiveId(602)}
            initialBody={opening}
            localDraft={false}
            containerId={threadId}
            replyTargetId={postId}
            interactive={{}}
            onSubmit={send}
            onSuccess={() => undefined}
          />
        )}
        <output aria-label="Submitted commands" className="block max-h-60 overflow-auto text-sm wrap-anywhere">
          {commands.length ? JSON.stringify(commands) : ''}
        </output>
      </main>
    </InteractiveClient.Provider>
  );
}

function EditExample({ draft = false }: { draft?: boolean }) {
  return (
    <PatternStory visitor="Signed In">
      <Suspense fallback={null}>
        <ExistingPost draft={draft} />
      </Suspense>
    </PatternStory>
  );
}

export const Discussion: Story = { render: () => <NewDiscussion /> };
function PilotThread() {
  const [call] = useState(() => authorExample());
  return (
    <InteractiveClient.Provider value={call}>
      <ThreadReadingPreview state="interactive" shell />
    </InteractiveClient.Provider>
  );
}

export const ReplyInDiscussion: Story = { render: () => <PilotThread /> };
export const ReplyAndRevision: Story = { render: () => <EditExample /> };
export const AccountDraft: Story = { render: () => <EditExample draft /> };
export const InterruptedUpload: Story = { render: () => <NewDiscussion interrupted /> };

export const OrdinaryWriter: Story = {
  parameters: { admitted: defaultStoryAdmissions },
  render: () => <NewDiscussion />,
  play: async ({ canvasElement }) => {
    await newThreadReady({ canvasElement });
    const page = within(canvasElement);
    await page.findByRole('textbox', { name: m.thread_new_body_label() });
    await expect(page.queryByRole('button', { name: m.interactive_author_add() })).toBeNull();
    await expect(page.queryByRole('link', { name: m.interactive_author_submissions() })).toBeNull();
  },
};

export const ResumeAndReview: Story = {
  tags: ['interaction', '!dev'],
  render: () => <NewDiscussion interrupted />,
  play: async ({ canvasElement }) => {
    await newThreadReady({ canvasElement });
    const page = within(canvasElement);
    const press = async (name: string) => {
      await userEvent.click(await page.findByRole('button', { name }, { timeout: 10_000 }));
    };
    const title = page.getByRole('textbox', { name: m.thread_title_label() });
    await userEvent.type(title, 'Winter crossings');
    await userEvent.click(await page.findByRole('textbox', { name: m.thread_new_body_label() }));
    await userEvent.keyboard('The crossing takes twelve minutes by ferry.');
    const publish = page.getByRole('button', { name: m.own_drafts_publish() });
    await press(m.interactive_author_add());
    await expect(publish).toBeDisabled();
    const html = await page.findByRole('textbox', { name: 'HTML' }, { timeout: 10_000 });
    await userEvent.type(html, 'Twelve minutes by ferry');
    await press(m.interactive_author_check());
    await press(m.interactive_author_upload());
    await page.findByText(m.interactive_author_error());
    await press(m.interactive_author_resume());
    await userEvent.click(await page.findByRole('checkbox', { name: m.interactive_author_confirm() }));
    await press(m.interactive_author_submit());
    await expect(publish).toBeDisabled();
    await press(m.interactive_author_refresh());
    await waitFor(() => expect(publish).toBeEnabled());
    await userEvent.type(title, ' in January');
    await expect(publish).toBeDisabled();
    await expect(page.getByText(m.interactive_author_changed())).toBeVisible();
  },
};
