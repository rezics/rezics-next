import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { documentImageSrc } from '../media/manuscript';
import { m } from '../paraglide/messages.js';
import type { DocumentImagePresentation } from './document-media';
import { DocumentImageInspector } from './document-image-inspector';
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
  tile?: boolean;
  occurrence?: DocumentImageOccurrence;
  /** Fit the admitted pixels into a bounded carousel stage and move controls onto that stage. */
  stage?: boolean;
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
  image,
  alt,
  locale,
  mediaId,
  occurrence,
  inspectable = true,
  feedHref,
  tile = false,
  stage = false,
}: DocumentImageProps) {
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
  const sizes = tile
    ? '(min-width: 48rem) 32ch, 50vw'
    : stage
      ? '(min-width: 56rem) 960px, calc(100vw - 2rem)'
      : '(min-width: 48rem) 65ch, calc(100vw - 3.5rem)';
  const srcSet = (values: typeof variants) =>
    image ? values.map((variant) => `${documentImageSrc(image, variant)} ${variant.width}w`).join(', ') : '';
  // A failed derivative may reflect a newer disclosure decision than the page summary. Do not keep
  // source metadata visible once the image itself is unavailable.
  const credit = available ? (image?.credit ?? null) : null;
  const failInspection = useCallback(() => {
    const target = figure.current;
    const active = document.activeElement;
    if (target?.isConnected && active?.closest('[data-slot="dialog-content"]')) failureFocus.current = target;
    setPhase('failed');
  }, []);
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
        className={stage ? 'flex size-full items-center justify-center' : feedHref ? 'block size-full' : undefined}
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
            ...(tile && image.focalPoint
              ? { objectPosition: `${image.focalPoint.x * 100}% ${image.focalPoint.y * 100}%` }
              : {}),
            ...(occurrence?.width ? { width: occurrence.width } : {}),
            ...(occurrence?.height ? { height: occurrence.height } : {}),
          }}
          alt={imageAlt}
          aria-hidden={decorative || undefined}
          loading={recovering ? 'eager' : 'lazy'}
          decoding="async"
          className={
            tile
              ? 'block size-full object-cover'
              : stage
                ? 'block size-full object-contain'
                : feedHref
                  ? 'block size-full object-contain'
                  : 'block h-auto max-w-full rounded-xl'
          }
          onLoad={(event) => settle(event.currentTarget, 'ready')}
          onError={(event) => settle(event.currentTarget, 'failed')}
        />
      </picture>
    ) : null;
  return (
    <figure
      ref={figure}
      data-slot="document-image"
      data-media-id={admitted ? image.id : mediaId}
      data-state={available ? 'ready' : 'unavailable'}
      aria-busy={recovering || undefined}
      aria-label={!available && !decorative ? (description ? `${unavailable} — ${description}` : unavailable) : undefined}
      tabIndex={-1}
      className={
        tile
          ? 'relative m-0 size-full min-w-0 overflow-auto bg-muted'
          : stage
            ? 'relative m-0 size-full min-w-0 focus-visible:outline-2 focus-visible:outline-ring'
            : feedHref
              ? 'm-0 min-w-0 space-y-1.5'
              : 'my-5 min-w-0 max-w-full space-y-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
      }
    >
      {admitted && phase !== 'failed' ? (
        feedHref ? (
          <a
            href={feedHref}
            aria-label={alt || m.feed_photo_open({}, options)}
            className={
              tile
                ? 'block size-full overflow-hidden focus-visible:outline-2 focus-visible:-outline-offset-2! focus-visible:outline-ring'
                : 'flex w-full aspect-[var(--feed-image-ratio)] max-h-[min(68svh,32rem)] items-center justify-center overflow-hidden rounded-2xl bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring'
            }
          >
            {picture}
          </a>
        ) : stage && available && inspectable ? null : (
          picture
        )
      ) : null}
      {!available ? (
        <>
          <div
            role="img"
            aria-label={alt ? `${unavailable}: ${alt}` : unavailable}
            aria-hidden={decorative || undefined}
            className="max-w-full rounded-xl bg-muted p-5 text-sm text-muted-foreground [overflow-wrap:anywhere]"
          >
            <span className="block font-medium">{unavailable}</span>
            {alt ? <span className="mt-1 block whitespace-pre-wrap [overflow-wrap:anywhere]">{alt}</span> : null}
          </div>
          {admitted && (phase === 'failed' || recovering) ? (
            <Button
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
      {available && image && inspectable ? (
        <DocumentImageInspector
          image={image}
          alt={alt}
          locale={locale}
          title={title}
          description={description}
          onUnavailable={failInspection}
          stage={stage}
          stageImage={stage && !feedHref ? picture : null}
        />
      ) : null}
      {credit ? (
        <figcaption
          className={
            tile
              ? 'absolute inset-x-0 bottom-0 z-40 max-h-1/2 overflow-auto bg-background/90 px-1 text-xs wrap-anywhere'
              : stage
                ? 'absolute start-0 bottom-0 max-w-[80%] rounded-md bg-background/90 px-2 py-1 text-xs text-muted-foreground [overflow-wrap:anywhere]'
                : feedHref
                  ? 'max-w-full text-xs text-muted-foreground [overflow-wrap:anywhere]'
                  : 'max-w-full break-words text-sm text-muted-foreground [overflow-wrap:anywhere]'
          }
          aria-label={m.document_image_credit({}, options)}
        >
          {credit.rightsHolder} · {m.document_image_via({}, options)}{' '}
          <a
            href={credit.via.url}
            rel="noopener noreferrer nofollow ugc"
            className="break-words underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [overflow-wrap:anywhere]"
          >
            {credit.via.name}
          </a>
          {' · '}
          {credit.license}
        </figcaption>
      ) : null}
    </figure>
  );
}
