import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { selectDocumentImageInspectionVariant } from '../../../threads/document-image-inspection';
import { DocumentImageGallery } from '../../../threads/document-image-gallery';
import { ReadingDisclosureScope } from '@rezics/ui/cover';
import { SpoilerBlur } from '@rezics/ui/spoiler-blur';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { NativeDocumentImage, type DocumentImagePresentation } from '../../../threads/document-media';
import type { Reader } from '../../../subject/reader';
import type { Stmt } from '../../pages/shared';
import { PreviewSource } from './preview-source';
import { ArtworkReaderContext } from './session';

const compactWrap = 'ui-control-sm justify-start text-start';
import { canonicalMediaId, type ArtworkResult, type ArtworkTransport } from './read';

type Selection = { key: string; id: string };
type Reading = { selection: Selection; result: ArtworkResult | { kind: 'loading' } };
const ArtworkContext = createContext<{
  incarnation?: number;
  canRead?: boolean;
  reading?: Reading | undefined;
  select?: ((selection: Selection) => void) | undefined;
  retire?: ((key: string) => void) | undefined;
  fallback?: RefObject<HTMLDivElement | null> | undefined;
}>({});

export function useArtworkVisit() {
  const { incarnation, canRead } = useContext(ArtworkContext);
  return { incarnation, canRead };
}

/** One caller incarnation and one explicitly selected media window; A → B → A never restores state. */
export function SubjectArtworkBoundary({
  source,
  identity,
  preferences,
  label,
  children,
}: {
  source: object;
  identity: string;
  preferences?: Reader | undefined;
  label: string;
  children: ReactNode;
}) {
  const reader = useContext(ArtworkReaderContext);
  const admission = useRef<{ source: object; reader: unknown; retired: boolean }>({
    source,
    reader: reader.incarnation,
    retired: false,
  });
  if (admission.current.source !== source) admission.current = { source, reader: reader.incarnation, retired: false };
  else if (admission.current.reader === null && !admission.current.retired)
    admission.current.reader = reader.incarnation;
  else if (admission.current.reader !== reader.incarnation) admission.current.retired = true;
  const preferenceIdentity = preferences && JSON.stringify([preferences.spoilerLevel, preferences.suitability]);
  const previous = useRef<{
    source: object;
    identity: string;
    reader: unknown;
    preferences: string | undefined;
    prepared: boolean;
    generation: number;
  } | null>(null);
  const before = previous.current;
  const sameVisit = before?.source === source && before.identity === identity;
  const firstPreferences = sameVisit && !before.prepared && preferences !== undefined;
  const firstAuthority = sameVisit && before.reader === null && !admission.current.retired;
  const replaced =
    !sameVisit ||
    (!firstAuthority && before.reader !== reader.incarnation) ||
    (!firstPreferences && before.preferences !== preferenceIdentity);
  previous.current = {
    source,
    identity,
    reader: reader.incarnation,
    preferences: preferenceIdentity,
    prepared: (sameVisit && before.prepared) || preferences !== undefined,
    generation: (before?.generation ?? 0) + Number(replaced),
  };
  const fallback = useRef<HTMLDivElement>(null);
  return (
    <div ref={fallback} tabIndex={-1} role="group" aria-label={label} className="min-w-0 ">
      <ArtworkVisit
        generation={previous.current.generation}
        read={admission.current.retired ? undefined : reader.read}
        current={reader.current}
        fallback={fallback}
      >
        {children}
      </ArtworkVisit>
    </div>
  );
}

function ArtworkVisit({
  generation,
  read,
  current,
  fallback,
  children,
}: {
  generation: number;
  read?: ArtworkTransport | undefined;
  current?: (() => boolean) | undefined;
  fallback: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const [reading, setReading] = useState<Reading>();
  const request = useRef(0);
  const selected = useRef<string | undefined>(undefined);
  const previous = useRef(generation);
  if (previous.current !== generation) {
    previous.current = generation;
    request.current++;
    selected.current = undefined;
    if (reading) setReading(undefined);
  }
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current++;
    };
  }, []);
  const retire = useCallback((key: string) => {
    if (selected.current !== key) return;
    selected.current = undefined;
    request.current++;
    setReading(undefined);
  }, []);
  const select = async (selection: Selection) => {
    if (previous.current !== generation || reading?.result.kind === 'loading' || current?.() === false) return;
    const attempt = ++request.current;
    selected.current = selection.key;
    setReading({ selection, result: { kind: 'loading' } });
    let result: ArtworkResult;
    try {
      result = (await read?.(selection.id)) ?? { kind: 'unavailable' };
    } catch {
      result = { kind: 'unavailable' };
    }
    if (mounted.current && previous.current === generation && request.current === attempt && current?.() !== false)
      setReading({ selection, result });
  };
  return (
    <ArtworkContext.Provider value={{ incarnation: generation, canRead: !!read, reading, select, retire, fallback }}>
      {children}
    </ArtworkContext.Provider>
  );
}

/** Keep the fact's position while preparation changes its threshold; native disclosure still decides admission. */
export function SubjectArtworkDisclosure({
  identity,
  spoilerLevel,
  gated,
  label,
  hideLabel,
  children,
}: {
  identity: string;
  spoilerLevel: Reader['spoilerLevel'];
  gated: boolean;
  label: string;
  hideLabel?: string | undefined;
  children: ReactNode;
}) {
  return (
    <SpoilerBlur
      key={identity}
      resetKey={spoilerLevel}
      gated={gated}
      label={label}
      hideLabel={hideLabel ?? m.subject_spoiler_hide()}
      defer
    >
      <div className="space-y-2">{children}</div>
    </SpoilerBlur>
  );
}

/** Only the ordinary fact branch supplies this exact original assertion, after its statement spoiler gate. */
export function SubjectArtwork({
  subject,
  statement,
  title,
  propertyLabel,
  locale,
  suitability,
  preview = false,
  galleryPage = false,
  stage = false,
}: {
  subject: string;
  statement: Stmt;
  title: string;
  propertyLabel: string;
  locale: string;
  suitability: Reader['suitability'];
  /** A gallery may preview its one selected image after the reader admits artwork. */
  preview?: boolean;
  galleryPage?: boolean;
  stage?: boolean;
}) {
  const { incarnation } = useContext(ArtworkContext);
  const disclosure = useContext(ReadingDisclosureScope);
  const identity = JSON.stringify([incarnation, subject, statement, title, propertyLabel, locale, disclosure]);
  return (
    <ArtworkFact
      key={identity}
      identity={identity}
      statement={statement}
      title={title}
      propertyLabel={propertyLabel}
      locale={locale}
      suitability={suitability}
      preview={preview}
      galleryPage={galleryPage}
      stage={stage}
    />
  );
}

function ArtworkFact({
  identity,
  statement,
  title,
  propertyLabel,
  locale,
  suitability,
  preview,
  galleryPage,
  stage,
}: {
  identity: string;
  statement: Stmt;
  title: string;
  propertyLabel: string;
  locale: string;
  suitability: Reader['suitability'];
  preview: boolean;
  galleryPage: boolean;
  stage: boolean;
}) {
  const { reading, select, retire, fallback, canRead } = useContext(ArtworkContext);
  const gallery = useContext(DocumentImageGallery);
  const [disclosure, setDisclosure] = useState<'default' | 'revealed' | 'hidden'>('default');
  const revealed = disclosure === 'revealed' || (disclosure === 'default' && suitability === 'show');
  useLayoutEffect(() => () => retire?.(identity), [identity, retire]);
  const options = { locale: locale as never };
  const content = statement.value.type === 'value' ? statement.value.content : undefined;
  const selected = reading?.selection.key === identity;
  const result = selected ? reading.result : undefined;
  const busy = reading?.result.kind === 'loading';
  const attemptedPreview = useRef(false);
  const surface = useRef<HTMLDivElement>(null);
  function keepFocus() {
    if (galleryPage && surface.current?.contains(document.activeElement))
      surface.current.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!preview || !canRead || !select || busy || result || suitability !== 'show' || !canonicalMediaId(content))
      return;
    let cancelled = false;
    queueMicrotask(() => {
      // Wait for the current reader and skip the disposed mount of a Strict Mode remount.
      if (cancelled || attemptedPreview.current) return;
      attemptedPreview.current = true;
      select({ key: identity, id: content });
    });
    return () => {
      cancelled = true;
    };
  }, [preview, canRead, select, busy, result, suitability, content, identity]);
  if (!canonicalMediaId(content)) return <p>{m.subject_artwork_unsupported({}, options)}</p>;
  const choose = () => {
    keepFocus();
    setDisclosure('revealed');
    select?.({ key: identity, id: content });
  };
  const alt = m.subject_artwork_alt({ title, property: propertyLabel }, options);
  const display = (
    <div
      ref={surface}
      tabIndex={galleryPage ? -1 : undefined}
      data-slot="subject-artwork"
      data-statement={statement.id}
      className={
        galleryPage
          ? !revealed || result?.kind !== 'ready'
            ? 'flex aspect-video min-w-0 flex-col items-center justify-center gap-3 rounded-xl bg-muted p-4 text-center wrap-anywhere'
            : 'min-w-0 space-y-2 wrap-anywhere [&_[data-slot=document-image]]:my-0 [&_img]:max-h-[60svh] [&_img]:object-contain'
          : stage
            ? 'relative flex h-full flex-col items-center justify-center gap-2 [overflow-wrap:anywhere]'
            : 'min-w-0 space-y-2 [overflow-wrap:anywhere]'
      }
    >
      {!revealed ? <p className="text-sm text-muted-foreground">{m.subject_artwork_withheld({}, options)}</p> : null}
      {revealed && result?.kind === 'loading' ? <p role="status">{m.candidate_loading({}, options)}</p> : null}
      {revealed && result?.kind === 'unavailable' ? (
        <p role="status">
          {result.reason === 'oversized'
            ? m.subject_artwork_oversized({}, options)
            : result.reason === 'timeout'
              ? m.subject_artwork_timeout({}, options)
              : m.content_edition_image_unavailable({}, options)}
        </p>
      ) : null}
      {revealed && result?.kind === 'ready' ? (
        <ArtworkImage
          image={result.image}
          alt={alt}
          locale={locale}
          fallback={fallback}
          stage={stage}
          preview={preview && !galleryPage}
        />
      ) : (
        <Button
          type="button"
          variant={galleryPage && !revealed ? 'default' : 'outline'}
          size="sm"
          disabled={busy || !select}
          className={galleryPage ? 'ui-control' : compactWrap}
          onClick={choose}
        >
          {result?.kind === 'unavailable'
            ? m.document_image_retry({}, options)
            : !revealed
              ? m.subject_artwork_reveal({}, options)
              : m.subject_artwork_view({}, options)}
        </Button>
      )}
      {revealed && suitability === 'blur' ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={compactWrap}
          onClick={() => {
            keepFocus();
            setDisclosure('hidden');
          }}
        >
          {m.subject_artwork_hide({}, options)}
        </Button>
      ) : null}
    </div>
  );
  return gallery?.panel && (!revealed || result?.kind !== 'ready') ? createPortal(display, gallery.panel) : display;
}

function ArtworkImage({
  image,
  alt,
  locale,
  fallback,
  stage,
  preview,
}: {
  preview: boolean;
  image: DocumentImagePresentation;
  alt: string;
  locale: string;
  fallback?: RefObject<HTMLDivElement | null> | undefined;
  stage: boolean;
}) {
  const src = selectDocumentImageInspectionVariant(image)?.src;
  useLayoutEffect(
    () => () => {
      // The shared inspector restores a surviving trigger on ordinary close. A retired caller has
      // no trigger; move focus only when this image's own portalled dialog was still open.
      const dialog = document.activeElement?.closest('[role="dialog"]');
      if (dialog && src && [...dialog.querySelectorAll('img')].some((img) => img.getAttribute('src') === src))
        queueMicrotask(() => {
          if (!dialog.isConnected && document.activeElement === document.body) fallback?.current?.focus();
        });
    },
    [fallback, src],
  );
  return (
    <NativeDocumentImage
      image={image}
      alt={alt}
      locale={locale}
      stage={stage}
      caption={preview && image.credit ? <PreviewSource label={alt} credit={image.credit} /> : undefined}
    />
  );
}
