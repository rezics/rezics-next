import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { DocumentImagePresentation } from '../../../threads/document-media';
import type { ThreadDocumentMedia } from '../../../threads/document-media-read';
import { selectDocumentImageInspectionVariant } from '../../../threads/document-image-inspection';
import { ThreadPostReadingBody } from '../../../threads/post-reading-body';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { preparedPostReading, readingAlt } from '../post-reading-fixtures';
import { PatternStory } from '../../page';

function preparedVisit(failure: boolean) {
  const prepared = preparedPostReading(5);
  const imageId = failure ? '00000000-0000-0000-0000-000000000001' : prepared.image.id;
  const image: DocumentImagePresentation = { ...prepared.image, id: imageId };
  const post = {
    ...prepared.post,
    mediaIds: [imageId],
    body: {
      ...prepared.post.body,
      doc: {
        ...prepared.post.body.doc,
        content: prepared.post.body.doc.content!.map((node) =>
          node.type === 'image' ? { ...node, attrs: { ...node.attrs, src: imageId } } : node,
        ),
      },
    },
  };
  const supplied = prepared.page.documentMedia as Extract<ThreadDocumentMedia, { kind: 'ready' }>;
  const documentMedia: ThreadDocumentMedia = {
    ...supplied,
    images: [image],
    documents: supplied.documents.map((document) => ({
      ...document,
      mediaIds: [imageId],
    })),
  };
  return { post, documentMedia, image };
}

function InspectionReader({ failure = false }: { failure?: boolean }) {
  const locale = getLocale();
  const visit = useMemo(() => preparedVisit(failure), [failure]);
  return (
    <PatternStory visitor="Signed Out" path="/en/threads/prepared-image-inspection">
      <main className="mx-auto w-full max-w-4xl min-w-0 space-y-4 px-4 py-8 text-foreground">
        <h1 className="text-2xl font-semibold">Field notes / 観測記録</h1>
        <ThreadPostReadingBody post={visit.post} documentMedia={visit.documentMedia} mentions={{}} locale={locale} />
      </main>
    </PatternStory>
  );
}

const meta = {
  title: 'Community/Authoring/Document Image Inspection',
  id: 'pages-community-document-image-inspection',
  component: InspectionReader,
  parameters: {
    layout: 'fullscreen',
  },
  render: (args) => <InspectionReader {...args} />,
} satisfies Meta<typeof InspectionReader>;
export default meta;
type Story = StoryObj<typeof meta>;

async function inspectAndReturn({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  const { image } = preparedVisit(false);
  const trigger = await canvas.findByRole('button', {
    name: `${m.document_image_inspect()} — ${readingAlt}`,
  });
  const sources = canvas.getByRole('list', { name: m.document_image_credit() });
  await expect(sources).toHaveTextContent(image.credit!.rightsHolder);
  await userEvent.click(within(trigger).getByRole('img'));
  const dialog = within(canvasElement.ownerDocument.body).getByRole('dialog');
  await expect(dialog.querySelector('[data-slot="document-image-inspection-stage"] img')).not.toBeNull();
  await expect(dialog).toHaveTextContent(image.credit!.rightsHolder);
  const info = within(dialog).getByRole('button', { name: m.subject_gallery_info() });
  await expect(info).toHaveAttribute('aria-expanded', 'false');
  await userEvent.click(info);
  await waitFor(() => expect(within(dialog).getByRole('region', { name: m.subject_gallery_info() })).toBeVisible());
  const delivered = selectDocumentImageInspectionVariant(image)!;
  await expect(dialog).toHaveTextContent(
    m.document_image_inspection_size({
      width: delivered.width,
      height: delivered.height,
    }),
  );
  await userEvent.click(info);
  await userEvent.click(
    within(dialog).getByRole('button', {
      name: `1:1 ${m.document_image_inspection_actual()}`,
    }),
  );
  await expect(dialog.querySelector('[data-slot="document-image-inspection-stage"]')).toHaveAttribute(
    'data-scale',
    'actual',
  );
  await userEvent.click(
    within(dialog).getByRole('button', {
      name: m.document_image_inspection_close(),
    }),
  );
  await expect(trigger).toHaveFocus();
  await userEvent.click(trigger);
  await userEvent.keyboard('{Escape}');
  await expect(trigger).toHaveFocus();
}

async function recoverFailedInspection({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  const body = within(canvasElement.ownerDocument.body);
  const { image } = preparedVisit(false);
  const figure = canvasElement.querySelector<HTMLElement>('[data-slot="document-image"]')!;
  const trigger = await canvas.findByRole('button', {
    name: `${m.document_image_inspect()} — ${readingAlt}`,
  });
  await userEvent.click(trigger);
  const dialog = body.getByRole('dialog');
  const selected = dialog.querySelector<HTMLImageElement>('[data-slot="document-image-inspection-stage"] img')!;
  selected.dispatchEvent(new Event('error'));

  await expect(body.queryByRole('dialog')).toBeNull();
  await expect(canvas.queryByRole('button', { name: `${m.document_image_inspect()} — ${readingAlt}` })).toBeNull();
  await expect(canvas.queryByText(image.credit!.rightsHolder)).toBeNull();
  await expect(figure).toHaveFocus();
  await userEvent.tab();
  const retry = canvas.getByRole('button', { name: `${m.document_image_retry()} — ${readingAlt}` });
  await expect(retry).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await expect(figure).toHaveFocus();

  figure.querySelector<HTMLImageElement>('picture img')!.dispatchEvent(new Event('load'));
  const recoveredTrigger = await within(figure).findByRole('button', {
    name: `${m.document_image_inspect()} — ${readingAlt}`,
  });
  await expect(figure).toHaveFocus();
  await expect(canvas.getByText(image.credit!.rightsHolder)).toBeVisible();
  await userEvent.tab();
  await expect(recoveredTrigger).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  const recoveredDialog = body.getByRole('dialog');
  await expect(recoveredDialog.querySelector('[data-slot="document-image-inspection-stage"] img')).not.toBeNull();
  await userEvent.keyboard('{Escape}');
  await expect(recoveredTrigger).toHaveFocus();
}

async function keepReaderFocusDuringRetry({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  const body = within(canvasElement.ownerDocument.body);
  const figure = canvasElement.querySelector<HTMLElement>('[data-slot="document-image"]')!;
  const trigger = await canvas.findByRole('button', {
    name: `${m.document_image_inspect()} — ${readingAlt}`,
  });
  await userEvent.click(trigger);
  const dialog = body.getByRole('dialog');
  dialog
    .querySelector<HTMLImageElement>('[data-slot="document-image-inspection-stage"] img')!
    .dispatchEvent(new Event('error'));
  await expect(figure).toHaveFocus();
  await userEvent.tab();
  await userEvent.keyboard('{Enter}');
  await expect(figure).toHaveFocus();

  const readingLink = canvasElement.querySelector<HTMLElement>('a[href^="https://example.test/notes/"]')!;
  readingLink.focus();
  await expect(readingLink).toHaveFocus();
  figure.querySelector<HTMLImageElement>('picture img')!.dispatchEvent(new Event('load'));
  await expect(canvas.getByRole('button', { name: `${m.document_image_inspect()} — ${readingAlt}` })).toBeVisible();
  await expect(readingLink).toHaveFocus();
}

async function unavailableImage({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  const { image } = preparedVisit(true);
  await expect(
    await canvas.findByRole('button', { name: `${m.document_image_retry()} — ${readingAlt}` }),
  ).toBeVisible();
  await expect(canvas.queryByRole('button', { name: `${m.document_image_inspect()} — ${readingAlt}` })).toBeNull();
  await expect(canvas.queryByText(image.credit!.rightsHolder)).toBeNull();
}

export const Inspection: Story = { play: inspectAndReturn };

export const InspectionRecovery: Story = { play: recoverFailedInspection };

export const RecoveryFocusDeparture: Story = {
  play: keepReaderFocusDuringRetry,
};

export const Failure: Story = {
  args: { failure: true },
  play: unavailableImage,
};
