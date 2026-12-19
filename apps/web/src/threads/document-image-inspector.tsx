import { DocumentImageCredit } from './document-image-credit';
import { Maximize } from 'lucide-react';
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { GalleryInspection } from '@rezics/ui/gallery';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { DocumentImagePresentation } from './document-media';
import { DocumentImageInspectionControls } from './document-image-inspection-controls';
import { selectDocumentImageInspectionVariant, type DocumentImageInspectionMode } from './document-image-inspection';

/** A filmstrip keeps one dialog mounted while the admitted document image changes. */
export const DocumentImageGallery = createContext<GalleryInspection | undefined>(undefined);

export function DocumentImageInspector({
  image,
  alt,
  title,
  description,
  locale,
  onUnavailable,
  stage = false,
  stageImage,
}: {
  image: DocumentImagePresentation;
  alt: string;
  title: string | undefined;
  description: string | undefined;
  locale: string;
  onUnavailable: () => void;
  stage?: boolean;
  stageImage?: ReactNode;
}) {
  const options = { locale: locale as never };
  const inspect = m.document_image_inspect({}, options);
  const gallery = useContext(DocumentImageGallery);
  const [standalone, setOpen] = useState(false);
  const open = gallery ? !!gallery.panel : standalone;
  const metadata = open
    ? [
        title && m.editor_media_image_title({}, options),
        alt && m.document_image_inspection_alt({}, options),
        image.credit && m.document_image_credit({}, options),
      ]
        .filter(Boolean)
        .join(' · ')
    : null;
  const [mode, setMode] = useState<DocumentImageInspectionMode>('fit');
  if (!open && mode !== 'fit') setMode('fit');
  const openRef = useRef(false);
  const visitRef = useRef(0);
  // Variant work is paid only by the selected image while its one inspector is open.
  const variant = useMemo(() => (open ? selectDocumentImageInspectionVariant(image) : null), [image, open]);

  const changeOpen = (next: boolean) => {
    if (next) {
      visitRef.current += 1;
      openRef.current = true;
      setMode('fit');
    } else {
      openRef.current = false;
    }
    setOpen(next);
  };
  const visit = visitRef.current;
  const failCurrentVisit = () => {
    if (gallery?.panel?.isConnected || (openRef.current && visitRef.current === visit)) onUnavailable();
  };

  const triggers = (
    <>
      {stageImage && (
        <DialogTrigger
          aria-label={m.document_image_inspection_title({}, options)}
          className="block size-full cursor-zoom-in rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
        >
          {stageImage}
        </DialogTrigger>
      )}
      <DialogTrigger
        aria-label={description ? `${inspect} — ${description}` : stage ? inspect : undefined}
        render={
          stage ? (
            <Button type="button" variant="secondary" size="icon" className="absolute end-0 bottom-0 size-12" />
          ) : (
            <Button type="button" variant="link" size="sm" className="ui-control-sm" />
          )
        }
      >
        {stage ? <Maximize aria-hidden="true" /> : inspect}
      </DialogTrigger>
    </>
  );
  const inspection = variant && (
    <>
      <div
        data-slot="document-image-inspection-stage"
        data-scale={mode}
        onKeyDown={(event) => {
          // Actual size uses native scrolling to pan the image.
          if (mode === 'actual' && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key))
            event.stopPropagation();
        }}
        role="region"
        aria-label={m.document_image_inspection_title({}, options)}
        tabIndex={0}
        className="min-h-0 min-w-0 overflow-auto overscroll-contain rounded-md bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <img
          src={variant.src}
          width={variant.width}
          height={variant.height}
          alt={alt}
          loading="eager"
          decoding="async"
          onError={failCurrentVisit}
          className={mode === 'fit' ? 'block h-full w-full object-contain' : 'block max-h-none max-w-none'}
          style={
            mode === 'fit'
              ? { width: '100%', height: '100%', objectFit: 'contain' }
              : { width: `${variant.width}px`, height: `${variant.height}px` }
          }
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
    </>
  );
  if (gallery) {
    return (
      <>
        {triggers}
        {gallery.panel &&
          variant &&
          createPortal(
            <div className="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-3">
              <DocumentImageInspectionControls mode={mode} variant={variant} locale={locale} onModeChange={setMode} />
              {inspection}
            </div>,
            gallery.panel,
          )}
      </>
    );
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      {triggers}
      {open && variant ? (
        <DialogContent
          showCloseButton={false}
          className="grid h-[calc(100dvh-1rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-[calc(100dvw-1rem-env(safe-area-inset-left)-env(safe-area-inset-right))] max-h-none max-w-none grid-rows-[auto_minmax(0,1fr)_auto] gap-3 overflow-hidden rounded-xl p-3 motion-reduce:animate-none motion-reduce:duration-0 motion-reduce:transition-none sm:h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] sm:w-[calc(100dvw-2rem-env(safe-area-inset-left)-env(safe-area-inset-right))] sm:p-5 sm:max-w-none"
        >
          <DialogHeader className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
            <div className="min-w-0 space-y-3">
              <div className="min-w-0 space-y-1">
                <DialogTitle className="[overflow-wrap:anywhere]">
                  {m.document_image_inspection_title({}, options)}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  {description ||
                    m.document_image_inspection_size({ width: variant.width, height: variant.height }, options)}
                </DialogDescription>
              </div>
              <DocumentImageInspectionControls mode={mode} variant={variant} locale={locale} onModeChange={setMode} />
            </div>
            <DialogClose
              render={
                <Button
                  className="ui-touch-target"
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={m.document_image_inspection_close({}, options)}
                />
              }
            >
              <span aria-hidden="true">×</span>
            </DialogClose>
          </DialogHeader>

          {inspection}
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
