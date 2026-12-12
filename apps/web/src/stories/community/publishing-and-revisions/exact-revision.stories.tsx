import type { Meta, StoryObj } from '@storybook/react-vite';
import { createKernelClient } from '@rezics/client';
import { expect, userEvent, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { PageStory } from '../../page';
import recordedRevisions from '../../../kernel/recorded/thread-history-revisions.json';
import { ExactRevisionExample } from './exact-revision/example';
import { current, exactRevisionViewports, id, identity, ready, selected } from './exact-revision/fixture';
import * as pattern from './exact-revision/exact-revision-workflow.stories';
import { loadExactRevision } from '../../../threads/exact-revision';
import type { DocumentImagePresentation } from '../../../threads/document-media';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import recordedSubject from '../../../kernel/recorded/subject.json';

const meta = {
  title: 'Community/Publishing and Revisions/Exact Revision Page',
  id: 'pages-community-exact-revision',
  component: ExactRevisionExample,
  parameters: { layout: 'fullscreen', viewport: { options: exactRevisionViewports } },
  args: { initial: ready, shell: true },
} satisfies Meta<typeof ExactRevisionExample>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SelectedRevision: Story = {
  ...pattern.SelectedRevision,
  play: async (context) => {
    await pattern.SelectedRevision.play?.(context);
    const canvas = within(context.canvasElement);
    const details = canvas.getByRole('button', { name: m.thread_provenance_heading() });
    await expect(details).toHaveAttribute('aria-expanded', 'false');
    details.focus();
    await userEvent.keyboard('{Enter}');
    await expect(details).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByText(selected.revisionId, { exact: true })).toBeVisible();
    await expect(canvas.getByText(m.discussion_provenance_details_subject_unavailable())).toBeVisible();
    await userEvent.click(canvas.getByText(m.discussion_provenance_details_heading()));
    const number = new Intl.NumberFormat(getLocale());
    const vote = selected.voteCitation!;
    await expect(
      canvas.getByText(
        m.thread_provenance_vote({
          units: number.format(vote.units),
          questionId: vote.questionId,
          revision: number.format(vote.revision),
        }),
      ),
    ).toBeVisible();
  },
};
export const LongDocument: Story = { ...pattern.LongDocument };
export const Unavailable: Story = {
  ...pattern.Unavailable,
  play: async (context) => {
    await pattern.Unavailable.play?.(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: m.exact_revision_heading() })).toBeVisible();
    await expect(canvas.queryByText('The original edition leaves room for the reader to pause.')).toBeNull();
  },
};
export const Loading: Story = { ...pattern.Loading };
export const NativeRetry: Story = { ...pattern.NativeRetry };
export const DifferentCurrentHead: Story = { ...pattern.DifferentCurrentHead };

const longSubjectId = `${id(70)}-unresolved-${'reference-'.repeat(10)}`;
const longQuestionId = `${id(71)}-question-${'citation-'.repeat(9)}`;
export const LongSourceReferences: Story = {
  args: {
    initial: {
      ...ready,
      revision: {
        ...selected,
        subjectIds: [longSubjectId],
        voteCitation: { ...selected.voteCitation!, questionId: longQuestionId, revision: 123456789 },
      },
    },
  },
  parameters: {
    docs: {
      description: {
        story:
          'Constructed immutable revision example with long unresolved source IDs for the 390px and 1280px viewports; it is not native response or authorization evidence.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: m.exact_revision_heading() })).toBeVisible();
    const details = canvas.getByRole('button', { name: m.thread_provenance_heading() });
    await expect(details).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(details);
    await expect(canvas.getByText(m.discussion_provenance_details_subject_unavailable())).toBeVisible();
    await userEvent.click(canvas.getByText(m.discussion_provenance_details_heading()));
    await expect(canvas.getByText(m.thread_provenance_subject_reference({ id: longSubjectId }))).toBeVisible();
    await expect(canvas.getByText((text) => text.includes(longQuestionId))).toBeVisible();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};

export const DocumentMediaUnavailable: Story = {
  args: {
    initial: {
      ...ready,
      revision: {
        ...selected,
        mediaIds: [id(60)],
        body: {
          ...selected.body,
          doc: {
            ...selected.body.doc,
            content: [
              ...(selected.body.doc.content ?? []),
              { type: 'image', attrs: { id: 'edition-image', src: id(60), alt: 'A quiet reading room' } },
            ],
          },
        },
      },
    },
  },
};

// Constructed native responses reuse the existing derivative fixture; they establish no native authorization proof.
const cover = recordedSubject.summary.cover;
const image: DocumentImagePresentation = {
  id: cover.media,
  containerId: selected.threadId,
  digest: '0'.repeat(64),
  width: cover.width,
  height: cover.height,
  variants: [{ format: 'webp', width: cover.variants[0]!.width, height: cover.height }],
  placeholder: cover.placeholder,
  focalPoint: null,
  credit: { ...cover.credit, obligations: [] },
};
export const DocumentMediaAvailable: Story = {
  loaders: [
    async () => {
      const revision = {
        ...selected,
        mediaIds: [image.id, id(61)],
        body: {
          ...selected.body,
          doc: {
            ...selected.body.doc,
            content: [
              ...(selected.body.doc.content ?? []),
              {
                type: 'image',
                attrs: { id: 'available-image', src: image.id, alt: 'The Little Prince cover illustration' },
              },
              {
                type: 'image',
                attrs: { id: 'omitted-image', src: id(61), alt: 'An unavailable recorded illustration' },
              },
            ],
          },
        },
      };
      const client = createKernelClient('https://kernel.example', {
        fetch: Object.assign(
          async (input: RequestInfo | URL) => {
            const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
            if (path === `/v1/posts/${identity.postId}/revisions/${identity.revisionId}`)
              return Response.json({ post: revision });
            if (path === `/v1/threads/${selected.threadId}`) return Response.json(current);
            if (path === '/v1/media/presentations') return Response.json({ images: [image] });
            if (path === '/v1/accounts') return Response.json({ accounts: [] });
            throw new Error(`Unexpected exact revision example read: ${path}`);
          },
          { preconnect() {} },
        ),
      });
      return { page: await loadExactRevision(client, identity) };
    },
  ],
  render: (args, { loaded }) => <ExactRevisionExample {...args} initial={loaded.page} />,
};

const recorded = recordedRevisions.revisions[0]!;
export const RecordedPost: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={`/posts/${recorded.id}/revisions/${recorded.revisionId}`}
      prepareFixture={prepareStoryServerRequests}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByText(m.exact_revision_different_head())).toBeVisible();
    await expect(view.getByText(recorded.licence, { exact: true })).toBeVisible();
    const thread = view.getByRole('link', { name: m.exact_revision_back() });
    await expect(thread).toHaveAttribute('href', expect.stringContaining(`#post-${recorded.id}`));
    await expect(view.queryByRole('link', { name: m.revision_return_to_history() })).toBeNull();
    await expect(view.queryByText(m.revision_return_unavailable())).toBeNull();
    const details = view.getByRole('button', { name: m.thread_provenance_heading() });
    details.focus();
    await userEvent.keyboard('{Enter}');
    await expect(details).toHaveAttribute('aria-expanded', 'true');
    await expect(view.getByText(recorded.revisionId, { exact: true })).toBeVisible();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};
