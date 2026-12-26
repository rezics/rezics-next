import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Eye } from 'lucide-react';
import { pickText } from '@rezics/composition';
import { Cover, parseCoverRatio, useIncarnationState, type CoverSummary } from '@rezics/ui/cover';
import { Input } from '@rezics/ui/shadcn/input';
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
const ratioKey = 'rezics:imageAspectRatio';
const xKey = 'rezics:imageFocusX';
const yKey = 'rezics:imageFocusY';
const zoomKey = 'rezics:imageZoom';
export const artworkQualifiers = [roleKey, ratioKey, xKey, yKey, zoomKey];
type Role = SubjectPreviewRecord['artwork'][number]['role'];

type ImagePart = { property: { id: string }; value: { type: string; content?: unknown } };
type ImageStatement = ImagePart & { qualifiers?: readonly ImagePart[]; id?: string };

function content(draft: ImageStatement, key: string) {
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

function useArtwork(
  subject: string | undefined,
  locale: string,
  statement?: string,
  suitability?: 'blur' | 'show',
  selection?: string,
) {
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const [retry, setRetry] = useState(0);
  const [read, setRead] = useState<{ key: string; record: SubjectPreviewRecord | null }>();
  const scope = JSON.stringify([subject, locale, statement, suitability, owner.revision, selection]);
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
    subject,
    record,
    key,
    waiting,
    concealed: (media: string) =>
      (suitability === 'blur' || record?.artwork.some(({ cover }) => cover.media === media && !!cover.withheld)) &&
      !revealed.value.includes(media),
    revealed: (media: string) => revealed.value.includes(media),
    reveal: (media: string) => revealed.setValue([...revealed.value, media]),
    retry: () => setRetry((n) => n + 1),
  };
}

const Artwork = createContext<ReturnType<typeof useArtwork> | null>(null);

/** Keep the current selection, picker and confirmation on the same reader-scoped preview. */
export function ArtworkProposal({
  subject,
  locale,
  children,
  statement,
  suitability,
  selection,
}: {
  statement?: string;
  suitability?: 'blur' | 'show';
  selection?: string;
  subject: string | undefined;
  locale: string;
  children: ReactNode;
}) {
  const parent = useContext(Artwork);
  const reuse = !!subject && parent?.subject === subject && !statement;
  const value = useArtwork(reuse ? undefined : subject, locale, statement, suitability, selection);
  return <Artwork value={subject && !reuse ? value : parent}>{children}</Artwork>;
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

/** The file picker compares originals. The proposal supplies its own crop. */
function originalImage({ aspectRatio: _ratio, zoom: _zoom, ...file }: CoverSummary) {
  return file;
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
        cover={originalImage(cover)}
        suitability={artwork.revealed(media) ? 'show' : 'blur'}
        src={coverSrc}
        ratio="16:9"
        crop={{ fit: 'contain', position: '50% 50%', zoom: 100 }}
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
  const chosen = imageRole(draft);
  const artwork = record?.artwork ?? [];
  const images = new Map<string, (typeof artwork)[number]['cover']>();
  for (const { cover } of artwork) if (!images.has(cover.media)) images.set(cover.media, cover);
  const choices = [...images.values()];
  const original = gallery && current.source?.value.type === 'value' ? current.source.value.content : undefined;
  const imageName = (index: number) =>
    m.subject_gallery_entry({ kind: m.subject_gallery_image({}, options), index: index + 1 }, options);
  const selected =
    artwork.find(({ cover }) => cover.statement === current.source?.id && cover.media === media)?.cover ??
    (typeof media === 'string' ? images.get(media) : undefined);
  const title = (id: string) => pickText(current.release.properties[id]?.labels ?? {}, locale).text;
  const frame = content(draft, ratioKey);
  const { x, y, zoom, ratio } = imageFrame(draft, selected);
  const clear = { [xKey]: undefined, [yKey]: undefined, [zoomKey]: undefined };
  const description = pickText(current.release.properties[roleKey]?.descriptions ?? {}, locale).text;
  return (
    <div className="grid min-w-0 gap-4">
      {gallery && typeof media === 'string' && media && (shared || !!images.size) && (
        <ArtworkImage media={media} artwork={preview} locale={locale} />
      )}
      {record && images.size ? (
        <div
          className={
            gallery
              ? 'grid grid-cols-3 items-start gap-2'
              : 'grid max-h-64 grid-cols-3 items-start gap-2 overflow-y-auto p-1 sm:grid-cols-4'
          }
          role="group"
          aria-label={m.realm_appearance_choose({}, options)}
        >
          {choices.map((cover, index) => {
            const hidden = concealed(cover.media);
            const restore = original === cover.media && media !== original;
            return (
              <div key={cover.media} className="grid min-w-0 gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  className="relative h-auto w-full rounded-lg p-1 aria-pressed:ring-2 aria-pressed:ring-primary"
                  aria-label={
                    hidden
                      ? [m.subject_artwork_reveal({}, options), imageName(index)].join(' · ')
                      : [
                          restore && m.catalogue_terms_original({}, options),
                          imageName(index),
                          !cover.withheld && cover.credit?.via?.name,
                        ]
                          .filter(Boolean)
                          .join(' · ')
                  }
                  aria-pressed={hidden ? undefined : media === cover.media}
                  onClick={() => {
                    if (hidden) return preview.reveal(cover.media);
                    if (media !== cover.media)
                      change({
                        ...(gallery
                          ? draft
                          : patch(draft, { ...clear, [xKey]: '50', [yKey]: chosen === 'avatar' ? '0' : '50' })),
                        value: { type: 'value', content: cover.media },
                      });
                  }}
                >
                  {hidden ? (
                    <span className="flex aspect-video w-full flex-wrap items-center justify-center gap-1 rounded-lg bg-muted text-xs whitespace-normal">
                      <Eye aria-hidden />
                      {imageName(index)}
                    </span>
                  ) : (
                    <Cover
                      className="peer data-[state=placeholder]:hidden"
                      size="fill"
                      subject={record}
                      cover={originalImage(cover)}
                      src={coverSrc}
                      ratio="16:9"
                      crop={{ fit: 'contain', position: '50% 50%', zoom: 100 }}
                      suitability={preview.revealed(cover.media) ? 'show' : 'blur'}
                      decorative
                      inline
                    />
                  )}
                  <span className="hidden aspect-video w-full place-items-center rounded-lg bg-muted px-1 text-xs whitespace-normal peer-data-[state=placeholder]:grid">
                    {m.editor_media_image_unavailable({}, options)}
                  </span>
                  {restore && !hidden && (
                    <span className="absolute inset-x-1 bottom-1 z-10 rounded-b-lg bg-background/90 px-1 text-xs leading-5 whitespace-normal peer-data-[state=placeholder]:hidden">
                      {m.catalogue_terms_original({}, options)}
                    </span>
                  )}
                </Button>
              </div>
            );
          })}
        </div>
      ) : shared && gallery ? null : record === undefined ? (
        <p role="status">{m.candidate_loading({}, options)}</p>
      ) : (
        <div role="status">
          {m.editor_media_image_unavailable({}, options)}
          <Button className="ui-control" type="button" variant="ghost" onClick={retry}>
            {m.board_community_retry({}, options)}
          </Button>
        </div>
      )}
      {choices.some((cover) => !concealed(cover.media) && cover.credit && !cover.withheld) && (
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
          options={labels}
          value={chosen}
          onChange={(next) => change(patch(draft, { [roleKey]: next }))}
        />
      )}
      {!gallery && description && <p className="text-sm text-muted-foreground">{description}</p>}
      {!gallery && (
        <FrameChoice
          label={title(ratioKey)}
          locale={locale}
          value={frame}
          change={(value) => change(patch(draft, { [ratioKey]: value }))}
        />
      )}
      {!gallery && record && selected && !concealed(selected.media) && (
        <div className="flex min-w-0 flex-wrap items-center gap-5">
          <div className="flex min-w-0 flex-1 basis-60 justify-center">
            <Cover
              size="fill"
              maxBlockSize={224}
              subject={record}
              cover={selected}
              suitability={preview.revealed(selected.media) ? 'show' : 'blur'}
              src={coverSrc}
              ratio={ratio}
              crop={{ fit: 'cover', position: x + '% ' + y + '%', zoom }}
            />
          </div>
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
              onClick={() => change(patch(draft, { ...clear, [xKey]: '50', [yKey]: chosen === 'avatar' ? '0' : '50' }))}
            >
              {m.editor_preferences_reset({}, options)}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function imageRole(statement: ImageStatement): Role {
  const role = content(statement, roleKey);
  return role && Object.hasOwn(artworkRoleLabels(), role) ? (role as Role) : 'cover';
}

function imageFrame(statement: ImageStatement, image?: CoverSummary) {
  return {
    ratio: parseCoverRatio(content(statement, ratioKey) ?? '') ?? ('original' as const),
    x: Number(content(statement, xKey) ?? Math.round((image?.focalPoint?.x ?? 0.5) * 100)),
    y: Number(
      content(statement, yKey) ??
        Math.round((image?.focalPoint?.y ?? (imageRole(statement) === 'avatar' ? 0 : 0.5)) * 100),
    ),
    zoom: Number(content(statement, zoomKey) ?? 100),
  };
}

const frames = ['5:7', '2:3', '1:1', '4:3', '16:9', '3:1'];

function FrameChoice({
  label,
  locale,
  value,
  change,
}: {
  label: string;
  locale: string;
  value: string | undefined;
  change: (value: string | undefined) => void;
}) {
  const o = { locale: locale as never };
  const [custom, setCustom] = useState(value !== undefined && !frames.includes(value));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Choice
        label={label}
        options={{
          original: m.catalogue_terms_original({}, o),
          ...Object.fromEntries(frames.map((ratio) => [ratio, ratio])),
          custom: m.editor_preferences_custom({}, o),
        }}
        value={custom ? 'custom' : (value ?? 'original')}
        onChange={(next) => {
          setCustom(next === 'custom');
          change(next === 'custom' ? (value ?? '3:2') : next === 'original' ? undefined : next);
        }}
      />
      {custom && (
        <Input
          className="w-24 tabular-nums"
          aria-label={label}
          placeholder="3:2"
          title="1–64 : 1–64"
          required
          pattern="([1-9]|[1-5][0-9]|6[0-4]):([1-9]|[1-5][0-9]|6[0-4])"
          maxLength={5}
          value={value ?? ''}
          aria-invalid={!parseCoverRatio(value ?? '')}
          onChange={(event) => change(event.target.value)}
        />
      )}
    </div>
  );
}

/** Render an admitted crop by statement identity. Only an unsaved draft can borrow an admitted file. */
export function ArtworkStatementPreview({
  statement,
  locale,
  compact,
  candidate,
}: {
  statement: ImageStatement;
  locale: string;
  compact?: boolean;
  candidate?: boolean;
}) {
  const preview = useContext(Artwork);
  const o = { locale: locale as never };
  const record = preview?.record;
  const media = statement.value.type === 'value' ? statement.value.content : undefined;
  const image =
    record?.artwork.find(({ cover }) => cover.media === media && statement.id === cover.statement)?.cover ??
    (candidate || !statement.id ? record?.artwork.find(({ cover }) => cover.media === media)?.cover : undefined);
  if (preview && record === undefined) return <span role="status">{m.candidate_loading({}, o)}</span>;
  if (!record || !image || !preview)
    return (
      <div className="space-y-1 text-sm">
        <span>{m.editor_media_image_unavailable({}, o)}</span>
        {preview && !record && (
          <Button className="ui-control" type="button" variant="outline" onClick={preview.retry}>
            {m.subject_view_retry({}, o)}
          </Button>
        )}
      </div>
    );
  const { ratio, x, y, zoom } = imageFrame(statement, image);
  const label = artworkRoleLabels()[imageRole(statement)];
  return (
    <div className="grid min-w-0 justify-items-center gap-2">
      <div className="flex h-32 w-full items-center justify-center">
        {preview.concealed(image.media) ? (
          <Button className="ui-control" type="button" variant="outline" onClick={() => preview.reveal(image.media)}>
            {m.subject_artwork_reveal({}, o)}
          </Button>
        ) : (
          <Cover
            size="fill"
            maxBlockSize={128}
            subject={record}
            cover={image}
            src={coverSrc}
            ratio={ratio}
            suitability={preview.revealed(image.media) ? 'show' : 'blur'}
            crop={{ fit: 'cover', position: x + '% ' + y + '%', zoom }}
          />
        )}
      </div>
      <span className="text-center text-sm font-medium tabular-nums">
        {label}
        {compact ? <br /> : ' · '}
        {ratio === 'original' ? image.width + ' × ' + image.height : ratio}
      </span>
      {!compact && !preview.concealed(image.media) && image.credit && (
        <NativeDisclosure label={m.subject_sources({}, o)}>
          <CoverCredit cover={image} locale={locale} full />
        </NativeDisclosure>
      )}
    </div>
  );
}

export function ArtworkCredit({ statement, locale }: { statement: string; locale: string }) {
  const preview = useContext(Artwork);
  const cover = preview?.record?.artwork.find((item) => item.cover.statement === statement)?.cover;
  return cover && !preview?.concealed(cover.media) ? <CoverCredit cover={cover} locale={locale} full /> : null;
}

export function artworkStatementLabel(statement: ImageStatement, locale: string) {
  const { ratio, zoom, x, y } = imageFrame(statement);
  return [
    artworkRoleLabels()[imageRole(statement)],
    ratio === 'original' ? m.catalogue_terms_original({}, { locale: locale as never }) : ratio,
    'X ' + x + '%',
    'Y ' + y + '%',
    zoom + '%',
  ].join(' · ');
}
