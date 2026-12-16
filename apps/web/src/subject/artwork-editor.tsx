import { pickText } from '@rezics/composition';
import { Cover, type CoverRatio } from '@rezics/ui/cover';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useState, useSyncExternalStore } from 'react';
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
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const [retry, setRetry] = useState(0);
  const [read, setRead] = useState<{ key: string; record: SubjectPreviewRecord | null }>();
  const key = JSON.stringify([subject, locale, owner.revision, retry]);
  useEffect(() => {
    const controller = new AbortController();
    void lookupSubjectPreviews([subject], controller.signal)
      .then((records) => {
        if (!controller.signal.aborted) setRead({ key, record: records.get(subject) ?? null });
      })
      .catch(() => {
        if (!controller.signal.aborted) setRead({ key, record: null });
      });
    return () => controller.abort();
  }, [subject, key]);
  const record = read?.key === key ? read.record : undefined;
  const labels = artworkRoleLabels();
  const options = { locale: locale as never };
  const gallery = draft.property.id === 'rezics:galleryImage';
  const media = draft.value.type === 'value' ? draft.value.content : undefined;
  const role = content(draft, roleKey);
  const chosen: Role | 'auto' = role && Object.hasOwn(labels, role) ? (role as Role) : 'auto';
  const artwork = record?.artwork ?? [];
  const images = new Map(artwork.map(({ cover }) => [cover.media, cover]));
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
      {record && images.size ? (
        <div
          className="flex flex-wrap items-start gap-3"
          role="group"
          aria-label={m.realm_appearance_choose({}, options)}
        >
          {[...images.values()].map((cover, index) => (
            <div key={cover.media} className="grid max-w-28 gap-1">
              <Button
                type="button"
                variant="ghost"
                className="size-16 rounded-lg p-1 aria-pressed:ring-2 aria-pressed:ring-primary"
                aria-label={m.facts_selected_value({ number: index + 1 }, options)}
                aria-pressed={media === cover.media}
                onClick={() => {
                  if (media !== cover.media)
                    change({
                      ...(gallery ? draft : patch(draft, clear)),
                      value: { type: 'value', content: cover.media },
                    });
                }}
              >
                <Cover size="xs" subject={record} cover={cover} src={coverSrc} ratio="1:1" decorative />
              </Button>
              <CoverCredit cover={cover} locale={locale} />
            </div>
          ))}
        </div>
      ) : record === undefined ? (
        <p role="status">{m.candidate_loading({}, options)}</p>
      ) : (
        <div role="status">
          {m.editor_media_image_unavailable({}, options)}
          <Button className="ui-control" type="button" variant="ghost" onClick={() => setRetry((n) => n + 1)}>
            {m.board_community_retry({}, options)}
          </Button>
        </div>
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
