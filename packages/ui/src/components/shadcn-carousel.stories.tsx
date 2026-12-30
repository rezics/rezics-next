import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from '@rezics/ui/shadcn/carousel';
import { storyImage } from '../../../../scripts/storybook/media.ts';
import { withSurface } from '../stories/support.tsx';

const meta = {
  title: 'Media/Carousel',
  component: Carousel,
  tags: ['autodocs'],
  decorators: [withSurface],
} satisfies Meta<typeof Carousel>;
export default meta;
type Story = StoryObj<typeof meta>;

const slides = [
  { title: 'Dune', art: 'mountains' },
  { title: 'Hyperion', art: 'storm' },
  { title: 'Neuromancer', art: 'fireworks' },
  { title: 'Solaris', art: 'island' },
];

function Shelf({ mode, books = slides }: { mode?: unknown; books?: { title: string; art?: string }[] }) {
  return (
    <div className="mx-auto w-full max-w-xs px-12">
      <Carousel aria-label="Featured books">
        <CarouselContent>
          {books.map(({ title, art }) => (
            <CarouselItem key={title}>
              <figure className="grid gap-2">
                {art && (
                  <img
                    className="aspect-square w-full rounded-lg object-cover"
                    src={storyImage(art, mode).src}
                    alt=""
                  />
                )}
                <figcaption className="text-center text-lg font-medium">{title}</figcaption>
              </figure>
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious />
        <CarouselNext />
      </Carousel>
    </div>
  );
}

export const Default: Story = {
  render: (_, { globals }) => <Shelf mode={globals.media} />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const next = canvas.getByRole('button', { name: 'Next slide' });
    const previous = canvas.getByRole('button', { name: 'Previous slide' });
    await waitFor(() => expect(previous).toBeDisabled());
    await userEvent.click(next);
    await waitFor(() => expect(previous).toBeEnabled());
    await expect(canvas.getByRole('region', { name: 'Featured books' })).toHaveAttribute(
      'aria-roledescription',
      'carousel',
    );
  },
};

export const KeyboardNavigation: Story = {
  render: () => <Shelf />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const previous = canvas.getByRole('button', { name: 'Previous slide' });
    const next = canvas.getByRole('button', { name: 'Next slide' });
    await waitFor(() => expect(previous).toBeDisabled());
    next.focus();
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(previous).toBeEnabled());
    next.focus();
    await userEvent.keyboard('{ArrowLeft}');
    await waitFor(() => expect(previous).toBeDisabled());
  },
};

export const Vertical: Story = {
  render: (_, { globals }) => (
    <div className="mx-auto w-full max-w-xs py-12">
      <Carousel orientation="vertical" aria-label="Featured books" opts={{ align: 'start' }}>
        <CarouselContent className="h-48">
          {slides.map(({ title, art }) => (
            <CarouselItem key={title} className="basis-1/2">
              <div className="flex items-center gap-3 font-medium">
                <img className="size-16 rounded-md object-cover" src={storyImage(art, globals.media).src} alt="" />
                {title}
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious />
        <CarouselNext />
      </Carousel>
    </div>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const next = canvas.getByRole('button', { name: 'Next slide' });
    await waitFor(() => expect(next).toBeEnabled());
    await userEvent.click(next);
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Previous slide' })).toBeEnabled());
  },
};

export const SingleSlideAndCjkText: Story = {
  render: () => <Shelf books={[{ title: '三體：地球往事——一部很長很長的書名也應該在卡片內折行顯示' }]} />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^三體/)).toBeVisible();
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Next slide' })).toBeDisabled());
    await expect(canvas.getByRole('button', { name: 'Previous slide' })).toBeDisabled();
  },
};
