import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Eye, EyeOff } from 'lucide-react';
import { pickText } from '@rezics/composition';
import { Cover, useIncarnationState, type CoverRatio } from '@rezics/ui/cover';
import { Button } from '@rezics/ui/shadcn/button';
import { createContext, useContext, type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import type { StatementFieldsRead, StatementInput } from '../features/catalogue/statement-editor-contract';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { browserSessionOwner } from '../reader/lifetime/index';
import { CoverCredit } from '../shell/cover-credit';
import { artworkRoleLabels, Choice, Range } from './artwork-controls';
import { lookupSubjectPreviews, type SubjectPreviewRecord } from './preview-lookup';

const roleKey = 'rezics:imageRole';
const xKey = 'rezics:imageFocusX';
const yKey = 'rezics:imageFocusY';
const zoomKey = 'rezics:imageZoom';
export const artworkQualifiers = [roleKey, xKey, yKey, zoomKey];
type Role = SubjectPreviewRecord['artwork'][number]['role'];

function content(draft: StatementInput, key: string) {
  const part = draft.qualifiers?.find((part) => part.property.id === key);
  return part?.value.type === 'value' && typeof part.value.content === 'string' ? part.value.content : undefined;
}

function patch(draft: StatementInput, changes: Record<string, string | undefined>): StatementInput {
  const qualifiers = (draft.qualifiers ?? []).filter((part) => !Object.hasOwn(changes, part.property.id));
  for (const [id, value] of Object.entries(changes)) {
    if (value !== undefined) qualifiers.push({ property: { id }, value: { type: 'value', content: value } });
  }
  return { ...draft, qualifiers };
}

function useArtwork(subject: string | undefined, locale: string, statement?: string, suitability?: 'blur' | 'show') {
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const [retry, setRetry] = useState(0);
  const [read, setRead] = useState<{ key: string; record: SubjectPreviewRecord | null }>();
  const scope = JSON.stringify([subject, locale, statement, suitability, owner.revision]);
  const revealed = useIncarnationState<string[]>(scope, () => []);
  const waiting = suitability === 'blur' && !revealed.value.length;
  const key = JSON.stringify([scope, revealed.generation, retry]);
  useEffect(() => {
    if (!subject || waiting) return;
    const controller = new AbortController();
    void lookupSubjectPreviews([subject], controller.signal, statement)
      .then((records) => {
        if (controller.signal.aborted) return;
        const record = records.get(subject);
        setRead({ key, record: record?.id === subject ? record : null });
      })
      .catch(() => {
        if (!controller.signal.aborted) setRead({ key, record: null });
      });
    return () => controller.abort();
  }, [subject, key, statement, waiting]);
  const record = read?.key === key ? read.record : undefined;
  return {
    record,
    key,
    waiting,
    concealed: (media: string) =>
      (suitability === 'blur' ||
        (!!statement && record?.artwork.some(({ cover }) => cover.media === media && !!cover.withheld))) &&
      !revealed.value.includes(media),
    revealed: (media: string) => revealed.value.includes(media),
    reveal: (media: string) => revealed.setValue([...revealed.value, media]),
    retry: () => setRetry((n) => n + 1),
  };
}

const Artwork = createContext<ReturnType<typeof useArtwork> | null>(null);

/** Keep the current selection, picker and confirmation on the same reader-scoped preview. */
export function GalleryProposal({
  subject,
  locale,
  children,
  statement,
  suitability,
}: {
  statement: string;
  suitability: 'blur' | 'show';
  subject: string;
  locale: string;
  children: ReactNode;
}) {
  const value = useArtwork(subject, locale, statement, suitability);
  return <Artwork value={value}>{children}</Artwork>;
}

export function GalleryProposalImage({
  media,
  locale,
  current = false,
}: {
  media: unknown;
  locale: string;
  current?: boolean;
}) {
  const artwork = useContext(Artwork);
  if (!artwork || typeof media !== 'string') return null;
  return <ArtworkImage artwork={artwork} media={media} locale={locale} current={current} />;
}

function ArtworkImage({
  artwork,
  media,
  locale,
  current,
}: {
  artwork: ReturnType<typeof useArtwork>;
  media: string;
  locale: string;
  current?: boolean;
}) {
  const { record, retry } = artwork;
  const failed = useIncarnationState(JSON.stringify([artwork.key, media]), () => false);
  const cover = record?.artwork.find((item) => item.cover.media === media)?.cover;
  const o = { locale: locale as never };
  if (artwork.waiting || (cover && artwork.concealed(media)))
    return (
      <div className="flex aspect-video flex-col items-center justify-center gap-3 rounded-lg bg-muted px-4 text-center">
        <span className="text-sm text-muted-foreground">{m.subject_artwork_withheld({}, o)}</span>
        <Button className="ui-control" type="button" onClick={() => artwork.reveal(media)}>
          {m.subject_artwork_reveal({}, o)}
        </Button>
      </div>
    );
  if (record === undefined) return <p role="status">{m.candidate_loading({}, o)}</p>;
  if (!record || !cover || failed.value)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span role="status">{m.editor_media_image_unavailable({}, o)}</span>
        {(current || failed.value) && (
          <Button className="ui-control" type="button" variant="outline" onClick={retry}>
            {m.subject_view_retry({}, o)}
          </Button>
        )}
      </div>
    );
  return (
    <div className="w-full font-normal" onErrorCapture={() => failed.setValue(true)}>
      <Cover
        size="fill"
        subject={record}
        cover={cover}
        suitability={artwork.revealed(media) ? 'show' : 'blur'}
        src={coverSrc}
        ratio="16:9"
        crop={{ fit: 'contain' }}
        labels={{ reveal: m.subject_artwork_reveal({}, o), withheld: m.subject_gallery_image({}, o) }}
        loadedCredit={<CoverCredit cover={cover} locale={locale} full label={m.subject_gallery_image({}, o)} />}
      />
    </div>
  );
}

/** The image remains a cited selection. A crop is local to this proposal, never a mutation of the file. */
export function SubjectArtworkEditor({
  subject,
  locale,
  current,
  draft,
  change,
}: {
  subject: string;
  locale: string;
  current: StatementFieldsRead;
  draft: StatementInput;
  change: (draft: StatementInput) => void;
}) {
  const shared = useContext(Artwork);
  const local = useArtwork(shared ? undefined : subject, locale);
  const preview = shared ?? local;
  const { record, retry, concealed } = preview;
  const labels = artworkRoleLabels();
  const options = { locale: locale as never };
  const gallery = draft.property.id === 'rezics:galleryImage';
  const media = draft.value.type === 'value' ? draft.value.content : undefined;
  const role = content(draft, roleKey);
  const chosen: Role | 'auto' = role && Object.hasOwn(labels, role) ? (role as Role) : 'auto';
  const artwork = record?.artwork ?? [];
  const images = new Map<string, (typeof artwork)[number]['cover']>();
  for (const { cover } of artwork) if (!images.has(cover.media)) images.set(cover.media, cover);
  const choices = [...images.values()];
  const original = gallery && current.source?.value.type === 'value' ? current.source.value.content : undefined;
  const imageName = (index: number) =>
    m.subject_gallery_entry({ kind: m.subject_gallery_image({}, options), index: index + 1 }, options);
  const selected =
    artwork.find((item) => item.role === chosen && item.cover.media === media)?.cover ??
    (typeof media === 'string' ? images.get(media) : undefined);
  const title = (id: string) => pickText(current.release.properties[id]?.labels ?? {}, locale).text;
  const ratio: CoverRatio =
    chosen === 'avatar' || chosen === 'icon' || chosen === 'logo'
      ? '1:1'
      : chosen === 'banner' || chosen === 'background'
        ? '16:9'
        : '5:7';
  const x = Number(content(draft, xKey) ?? Math.round((selected?.focalPoint?.x ?? 0.5) * 100));
  const y = Number(
    content(draft, yKey) ?? Math.round((selected?.focalPoint?.y ?? (chosen === 'avatar' ? 0 : 0.5)) * 100),
  );
  const zoom = Number(content(draft, zoomKey) ?? 100);
  const clear = { [xKey]: undefined, [yKey]: undefined, [zoomKey]: undefined };
  const description = pickText(current.release.properties[roleKey]?.descriptions ?? {}, locale).text;
  return (
    <div className="grid min-w-0 gap-4">
      {gallery && typeof media === 'string' && media && (shared || !!images.size) && (
        <ArtworkImage media={media} artwork={preview} locale={locale} />
      )}
      {record && images.size ? (
        <div
          className={gallery ? 'grid grid-cols-3 items-start gap-2' : 'flex flex-wrap items-start gap-3'}
          role="group"
          aria-label={m.realm_appearance_choose({}, options)}
        >
          {choices.map((cover, index) => {
            const hidden = concealed(cover.media);
            const restore = original === cover.media && media !== original;
            return (
              <div key={cover.media} className={gallery ? 'grid min-w-0 gap-1' : 'grid max-w-28 gap-1'}>
                <Button
                  type="button"
                  variant="ghost"
                  className={
                    gallery
                      ? 'relative h-auto w-full rounded-lg p-1 aria-pressed:ring-2 aria-pressed:ring-primary'
                      : 'size-16 rounded-lg p-1 aria-pressed:ring-2 aria-pressed:ring-primary'
                  }
                  aria-label={
                    hidden
                      ? [m.subject_artwork_reveal({}, options), imageName(index)].join(' · ')
                      : gallery
                        ? [
                            restore && m.catalogue_terms_original({}, options),
                            imageName(index),
                            !cover.withheld && cover.credit?.via?.name,
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        : m.facts_selected_value({ number: index + 1 }, options)
                  }
                  aria-pressed={hidden ? undefined : media === cover.media}
                  onClick={() => {
                    if (hidden) return preview.reveal(cover.media);
                    if (media !== cover.media)
                      change({
                        ...(gallery ? draft : patch(draft, clear)),
                        value: { type: 'value', content: cover.media },
                      });
                  }}
                >
                  {hidden ? (
                    <span className="flex aspect-video w-full flex-wrap items-center justify-center gap-1 rounded-lg bg-muted text-xs whitespace-normal">
                      <Eye aria-hidden />
                      {imageName(index)}
                    </span>
                  ) : !shared && cover.withheld ? (
                    <span className="grid aspect-video w-full place-items-center rounded-lg bg-muted">
                      <EyeOff aria-hidden />
                    </span>
                  ) : (
                    <Cover
                      className={gallery ? 'peer data-[state=placeholder]:hidden' : ''}
                      size={gallery ? 'fill' : 'xs'}
                      subject={record}
                      cover={cover}
                      src={coverSrc}
                      ratio={gallery ? '16:9' : '1:1'}
                      suitability={preview.revealed(cover.media) ? 'show' : 'blur'}
                      decorative
                      inline
                    />
                  )}
                  {gallery && (
                    <span className="hidden aspect-video w-full place-items-center rounded-lg bg-muted px-1 text-xs whitespace-normal peer-data-[state=placeholder]:grid">
                      {m.editor_media_image_unavailable({}, options)}
                    </span>
                  )}
                  {restore && !hidden && (
                    <span className="absolute inset-x-1 bottom-1 z-10 rounded-b-lg bg-background/90 px-1 text-xs leading-5 whitespace-normal peer-data-[state=placeholder]:hidden">
                      {m.catalogue_terms_original({}, options)}
                    </span>
                  )}
                </Button>
                {!gallery && <CoverCredit cover={cover} locale={locale} />}
              </div>
            );
          })}
        </div>
      ) : shared ? null : record === undefined ? (
        <p role="status">{m.candidate_loading({}, options)}</p>
      ) : (
        <div role="status">
          {m.editor_media_image_unavailable({}, options)}
          <Button className="ui-control" type="button" variant="ghost" onClick={retry}>
            {m.board_community_retry({}, options)}
          </Button>
        </div>
      )}
      {gallery && choices.some((cover) => !concealed(cover.media) && cover.credit && !cover.withheld) && (
        <NativeDisclosure label={m.subject_sources({}, options)}>
          {choices.map(
            (cover, index) =>
              !concealed(cover.media) && (
                <CoverCredit key={cover.media} cover={cover} locale={locale} label={imageName(index)} full />
              ),
          )}
        </NativeDisclosure>
      )}
      {!gallery && (
        <Choice
          label={title(roleKey)}
          options={{ auto: m.editor_preferences_auto({}, options), ...labels }}
          value={chosen}
          onChange={(next) => change(patch(draft, { [roleKey]: next === 'auto' ? undefined : next }))}
        />
      )}
      {!gallery && description && <p className="text-sm text-muted-foreground">{description}</p>}
      {!gallery && record && selected && (
        <div className="flex min-w-0 flex-wrap items-center gap-5">
          <Cover
            size="md"
            subject={record}
            cover={selected}
            src={coverSrc}
            ratio={ratio}
            crop={{ fit: chosen === 'avatar' || zoom > 100 ? 'cover' : 'contain', position: x + '% ' + y + '%', zoom }}
          />
          <div className="grid min-w-0 flex-1 basis-48 gap-3">
            <Range label={title(xKey)} value={x} change={(v) => change(patch(draft, { [xKey]: String(v) }))} />
            <Range label={title(yKey)} value={y} change={(v) => change(patch(draft, { [yKey]: String(v) }))} />
            <Range
              min={100}
              max={300}
              label={title(zoomKey)}
              value={zoom}
              change={(v) => change(patch(draft, { [zoomKey]: String(v) }))}
            />
            <Button
              type="button"
              variant="outline"
              className="ui-control justify-self-start"
              onClick={() => change(patch(draft, clear))}
            >
              {m.editor_preferences_reset({}, options)}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
