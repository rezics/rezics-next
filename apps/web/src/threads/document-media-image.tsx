import { DocumentImageCaption } from './document-image-credit';
import { createPortal } from 'react-dom';
import { useCallback, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { documentImageSrc } from '../media/manuscript';
import { m } from '../paraglide/messages.js';
import type { DocumentImagePresentation } from './document-media';
import { DocumentImageInspector, type DocumentImageTile } from './document-image-inspector';
import { DocumentImageGallery } from './document-image-gallery';
import type { DocumentImageOccurrence } from '@rezics/editor/reader';

type DocumentImageProps = {
  image: DocumentImagePresentation | null;
  alt: string;
  locale: string;
  /** Native media identity named by the current document, even when its presentation is unavailable. */
  mediaId?: string;
  /** Callers without a mounted disclosed-reader lifetime can leave inspection disabled. */
  inspectable?: boolean;
  feedHref?: string;
  tile?: DocumentImageTile;
  occurrence?: DocumentImageOccurrence;
  /** A selected overview image can place its caption in the page bibliography. */
  caption?: ReactNode;
  /** Fit the admitted pixels into a bounded carousel stage and move controls onto that stage. */
  stage?: boolean;
  /** Fixed thumbnail slots can request a smaller admitted derivative than the full stage. */
  sizes?: string;
};

/** Render only delivered derivative facts. The existing Worker route independently authorizes the bytes. */
export function NativeDocumentImage(props: DocumentImageProps) {
  const { image, occurrence } = props;
  const alt = occurrence?.alt ?? props.alt;
  // Replacing any supplied presentation fact or its alternative retires the image and inspector callbacks.
  const identity = JSON.stringify([image, alt, occurrence?.decorative, occurrence?.title]);
  return <DocumentImageDisclosure key={identity} {...props} alt={alt} />;
}

function DocumentImageDisclosure({
  image: suppliedImage,
  alt,
  locale,
  mediaId,
  occurrence,
  caption,
  inspectable = true,
  feedHref,
  sizes: slotSize,
  tile,
  stage = false,
}: DocumentImageProps) {
  // The disclosure key already covers every image fact. Identical refreshes must keep the live viewer registered.
  const [image] = useState(suppliedImage);
  const gallery = useContext(DocumentImageGallery);
  const [phase, setPhase] = useState<'initial' | 'ready' | 'failed' | 'retrying'>('initial');
  const figure = useRef<HTMLElement | null>(null);
  const current = useRef<HTMLImageElement | null>(null);
  const failureFocus = useRef<HTMLElement | null>(null);
  const options = { locale: locale as never };
  const unavailable = m.content_edition_image_unavailable({}, options);
  const decorative = occurrence?.decorative === true;
  const title = occurrence?.title?.trim();
  const description = !feedHref && !stage && !decorative ? title || alt : undefined;
  const imageAlt = occurrence && !decorative && !alt ? m.thread_attachment_image({}, options) : alt;
  const settle = useCallback((element: HTMLImageElement, result: 'ready' | 'failed') => {
    // Detached attempts cannot reveal credit or fail a later attempt. Failure is terminal until Retry.
    if (current.current !== element) return;
    setPhase((previous) => (previous === 'failed' ? previous : result));
  }, []);
  const track = useCallback(
    (element: HTMLImageElement | null) => {
      current.current = element;
      // A cached success or failure may finish before React attaches the browser event handlers.
      if (element?.complete) settle(element, element.naturalWidth > 0 ? 'ready' : 'failed');
    },
    [settle],
  );
  const variants = image?.variants ?? [];
  const webp = variants.filter((variant) => variant.format === 'webp');
  const avif = variants.filter((variant) => variant.format === 'avif');
  const fallback = (webp.length ? webp : avif).reduce<(typeof variants)[number] | null>(
    (largest, variant) => (!largest || variant.width > largest.width ? variant : largest),
    null,
  );
  const admitted = image !== null && fallback !== null;
  const recovering = phase === 'retrying';
  const available = admitted && phase !== 'failed' && !recovering;
  const sizes =
    slotSize ??
    (tile
      ? '(min-width: 48rem) 36rem, 85vw'
      : stage
        ? '(min-width: 56rem) 960px, calc(100vw - 2rem)'
        : '(min-width: 48rem) 65ch, calc(100vw - 3.5rem)');
  const srcSet = (values: typeof variants) =>
    image ? values.map((variant) => `${documentImageSrc(image, variant)} ${variant.width}w`).join(', ') : '';
  // A failed derivative may reflect a newer disclosure decision than the page summary. Do not keep
  // source metadata visible once the image itself is unavailable.
  const credit = available && feedHref === undefined && !tile ? image.credit : null;
  const failInspection = useCallback(() => {
    const target = gallery?.panel?.closest<HTMLElement>('[role="dialog"]') ?? figure.current;
    const active = document.activeElement;
    if (target?.isConnected && active?.closest('[data-slot="dialog-content"]')) failureFocus.current = target;
    setPhase('failed');
  }, [gallery?.panel]);
  useLayoutEffect(() => {
    if (phase !== 'failed') return;
    const target = failureFocus.current;
    failureFocus.current = null;
    const active = document.activeElement;
    // Dialog teardown can drop focus to body after its trigger is removed. Recover only that lost focus;
    // a live target chosen by the reader takes precedence.
    if (target?.isConnected && (active === document.body || !active?.isConnected))
      target.focus({ preventScroll: true });
  }, [phase]);
  const retry = (button: HTMLButtonElement) => {
    if (phase !== 'failed') return;
    const target = figure.current;
    if (target?.isConnected && document.activeElement === button) target.focus({ preventScroll: true });
    setPhase('retrying');
  };
  const picture =
    admitted && phase !== 'failed' ? (
      <picture
        hidden={recovering}
        className={
          stage ? 'flex size-full items-center justify-center' : feedHref || tile ? 'block size-full' : undefined
        }
      >
        {avif.length ? <source type="image/avif" srcSet={srcSet(avif)} sizes={sizes} /> : null}
        <img
          ref={track}
          src={documentImageSrc(image, fallback)}
          srcSet={srcSet(webp.length ? webp : avif)}
          sizes={sizes}
          width={occurrence?.width ?? fallback.width}
          height={occurrence?.height ?? fallback.height}
          title={occurrence?.title ?? undefined}
          style={{
            ...(occurrence?.width ? { width: occurrence.width } : {}),
            ...(occurrence?.height ? { height: occurrence.height } : {}),
          }}
          alt={imageAlt}
          aria-hidden={decorative || undefined}
          loading={recovering ? 'eager' : 'lazy'}
          draggable={tile ? false : undefined}
          decoding="async"
          className={
            tile || stage || feedHref ? 'block size-full object-contain' : 'block h-auto max-w-full rounded-xl'
          }
          onLoad={(event) => settle(event.currentTarget, 'ready')}
          onError={(event) => settle(event.currentTarget, 'failed')}
        />
      </picture>
    ) : null;
  const display = (
    <figure
      ref={figure}
      data-slot="document-image"
      data-media-id={admitted ? image.id : mediaId}
      data-state={available ? 'ready' : 'unavailable'}
      aria-busy={recovering || undefined}
      aria-label={
        !available && !decorative ? (description ? `${unavailable} — ${description}` : unavailable) : undefined
      }
      tabIndex={-1}
      className={
        tile
          ? 'relative m-0 size-full min-w-0 overflow-auto rounded-xl bg-muted flex flex-col items-center justify-center-safe focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring'
          : stage
            ? 'relative m-0 size-full min-w-0 focus-visible:outline-2 focus-visible:outline-ring'
            : feedHref
              ? 'm-0 min-w-0 space-y-1.5'
              : 'my-5 min-w-0 max-w-full space-y-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
      }
    >
      {picture && image ? (
        feedHref ? (
          <a
            href={feedHref}
            aria-label={alt || m.feed_photo_open({}, options)}
            className="flex w-full max-h-[min(68svh,32rem)] items-center justify-center overflow-hidden rounded-2xl bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2! focus-visible:outline-ring"
          >
            {picture}
          </a>
        ) : inspectable && !decorative ? (
          <DocumentImageInspector
            image={image}
            alt={alt}
            locale={locale}
            title={title}
            description={description}
            onUnavailable={failInspection}
            stage={stage}
            stageImage={picture}
            tile={tile}
            ready={phase === 'ready' || (!occurrence && !recovering)}
            hidden={recovering}
          />
        ) : (
          picture
        )
      ) : null}
      {!available ? (
        <>
          <div
            role="img"
            aria-label={alt ? `${unavailable}: ${alt}` : unavailable}
            aria-hidden={decorative || undefined}
            className={
              tile
                ? 'max-w-full truncate px-2 text-xs font-medium text-muted-foreground'
                : 'max-w-full rounded-xl bg-muted p-5 text-sm text-muted-foreground [overflow-wrap:anywhere]'
            }
          >
            <span className="block font-medium">{unavailable}</span>
            {alt && !tile ? (
              <span className="mt-1 block whitespace-pre-wrap [overflow-wrap:anywhere]">{alt}</span>
            ) : null}
          </div>
          {admitted && (phase === 'failed' || recovering) ? (
            <Button
              className="ui-control-sm"
              tabIndex={tile?.tabIndex}
              type="button"
              variant="link"
              size="sm"
              aria-label={description ? `${m.document_image_retry({}, options)} — ${description}` : undefined}
              onClick={(event) => retry(event.currentTarget)}
              disabled={recovering}
            >
              {m.document_image_retry({}, options)}
            </Button>
          ) : null}
        </>
      ) : null}
      {credit
        ? (caption ?? <DocumentImageCaption credit={credit} locale={locale} description={description} stage={stage} />)
        : null}
    </figure>
  );
  return !available && gallery?.panel ? createPortal(display, gallery.panel) : display;
}
