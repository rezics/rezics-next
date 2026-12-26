import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyPostPhotos } from '../stories/community/post-photo-fixtures';
import { PostImageSources } from './document-image-credit';
import { NativeDocumentImage } from './document-media-image';
import { PostImageGallery } from './post-image-gallery';

const photos = storyPostPhotos('0192f3a0-6c1e-7b2a-9d4e-000000000042');
const { image, alt } = photos[0]!;
const meta = {
  title: 'Content/Writing/Document Image Attribution',
  id: 'interfaces-content-document-image-attribution',
  component: NativeDocumentImage,
  args: { image, alt, locale: 'en' },
} satisfies Meta<typeof NativeDocumentImage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AvailableCredit: Story = {
  render: () => (
    <div className="mx-auto max-w-xl">
      <PostImageGallery images={photos} locale="en" />
      <article>
        <PostImageSources locale="en" enabled>
          {photos.map(({ image, alt }) => (
            <NativeDocumentImage
              key={image.id}
              image={image}
              alt={alt}
              occurrence={{
                id: image.id,
                src: image.id,
                mediaId: image.id,
                alt,
                title: null,
                width: null,
                height: null,
                conceal: false,
              }}
              locale="en"
            />
          ))}
        </PostImageSources>
      </article>
    </div>
  ),
};

export const PreviewAndDocumentInspection: Story = {
  ...AvailableCredit,
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = canvas.getByRole('group', { name: 'Post photos' });
    const gallery = within(group);
    const second = photos[1]!;
    await expect(group).not.toHaveTextContent(image.credit.rightsHolder);
    const opener = gallery.getByRole('button', { name: `Inspect image 2 / 3 — ${second.alt}` });
    await userEvent.click(opener);
    const preview = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await waitFor(() => expect(within(preview).getByRole('img', { name: second.alt })).toBeVisible());
    await expect(preview).toHaveTextContent(second.image.credit.rightsHolder);
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    await waitFor(() => expect(within(preview).getByRole('img', { name: alt })).toBeVisible());
    await expect(preview).toHaveTextContent(image.credit.rightsHolder);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(gallery.getByRole('button', { name: `Inspect image 1 / 3 — ${alt}` })).toHaveFocus());
    const post = within(canvas.getByRole('article'));
    const sources = post.getByRole('list', { name: 'Image credit' });
    await expect(within(sources).getAllByRole('link')[0]).toHaveAttribute('href', image.credit.via.url);
    await post.findByRole('button', { name: `Inspect image — ${alt}` });
    const inspect = await post.findByRole('button', { name: `Inspect image — ${second.alt}` });
    await userEvent.click(within(inspect).getByRole('img', { name: second.alt }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('img', { name: second.alt })).toBeVisible());
    await expect(dialog).toHaveTextContent(second.image.credit.rightsHolder);
    await expect(dialog).not.toHaveTextContent(image.credit.rightsHolder);
    await userEvent.keyboard('{ArrowLeft}');
    await waitFor(() => expect(within(dialog).getByRole('img', { name: alt })).toBeVisible());
    await expect(dialog).toHaveTextContent(image.credit.rightsHolder);
    await expect(dialog).not.toHaveTextContent(second.image.credit.rightsHolder);
    await userEvent.keyboard('{Escape}');
    await expect(inspect).toHaveFocus();
  },
};

export const UnavailableCredit: Story = {
  args: { image: null, alt, locale: 'en' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('img', { name: `Image unavailable: ${alt}` })).toBeVisible();
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};
