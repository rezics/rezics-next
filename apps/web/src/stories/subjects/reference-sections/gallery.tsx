import { useState } from 'react';
import { Cover, type CoverRatio, type CoverSummary } from '@rezics/ui/cover';
import { CoverViewer } from '@rezics/ui/cover-viewer';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';

type GalleryStill = {
  kind: 'image';
  label: string;
  alt: string;
  src: string;
  width: number;
  height: number;
};

type GalleryItem = GalleryStill | { kind: 'external'; label: string; href: string };
export type GalleryItems = readonly [GalleryStill, ...GalleryItem[]];

export function ReferenceGallery({ items, ratio }: { items: GalleryItems; ratio: CoverRatio }) {
  const [item, setItem] = useState(items[0]);

  return (
    <div className="min-w-0 space-y-3">
      <div role="group" aria-label="Gallery controls" className="flex flex-wrap gap-2">
        {items.map((choice) =>
          choice.kind === 'external' ? (
            <a
              key={choice.label}
              href={choice.href}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: 'outline' })}
            >
              {choice.label}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : (
            <Button
              key={choice.label}
              type="button"
              variant={choice === item ? 'default' : 'outline'}
              aria-pressed={choice === item}
              onClick={() => setItem(choice)}
            >
              {choice.label}
            </Button>
          ),
        )}
      </div>
      <GalleryImage key={item.src} item={item} ratio={ratio} />
    </div>
  );
}

function GalleryImage({ item, ratio }: { item: GalleryStill; ratio: CoverRatio }) {
  const [open, setOpen] = useState(false);
  const subject = { id: item.label, title: item.alt, types: [] };
  const cover: CoverSummary = {
    media: item.src,
    width: item.width,
    height: item.height,
    placeholder: { thumbhash: '', color: '#252a34' },
    variants: [{ format: 'webp', width: item.width }],
    focalPoint: null,
    credit: null,
  };
  const src = (media: string) => media;

  return (
    <>
      <Cover
        subject={subject}
        cover={cover}
        size="fill"
        ratio={ratio}
        src={src}
        action={{ label: 'Enlarge ' + item.label.toLowerCase(), onActivate: () => setOpen(true) }}
      />
      <CoverViewer
        subject={subject}
        cover={cover}
        src={src}
        labels={{ title: item.label, via: 'via', close: 'Close image', unavailable: 'Image unavailable' }}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
