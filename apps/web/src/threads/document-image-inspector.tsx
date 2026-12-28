import { Info, Maximize } from 'lucide-react';
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { GalleryInspection } from '@rezics/ui/gallery';
import {
  actualPixelZoom,
  MediaButton,
  MediaStage,
  MediaViewerDialog,
  type MediaPosition,
  type MediaZoom,
} from '@rezics/ui/media-viewer';
import { Dialog, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { m } from '../paraglide/messages.js';
import type { DocumentImagePresentation } from './document-media';
import { DocumentImageCredit } from './document-image-credit-text';
import { DocumentImageInspectionControls } from './document-image-inspection-controls';
import { selectDocumentImageInspectionVariant, type DocumentImageInspectionMode } from './document-image-inspection';
import { usePostImageViewer } from './post-image-viewer';

export const DocumentImageGallery = createContext<GalleryInspection | undefined>(undefined);

export type DocumentImageTile = { index: number; count: number; tabIndex: 0 | -1 };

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
  tile,
  ready = true,
  hidden = false,
  ...details
}: ImageDetails & {
  description: string | undefined;
  stage?: boolean;
  stageImage: ReactNode;
  tile?: DocumentImageTile | undefined;
  ready?: boolean;
  hidden?: boolean;
}) {
  const { image, alt, title, locale, onUnavailable } = details;
  const options = { locale: locale as never };
  const inspect = m.document_image_inspect({}, options);
  const action = tile && tile.count > 1 ? `${inspect} ${tile.index + 1} / ${tile.count}` : inspect;
  const label = description ? `${action} — ${description}` : action;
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
  const inlineClass = tile
    ? 'block size-full cursor-zoom-in rounded-xl focus-visible:outline-2 focus-visible:-outline-offset-4! focus-visible:outline-white focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black'
    : 'block w-fit max-w-full cursor-zoom-in rounded-xl text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default';
  const enlarge = stage && ready && (
    <MediaButton
      className="absolute end-0 bottom-0 size-12 text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
      aria-label={label}
      aria-haspopup="dialog"
      onClick={gallery ? undefined : (event) => setOpener(event.currentTarget)}
    >
      <Maximize aria-hidden="true" />
    </MediaButton>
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
        tabIndex={tile?.tabIndex}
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
    fullscreen: m.subject_gallery_fullscreen({}, options),
    exitFullscreen: m.subject_gallery_exit_fullscreen({}, options),
    previous: m.subject_gallery_previous({}, options),
    next: m.subject_gallery_next({}, options),
  };
}

export function DocumentImageViewer({
  trigger,
  onClose,
  finite = false,
  index,
  count,
  onSelect,
  ...details
}: ImageDetails & MediaPosition & { trigger: HTMLButtonElement; onClose: () => void }) {
  const labels = imageViewerLabels(details.locale);
  const position = { index, count, onSelect, finite };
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
        title={details.title || labels.label}
        showTitle={!!details.title}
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
  finite = false,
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
  const [expanded, setExpanded] = useState(false);
  if (!variant || !media) return null;
  const size = m.document_image_inspection_size({ width: variant.width, height: variant.height }, options);
  const status =
    mode === 'fit'
      ? m.document_image_inspection_fit_state({}, options)
      : mode === 'actual'
        ? m.document_image_inspection_actual_state({}, options)
        : null;

  return (
    <div className="relative min-h-0 min-w-0 text-white">
      <div data-slot="document-image-inspection-stage" data-scale={mode} className="size-full min-h-0 min-w-0">
        <MediaStage
          finite={finite}
          index={index}
          count={count}
          onSelect={onSelect}
          labels={labels}
          media={media}
          onError={onUnavailable}
          zoom={{
            ref: zoom,
            tools: (
              <DocumentImageInspectionControls
                key="size"
                mode={mode}
                locale={locale}
                onModeChange={(next) => {
                  zoom.current?.changeZoom(next === 'fit' ? 1 : actualPixelZoom(zoom.current));
                  setMode(next);
                }}
              />
            ),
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
      <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/80 to-transparent px-3 pt-4 sm:px-4">
        <div className="flex min-h-12 min-w-0 items-center justify-end gap-2">
          {image.credit && (
            <div
              role="group"
              aria-label={m.document_image_credit({}, options)}
              className="me-auto max-h-[15dvh] min-w-0 overflow-y-auto text-sm text-white [overflow-wrap:anywhere]"
            >
              <DocumentImageCredit credit={image.credit} locale={locale} />
            </div>
          )}
          <MediaButton
            aria-label={m.subject_gallery_info({}, options)}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <Info aria-hidden />
          </MediaButton>
        </div>
        <div
          hidden={!expanded}
          role="region"
          aria-label={m.subject_gallery_info({}, options)}
          tabIndex={0}
          className="absolute inset-x-0 bottom-full max-h-[25dvh] space-y-2 overflow-y-auto overscroll-contain bg-black/80 p-3 text-sm text-white sm:px-4 [overflow-wrap:anywhere] focus-visible:outline-2"
        >
          <p role="status" className="text-xs text-white/80">
            {status && `${status} · `}
            {size}
          </p>
          {title && (
            <p className="whitespace-pre-wrap">
              <strong>{m.editor_media_image_title({}, options)}</strong> · {title}
            </p>
          )}
          {alt && (
            <p className="whitespace-pre-wrap">
              <strong>{m.document_image_inspection_alt({}, options)}</strong> · {alt}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
