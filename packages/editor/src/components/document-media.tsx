import { isVideoReference, videoInterval, type VideoReference } from '@rezics/document/snapshot';
import { Button } from '@rezics/ui/shadcn/button';
import { useState, type ReactNode } from 'react';
import type { DocumentImageOccurrence, DocumentImageRenderer as ImageRenderer } from '../reader-input.ts';

export type DocumentMediaOccurrence = Readonly<{
  id: string;
  src: string;
  kind: 'audio' | 'file';
  caption: string;
}>;
export type DocumentImageRenderer = ImageRenderer<ReactNode>;
export type DocumentMediaRenderer = (media: DocumentMediaOccurrence) => ReactNode;

type Attributed = { attrs?: Readonly<Record<string, unknown>> };
const dimension = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

export function documentImageOccurrence(node: Attributed): DocumentImageOccurrence {
  const attrs = node.attrs ?? {};
  const src = typeof attrs.src === 'string' ? attrs.src : '';
  return {
    id: typeof attrs.id === 'string' ? attrs.id : '',
    src,
    mediaId: src,
    alt: typeof attrs.alt === 'string' ? attrs.alt : '',
    ...(attrs.alt === '' ? { decorative: true as const } : {}),
    title: typeof attrs.title === 'string' ? attrs.title : null,
    width: dimension(attrs.width),
    height: dimension(attrs.height),
    conceal: attrs.conceal === true,
  };
}

export function documentMediaOccurrence(node: Attributed): DocumentMediaOccurrence {
  const attrs = node.attrs ?? {};
  return {
    id: typeof attrs.id === 'string' ? attrs.id : '',
    src: typeof attrs.src === 'string' ? attrs.src : '',
    kind: attrs.kind === 'audio' ? 'audio' : 'file',
    caption: typeof attrs.caption === 'string' ? attrs.caption : '',
  };
}

export function imageOccurrenceKey(image: DocumentImageOccurrence): string {
  return JSON.stringify([
    image.id,
    image.src,
    image.alt,
    image.decorative,
    image.title,
    image.width,
    image.height,
    image.conceal,
  ]);
}

/** No resolver is invoked before this occurrence's authored concealment is deliberately revealed. */
export function DocumentImageView({
  image,
  renderImage,
  unavailable,
  reveal,
  isCurrent = () => true,
}: {
  image: DocumentImageOccurrence;
  renderImage?: DocumentImageRenderer;
  unavailable: string;
  reveal: string;
  isCurrent?: () => boolean;
}) {
  const [revealed, setRevealed] = useState(false);
  const hidden = image.conceal && !revealed;
  return (
    <div
      data-slot="document-image-occurrence"
      data-occurrence-id={image.id}
      className="min-w-0 max-w-full"
      style={image.width ? { width: image.width } : undefined}
      title={hidden ? undefined : (image.title ?? undefined)}
    >
      {hidden ? (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-7 max-w-full whitespace-normal text-start [overflow-wrap:anywhere]"
          onClick={() => {
            if (isCurrent()) setRevealed(true);
          }}
        >
          {reveal}
        </Button>
      ) : (
        (renderImage?.(image) ?? (
          <div
            role="img"
            aria-label={image.alt || unavailable}
            aria-hidden={image.decorative}
            className="min-w-0 max-w-full rounded-xl bg-muted p-4 text-sm text-muted-foreground [overflow-wrap:anywhere]"
          >
            {unavailable}
            {image.alt ? ` — ${image.alt}` : ''}
          </div>
        ))
      )}
    </div>
  );
}

export function DocumentMediaView({
  media,
  renderMedia,
  unavailable,
}: {
  media: DocumentMediaOccurrence;
  renderMedia?: DocumentMediaRenderer;
  unavailable: string;
}) {
  return (
    <figure
      data-slot="document-media-occurrence"
      data-occurrence-id={media.id}
      className="flex min-w-0 max-w-full flex-col gap-2 [overflow-wrap:anywhere]"
    >
      {renderMedia?.(media) ?? (
        <div
          role="group"
          aria-label={unavailable}
          className="min-w-0 max-w-full rounded-xl bg-muted p-4 text-sm text-muted-foreground [overflow-wrap:anywhere]"
        >
          {unavailable}
        </div>
      )}
      {media.caption ? (
        <figcaption className="min-w-0 max-w-full whitespace-pre-wrap [overflow-wrap:anywhere]">
          {media.caption}
        </figcaption>
      ) : null}
    </figure>
  );
}

export type DocumentVideoOccurrence = Readonly<{
  id: string;
  reference: VideoReference;
  caption: string;
  conceal: boolean;
}>;
export type DocumentVideoRenderer = (video: DocumentVideoOccurrence) => ReactNode;

/** Clipboard, editor and static readers can receive a node before the host accepts a whole snapshot. */
export function documentVideoOccurrence({ attrs }: Attributed): DocumentVideoOccurrence | null {
  if (!attrs || typeof attrs.id !== 'string' || !attrs.id || !isVideoReference(attrs.reference)) return null;
  return {
    id: attrs.id,
    reference: attrs.reference,
    caption: typeof attrs.caption === 'string' ? attrs.caption : '',
    conceal: attrs.conceal === true,
  };
}

export function DocumentVideoView({
  video,
  renderVideo,
  unavailable,
  reveal,
}: {
  video: DocumentVideoOccurrence | null;
  renderVideo?: DocumentVideoRenderer;
  unavailable: string;
  reveal: string;
}) {
  const [revealed, setRevealed] = useState(false);
  if (!video) return <span>{unavailable}</span>;
  if (video.conceal && !revealed)
    return (
      <Button type="button" variant="outline" className="ui-control" onClick={() => setRevealed(true)}>
        {reveal}
      </Button>
    );
  return (
    <figure
      data-slot="document-video-occurrence"
      data-occurrence-id={video.id}
      className="grid min-w-0 gap-1 wrap-anywhere"
    >
      {renderVideo?.(video) ?? <span>{[unavailable, videoInterval(video.reference)].filter(Boolean).join(' · ')}</span>}
      {video.caption && <figcaption className="whitespace-pre-wrap">{video.caption}</figcaption>}
    </figure>
  );
}
