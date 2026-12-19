import { Maximize } from 'lucide-react';
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { GalleryInspection } from '@rezics/ui/gallery';
import {
  actualPixelZoom,
  MediaStage,
  MediaViewerDialog,
  type MediaPosition,
  type MediaZoom,
} from '@rezics/ui/media-viewer';
import { Dialog, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { DocumentImagePresentation } from './document-media';
import { DocumentImageCredit } from './document-image-credit-text';
import { DocumentImageInspectionControls } from './document-image-inspection-controls';
import { selectDocumentImageInspectionVariant, type DocumentImageInspectionMode } from './document-image-inspection';
import { usePostImageViewer } from './post-image-viewer';

export const DocumentImageGallery = createContext<GalleryInspection | undefined>(undefined);

type ImageDetails = {
  image: DocumentImagePresentation;
  alt: string;
  title: string | undefined;
  locale: string;
  onUnavailable: () => void;
};

export function DocumentImageInspector({
  description,
  stage = false,
  stageImage,
  ready = true,
  hidden = false,
  ...details
}: ImageDetails & {
  description: string | undefined;
  stage?: boolean;
  stageImage: ReactNode;
  ready?: boolean;
  hidden?: boolean;
}) {
  const { image, alt, title, locale, onUnavailable } = details;
  const options = { locale: locale as never };
  const inspect = m.document_image_inspect({}, options);
  const label = description ? `${inspect} — ${description}` : inspect;
  const stageTitle = m.document_image_inspection_title({}, options);
  const gallery = useContext(DocumentImageGallery);
  const post = usePostImageViewer();
  const trigger = useRef<HTMLButtonElement>(null);
  const [opener, setOpener] = useState<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    if (gallery || stage || !post || !ready || hidden || !trigger.current) return;
    return post.register({ trigger: trigger.current, image, alt, title, onUnavailable });
  }, [post, gallery, stage, ready, hidden, image, alt, title, onUnavailable]);

  const stageClass = 'block size-full cursor-zoom-in rounded-lg focus-visible:outline-2 focus-visible:outline-ring';
  const inlineClass =
    'block w-fit max-w-full cursor-zoom-in rounded-xl text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default';
  const enlarge = stage && ready && (
    <Button
      type="button"
      variant="secondary"
      size="icon"
      className="absolute end-0 bottom-0 size-12"
      aria-label={label}
      aria-haspopup="dialog"
      onClick={gallery ? undefined : (event) => setOpener(event.currentTarget)}
    >
      <Maximize aria-hidden="true" />
    </Button>
  );
  if (gallery) {
    return (
      <>
        <DialogTrigger
          aria-label={ready ? (stage ? stageTitle : label) : undefined}
          className={stage ? stageClass : inlineClass}
          disabled={!ready}
          hidden={hidden}
        >
          {stageImage}
        </DialogTrigger>
        {enlarge && <DialogTrigger render={enlarge} />}
        {ready && gallery.panel && createPortal(<DocumentImageSlide {...details} {...gallery} />, gallery.panel)}
      </>
    );
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        disabled={!ready}
        hidden={hidden}
        aria-haspopup={ready ? 'dialog' : undefined}
        aria-label={ready ? (stage ? stageTitle : label) : undefined}
        className={stage ? stageClass : inlineClass}
        onClick={(event) => {
          if (post && !stage) post.open(event.currentTarget);
          else setOpener(event.currentTarget);
        }}
      >
        {stageImage}
      </button>
      {enlarge}
      {ready && opener && (
        <DocumentImageViewer
          {...details}
          index={0}
          count={1}
          onSelect={() => {}}
          trigger={opener}
          onClose={() => setOpener(null)}
        />
      )}
    </>
  );
}

function imageViewerLabels(locale: string) {
  const options = { locale: locale as never };
  return {
    label: m.document_image_inspection_title({}, options),
    close: m.document_image_inspection_close({}, options),
    previous: m.subject_gallery_previous({}, options),
    next: m.subject_gallery_next({}, options),
  };
}

export function DocumentImageViewer({
  trigger,
  onClose,
  index,
  count,
  onSelect,
  ...details
}: ImageDetails & MediaPosition & { trigger: HTMLButtonElement; onClose: () => void }) {
  const labels = imageViewerLabels(details.locale);
  const position = { index, count, onSelect };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <MediaViewerDialog
        {...position}
        labels={labels}
        title={labels.label}
        returnFocus={() => (trigger.isConnected && !trigger.disabled ? trigger : false)}
      >
        <DocumentImageSlide
          key={index}
          {...position}
          {...details}
          onUnavailable={() => {
            details.onUnavailable();
            onClose();
          }}
        />
      </MediaViewerDialog>
    </Dialog>
  );
}

/** Only a currently disclosed slide resolves its full-size derivative. */
function DocumentImageSlide({
  image,
  alt,
  title,
  locale,
  onUnavailable,
  index,
  count,
  onSelect,
}: ImageDetails & MediaPosition) {
  const options = { locale: locale as never };
  const labels = imageViewerLabels(locale);
  const variant = useMemo(() => selectDocumentImageInspectionVariant(image), [image]);
  const media = useMemo(
    () => variant && { type: 'image' as const, src: variant.src, width: variant.width, height: variant.height, alt },
    [variant, alt],
  );
  const zoom = useRef<MediaZoom>(null);
  const [mode, setMode] = useState<DocumentImageInspectionMode>('fit');
  if (!variant || !media) return null;
  const metadata = [
    title && m.editor_media_image_title({}, options),
    alt && m.document_image_inspection_alt({}, options),
    image.credit && m.document_image_credit({}, options),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-2">
      <DocumentImageInspectionControls
        mode={mode}
        variant={variant}
        locale={locale}
        onModeChange={(next) => {
          zoom.current?.changeZoom(next === 'fit' ? 1 : actualPixelZoom(zoom.current));
          setMode(next);
        }}
      />
      <div
        data-slot="document-image-inspection-stage"
        data-scale={mode}
        role="region"
        aria-label={labels.label}
        className="min-h-0 min-w-0"
      >
        <MediaStage
          index={index}
          count={count}
          onSelect={onSelect}
          labels={labels}
          media={media}
          onError={onUnavailable}
          zoom={{
            ref: zoom,
            in: m.asset_media_zoom_in({}, options),
            out: m.asset_media_zoom_out({}, options),
            onChange: (value) => {
              const actual = zoom.current && Math.abs(value - actualPixelZoom(zoom.current)) < 0.001;
              setMode((current) =>
                value === 1 && !(actual && current === 'actual') ? 'fit' : actual ? 'actual' : 'zoom',
              );
            },
          }}
        />
      </div>
      {metadata ? (
        <div
          role="region"
          aria-label={metadata}
          tabIndex={0}
          className="max-h-[25dvh] min-w-0 space-y-3 overflow-y-auto overscroll-contain [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {image.credit ? (
            <div
              role="group"
              aria-label={m.document_image_credit({}, options)}
              className="min-w-0 break-words text-sm text-muted-foreground [overflow-wrap:anywhere]"
            >
              <DocumentImageCredit credit={image.credit} locale={locale} />
            </div>
          ) : null}
          {title ? (
            <section aria-label={m.editor_media_image_title({}, options)} className="min-w-0 space-y-1">
              <h2 className="text-sm font-medium">{m.editor_media_image_title({}, options)}</h2>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{title}</p>
            </section>
          ) : null}
          {alt ? (
            <section aria-label={m.document_image_inspection_alt({}, options)} className="min-w-0 space-y-1">
              <h2 className="text-sm font-medium">{m.document_image_inspection_alt({}, options)}</h2>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{alt}</p>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
