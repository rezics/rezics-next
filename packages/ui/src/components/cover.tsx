import { BookOpenIcon, EyeIcon, ImageIcon } from 'lucide-react';
import { createContext, useContext, useCallback, useMemo } from 'react';
import { AspectRatio } from '../shadcn/aspect-ratio.tsx';
import { Button } from '../shadcn/button.tsx';
import { cn } from '../utils.ts';
import { listPresentationRatio, parseListPresentation, type ListPresentation } from './list-presentation-model.ts';
import {
  artworkFrame,
  coverCrop,
  coverFrameStyle,
  coverIncarnation,
  coverRatio,
  coverSizes,
  intrinsicSize,
  parseCoverRatio,
  placeholderColors,
  ratioValue,
  resolveCoverVariants,
  resolvedCoverFallback,
  resolvedCoverSrcSet,
  thumbhashImage,
  usableCoverVariants,
  type CoverFit,
  type CoverFormat,
  type CoverRatio,
  type CoverSize,
  type CoverSubject,
  type CoverSummary,
} from './cover-model.ts';
import { SpoilerMediaConcealed, useIncarnationState } from './media-image-sources.ts';

export {
  artworkFrame,
  coverCrop,
  ratioValue,
  previewArtworkDefaults,
  coverRatio,
  defaultCoverRatio,
  parseCoverRatio,
  placeholderColors,
  sharedRatio,
} from './cover-model.ts';
export { coverIncarnation, resolveCoverVariants, usableCoverVariants } from './cover-model.ts';
export { useIncarnationState } from './media-image-sources.ts';
export { CoverCreditLine, ImageCreditText } from './cover-credit.tsx';
export type { CoverRatio, CoverSize, CoverSubject, CoverSummary } from './cover-model.ts';
export {
  fallbackListFactProperties,
  fallbackListPresentation,
  listPresentationForCover,
  listPresentationRatio,
  parseListPresentation,
} from './list-presentation-model.ts';
export type { ListImageAspect, ListPresentation } from './list-presentation-model.ts';

/** The responsive preload source for the same format and size that the page cover's image uses. */
export function coverImagePreload(
  cover: CoverSummary,
  src: (media: string, format: CoverFormat, width: number) => string,
  size: CoverSize = 'lg',
) {
  const variants = resolveCoverVariants(cover, src).filter((variant) => variant.src.trim() !== '');
  const format = variants.some((variant) => variant.format === 'webp') ? 'webp' : 'avif';
  return {
    imagesrcset: resolvedCoverSrcSet(variants, format),
    imagesizes: coverSizes(size),
  };
}

/** A caller's current reading response owns explicit disclosure without remounting public navigation. */
export const ReadingDisclosureScope = createContext('public');

export const coverLabels = {
  withheld: 'Sensitive cover',
  reveal: 'Show cover',
  credit: 'Cover credit',
  via: 'via',
} as const;

export type CoverLabels = { readonly [K in keyof typeof coverLabels]: string };

/** The single corner radius used by every cover surface. Matches the generated card radius. */
export const coverRadius = 'rounded-lg' as const;

function InlineAspect({ ratio, className, children }: { ratio: number; className: string; children: React.ReactNode }) {
  return (
    <span className={cn('relative block', className)} style={{ aspectRatio: ratio }}>
      {children}
    </span>
  );
}

export interface CoverProps {
  /** Inline document occurrences must stay valid phrasing content inside paragraphs. */
  inline?: boolean;
  /** Mount the host's attribution only for an image actually displayed. */
  loadedCredit?: React.ReactNode;
  /** A separate host visual may occupy a true gap. Never replace an existing, failed or concealed cover. */
  emptyVisual?: React.ReactNode;
  crop?: { fit?: CoverFit; position?: string; zoom?: number; width?: number };
  subject: CoverSubject;
  /** The cover summary the kernel returned with the subject, or null when the reader may not see a cover. */
  cover: CoverSummary | null;
  size: CoverSize;
  /** Optional image-frame block limit; its width shrinks with the effective ratio. */
  maxBlockSize?: number;
  /** The address of one variant, from the site's media route. `Cover` never builds addresses itself. */
  src: (media: string, format: CoverFormat, width: number) => string;
  /** Additional classes for the ratio frame around the image. */
  frameClassName?: string;
  /** A configured frame ratio; otherwise the shared portrait default. */
  ratio?: CoverRatio | 'artwork' | 'original';
  /** The list-specific aspect and ordered fact keys already resolved for this Type. */
  listPresentation?: ListPresentation;
  /** An empty text alternative, for a repeat next to the visible title. */
  decorative?: boolean;
  /** The page's own cover: eager, with high fetch priority. */
  priority?: boolean;
  /** The viewer's setting for covers withheld for suitability. */
  suitability?: 'blur' | 'show';
  /** Make a usable image open its viewer; withheld, missing and failed images stay non-interactive. */
  action?: { label: string; onActivate: () => void };
  labels?: Partial<CoverLabels>;
  className?: string;
}

type Status = { outcome: 'loaded' | 'failed' | null; backdrop: string | null };

/**
 * The image area of any subject, which always renders: the image fitted to a frame whose ratio comes from the
 * configured presentation or the shared portrait default, or the typographic placeholder when there is no image,
 * it fails to load or it was taken down.
 * shadcn has no cover or poster component; this one adds what a subject needs on top of its `AspectRatio` and
 * `Button`: the ThumbHash and colour painted while the image loads, the fit rule, the deterministic placeholder,
 * the suitability blur.
 */
export function Cover({
  subject,
  cover: suppliedCover,
  size,
  maxBlockSize,
  inline,
  loadedCredit,
  emptyVisual,
  crop,
  src,
  frameClassName,
  ratio,
  listPresentation,
  decorative = false,
  priority = false,
  suitability = 'blur',
  action,
  labels,
  className,
}: CoverProps) {
  const concealed = useContext(SpoilerMediaConcealed);
  const cover = concealed ? null : suppliedCover;
  const text = { ...coverLabels, ...labels };
  const memberPresentation = parseListPresentation(listPresentation);
  const natural =
    cover && (ratio === 'original' || ratio === 'artwork')
      ? artworkFrame(ratio === 'original' ? { width: cover.width, height: cover.height } : cover)
      : undefined;
  const frameRatio =
    (memberPresentation ? listPresentationRatio(memberPresentation) : undefined) ??
    natural ??
    (ratio === undefined ? undefined : parseCoverRatio(ratio)) ??
    coverRatio(subject.types);
  const resolved = useMemo(() => (cover ? resolveCoverVariants(cover, src) : []), [cover, src]);
  const incarnation = coverIncarnation(subject, cover, resolved);
  const variants = resolved.filter((variant) => variant.src.trim() !== '');
  const image = cover && usableCoverVariants(cover.variants).length > 0 && variants.length > 0 ? cover : null;
  const hasImage = image !== null;
  const lifetime = useIncarnationState<Status>(incarnation, () => ({ outcome: null, backdrop: null }));
  const disclosure = useContext(ReadingDisclosureScope);
  const reveal = useIncarnationState(`${disclosure}:${incarnation}`, () => false);
  const fallbackFormat = variants.some((variant) => variant.format === 'webp') ? 'webp' : 'avif';
  const fallback = image ? resolvedCoverFallback(variants, fallbackFormat, size) : null;

  const withheld = image?.withheld === 'suitability' && suitability !== 'show' && !reveal.value;
  const outcome = image ? lifetime.value.outcome : null;
  const state = !image || outcome === 'failed' ? 'placeholder' : withheld ? 'withheld' : outcome ? 'loaded' : 'loading';
  const authored = image && coverCrop(image, frameRatio, subject.types);
  const fit = crop?.fit ?? authored?.fit;
  const position = crop?.position ?? authored?.position;
  const zoom = crop?.zoom ?? authored?.zoom;
  // A distant fallback fits its crop inside the placement. Never crop that frame a second time.
  const insetRatio =
    image && fit === 'contain' && (image.aspectRatio || image.zoom) ? ratioValue(artworkFrame(image)) : undefined;
  const inset = insetRatio
    ? {
        width: `${Math.min(1, insetRatio / ratioValue(frameRatio)) * 100}%`,
        height: `${Math.min(1, ratioValue(frameRatio) / insetRatio) * 100}%`,
      }
    : undefined;
  const objectFit = inset ? 'cover' : fit;
  const sizes = crop?.width ? `${crop.width}px` : coverSizes(size);
  const Frame = inline ? 'span' : 'div';
  const Aspect = inline ? InlineAspect : AspectRatio;

  // An image that finished before this component hydrated fires no event; read its state when it mounts.
  const track = useCallback(
    (element: HTMLImageElement | null) => {
      if (!element || !hasImage || !element.complete) return;
      const loaded = element.naturalWidth > 0;
      lifetime.setValue({
        outcome: loaded ? 'loaded' : 'failed',
        backdrop: loaded ? element.currentSrc || null : null,
      });
    },
    [hasImage, lifetime.setValue],
  );

  const colors = placeholderColors(subject);
  const dimensions = intrinsicSize(size, frameRatio);

  const frame = (
    <Frame
      className={cn('@container relative max-w-full shrink-0', inline && 'inline-block align-middle', className)}
      data-slot="cover"
      data-state={state}
      data-ratio={frameRatio}
      data-size={size}
      data-fit={fit ?? undefined}
      role={state === 'placeholder' && !decorative ? 'img' : undefined}
      aria-label={state === 'placeholder' && !decorative ? subject.title : undefined}
      aria-hidden={state === 'placeholder' && decorative ? true : undefined}
      style={coverFrameStyle(size, frameRatio, maxBlockSize)}
    >
      <Aspect
        ratio={ratioValue(frameRatio)}
        className={cn('@container overflow-hidden bg-muted ring-1 ring-foreground/10', coverRadius, frameClassName)}
      >
        {state === 'placeholder' ? (
          <>
            <Placeholder subject={subject} size={size} colors={colors} ratio={frameRatio} />
            {!concealed && !suppliedCover && emptyVisual}
          </>
        ) : (
          <>
            <span className="absolute inset-0" style={{ backgroundColor: image!.placeholder.color }} />
            {fit === 'cover' || state === 'withheld' ? (
              <Thumbhash hash={image!.placeholder.thumbhash} blurred={state === 'withheld'} />
            ) : null}
            {state === 'withheld' ? (
              <Withheld text={text} />
            ) : (
              <>
                <picture
                  key={lifetime.generation}
                  data-crop-ratio={insetRatio}
                  className={inset ? 'absolute inset-0 z-[1] m-auto overflow-hidden' : undefined}
                  style={inset}
                >
                  {(['avif', 'webp'] as const).map((format) =>
                    variants.some((variant) => variant.format === format) ? (
                      <source
                        key={format}
                        type={`image/${format}`}
                        srcSet={resolvedCoverSrcSet(variants, format)}
                        sizes={sizes}
                      />
                    ) : null,
                  )}
                  <img
                    ref={track}
                    className={cn(
                      'absolute inset-0 z-[1] size-full',
                      objectFit === 'cover' ? 'object-cover' : 'object-contain',
                    )}
                    style={{
                      objectPosition: position,
                      ...(crop || (zoom && zoom !== 100)
                        ? {
                            height: '100%',
                            width: '100%',
                            objectFit: objectFit ?? undefined,
                            transformOrigin: position,
                            transform: zoom ? `scale(${zoom / 100})` : undefined,
                          }
                        : {}),
                    }}
                    src={fallback?.src ?? ''}
                    srcSet={resolvedCoverSrcSet(variants, fallbackFormat)}
                    sizes={sizes}
                    width={dimensions.width}
                    height={dimensions.height}
                    alt={decorative ? '' : subject.title}
                    loading={priority ? 'eager' : 'lazy'}
                    fetchPriority={priority ? 'high' : undefined}
                    decoding="async"
                    onLoad={(event) => {
                      const loaded = event.currentTarget.naturalWidth > 0;
                      lifetime.setValue({
                        outcome: loaded ? 'loaded' : 'failed',
                        backdrop: loaded ? event.currentTarget.currentSrc || null : null,
                      });
                    }}
                    onError={() => lifetime.setValue({ outcome: 'failed', backdrop: null })}
                  />
                </picture>
                {fit === 'contain' && (
                  <span
                    aria-hidden="true"
                    data-slot="cover-backdrop"
                    className="absolute inset-0 scale-110 bg-cover bg-center blur-xl brightness-50"
                    style={{
                      backgroundImage: lifetime.value.backdrop
                        ? `url(${JSON.stringify(lifetime.value.backdrop)})`
                        : undefined,
                    }}
                  />
                )}
              </>
            )}
          </>
        )}
      </Aspect>
      {state === 'loaded' && image?.credit ? loadedCredit : null}
      {action && image && state !== 'withheld' && state !== 'placeholder' ? (
        <Button
          type="button"
          variant="ghost"
          className={cn(
            'absolute inset-0 z-[2] size-full cursor-zoom-in rounded-[inherit] hover:bg-transparent active:translate-y-0',
            coverRadius,
          )}
          aria-label={action.label}
          onClick={action.onActivate}
        />
      ) : null}
      {state === 'withheld' ? <RevealButton text={text} onReveal={() => reveal.setValue(true)} /> : null}
    </Frame>
  );

  return frame;
}

function Thumbhash({ hash, blurred }: { hash: string; blurred: boolean }) {
  const url = thumbhashImage(hash);
  if (!url) return null;
  return (
    <span
      className={cn('absolute inset-0 bg-cover bg-center', blurred && 'scale-125 blur-xl')}
      style={{ backgroundImage: `url(${url})` }}
    />
  );
}

/** Portraits keep a binding and a low-contrast pattern, even at thumbnail size. */
function Placeholder({
  subject,
  size,
  colors,
  ratio,
}: {
  subject: CoverSubject;
  size: CoverSize;
  colors: { background: string; foreground: string };
  ratio: CoverRatio;
}) {
  // CJK permits character boundaries; other unbroken words must fit the field at one em per character.
  const words = subject.title.split(/[\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}-]+/u);
  const longest = words.reduce((length, word) => Math.max(length, Array.from(word).length), 1);
  const titleSize = Math.min(14, 84 / longest);
  const portrait = ratioValue(ratio) < 1;
  const Icon = subject.types.includes('schema:Book') ? BookOpenIcon : ImageIcon;
  // Reserve padding and the optional two-line byline; clamp only to whole lines that fit the frame.
  const titleLines = Math.max(
    1,
    Math.floor((100 / ratioValue(ratio) - 16 - (subject.byline ? 32 : 0)) / (titleSize * 1.2)),
  );
  const icon = (
    <span className={cn('absolute inset-0 flex items-center justify-center', size === 'fill' && '@min-[64px]:hidden')}>
      <Icon
        data-slot="cover-placeholder-icon"
        aria-hidden
        className="size-[42cqw] max-h-6 max-w-6 opacity-90"
        strokeWidth={1.6}
      />
    </span>
  );
  const title = (
    <span
      className={cn(
        'absolute inset-0 flex flex-col justify-between gap-[6cqw] p-[8cqw]',
        portrait && 'text-center',
        size === 'fill' && '@max-[64px]:hidden',
      )}
    >
      <span
        data-slot="cover-placeholder-title"
        dir="auto"
        className={cn('line-clamp-6 font-work-title leading-[1.2] font-semibold text-balance', portrait && 'my-auto')}
        style={{
          fontSize: `min(${titleSize}cqw, 1.625rem)`,
          wordBreak: 'normal',
          overflowWrap: 'normal',
          WebkitLineClamp: titleLines,
        }}
      >
        {subject.title}
      </span>
      {subject.byline ? (
        <span
          className="line-clamp-2 shrink-0 border-t pt-[4cqw] font-sans font-medium wrap-anywhere"
          style={{ fontSize: 'min(6.5cqw, 0.9375rem)', borderColor: `${colors.foreground}66` }}
        >
          {subject.byline}
        </span>
      ) : null}
    </span>
  );
  return (
    <span
      className="absolute inset-0"
      style={{
        backgroundColor: colors.background,
        color: colors.foreground,
        containerType: 'inline-size',
        backgroundImage: portrait
          ? 'linear-gradient(90deg, #0002, #0000 2%, #0003 4%, #fff1 5%, #fff0 7%), linear-gradient(165deg, transparent 40%, #0003)'
          : undefined,
      }}
    >
      {portrait && (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-2/5 opacity-20"
          style={{
            background:
              'repeating-radial-gradient(ellipse 72% 95% at 75% 125%, transparent 0, currentColor 1px, transparent 2px 7cqw)',
            maskImage: subject.byline ? 'linear-gradient(transparent, #0006)' : 'linear-gradient(transparent, black)',
          }}
        />
      )}
      {size === 'xs' ? (
        icon
      ) : size === 'fill' ? (
        <>
          {icon}
          {title}
        </>
      ) : (
        title
      )}
    </span>
  );
}

/** The label of a withheld cover, over its blurred ThumbHash; the reveal control sits beside it. */
function Withheld({ text }: { text: CoverLabels }) {
  return (
    <span className="absolute inset-0 bg-black/20">
      <span className="sr-only @max-[119px]:block @min-[120px]:not-sr-only @min-[120px]:absolute @min-[120px]:inset-x-2 @min-[120px]:top-[18%] @min-[120px]:mx-auto @min-[120px]:w-fit @min-[120px]:max-w-[calc(100%-1rem)] @min-[120px]:rounded-md @min-[120px]:bg-background/95 @min-[120px]:px-2 @min-[120px]:py-1 @min-[120px]:text-center @min-[120px]:text-xs @min-[120px]:font-medium @min-[120px]:text-foreground">
        {text.withheld}
      </span>
    </span>
  );
}

function RevealButton({ text, onReveal }: { text: CoverLabels; onReveal: () => void }) {
  return (
    <span className="pointer-events-none absolute inset-x-0 bottom-[16%] flex justify-center @max-[119px]:inset-0 @max-[119px]:bottom-0 @max-[119px]:items-center">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="pointer-events-auto h-auto min-h-6 max-w-full whitespace-normal"
        onClick={onReveal}
        aria-label={text.reveal}
      >
        <EyeIcon aria-hidden />
        <span className="@max-[119px]:hidden">{text.reveal}</span>
      </Button>
    </span>
  );
}
