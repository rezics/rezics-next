import { useContext } from 'react';
import { Cover, ImageCreditText } from '@rezics/ui/cover';
import { PostPreviewSource } from '../document-image-credit';
import type { PreviewStyle } from '@rezics/document';
import { subjectHref } from '../../subject/subject-href';
import type { SubjectPreviewRecord } from '../../subject/preview-lookup';
import { coverSrc } from '../../media/cover-src';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { useRetainedImage } from './preview-scope';
import { PreviewImages } from '../../editor/preview-images';
import { attachmentCover, previewAppearance, type Entry, type Placement } from './preview-model';

export function Preview({
  entry,
  placement,
  record,
  defaults,
  linked,
  localImage: pending,
}: {
  entry: Entry;
  placement: Placement;
  record?: SubjectPreviewRecord | null | undefined;
  defaults?: PreviewStyle;
  linked?: boolean;
  localImage?: string | undefined;
}) {
  const lookup = useContext(PreviewImages);
  const style = { ...defaults, ...entry.style };
  const { mode, ratio, width, crop, cover: art } = previewAppearance(placement, style, record ?? undefined);
  const retained = useRetainedImage(style.upload);
  const localImage = pending ?? retained;
  const attachment = style.upload ? lookup(style.upload) : null;
  const cover = attachment ? attachmentCover(attachment) : style.upload || art?.withheld ? null : art;
  const title =
    record?.title ||
    (entry.subjectId ? (record === undefined ? m.candidate_loading() : m.footprint_unknown_subject()) : '');
  const label = entry.label?.trim() || title;
  const heading = title && title !== label ? `${label} · ${title}` : label;
  const canLink = linked && record;
  const text = mode === 'text';
  const line = mode === 'inline' || mode === 'row' || mode === 'card';
  const image = !text && (entry.subjectId || cover || localImage);
  const caption = mode !== 'image' || !image || (!cover && !localImage);
  const credit = !text && (!localImage || attachment) ? cover?.credit : null;
  const creditLabel = credit
    ? [credit.rightsHolder, credit.via?.name, credit.license].filter(Boolean).join(' · ')
    : undefined;
  const inlineCredit = !linked && credit?.obligations?.length ? creditLabel : undefined;
  const content = (
    <span
      data-slot="subject-preview"
      aria-busy={Boolean(entry.subjectId && record === undefined) || undefined}
      data-mode={mode}
      data-preview-credit={linked ? creditLabel : undefined}
      title={heading}
      className={
        text
          ? 'wrap-anywhere'
          : `inline-flex min-w-0 max-w-full align-middle leading-snug wrap-anywhere ${line ? 'items-center gap-2 text-start' : 'flex-col items-center gap-1 text-center'} ${mode === 'card' ? 'my-1 w-full bg-muted/40 p-2 rounded-lg' : ''}`
      }
      style={!line && !text && image ? { width } : undefined}
    >
      {image ? (
        <span className="inline-block max-w-full shrink-0 align-middle" style={{ width }}>
          {localImage && !attachment ? (
            <span
              className="block overflow-hidden rounded-lg bg-muted"
              style={{ aspectRatio: ratio.replace(':', '/') }}
            >
              <img
                src={localImage}
                alt={label}
                draggable={false}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: crop.fit,
                  objectPosition: crop.position,
                  transformOrigin: crop.position,
                  transform: `scale(${crop.zoom / 100})`,
                }}
              />
            </span>
          ) : (
            <Cover
              inline
              size="fill"
              subject={{ id: entry.subjectId ?? label, title: label, types: record?.types ?? [] }}
              cover={cover}
              src={coverSrc}
              ratio={ratio}
              crop={{ ...crop, width }}
              decorative={caption}
              loadedCredit={
                linked && credit ? (
                  <PostPreviewSource description={heading}>
                    <ImageCreditText credit={credit} via={m.document_image_via()} ugc={!!attachment} />
                  </PostPreviewSource>
                ) : null
              }
            />
          )}
        </span>
      ) : null}
      {caption || entry.note || inlineCredit ? (
        <span data-preview-details="" className={text ? '' : 'min-w-0 max-w-full'}>
          {caption ? <span className={text ? '' : 'block font-medium'}>{label}</span> : null}
          {mode === 'card' && record ? (
            <>
              {title !== label ? <span className="block text-sm">{title}</span> : null}
              {record.typeLabel ? (
                <span className="block text-xs text-muted-foreground">{record.typeLabel}</span>
              ) : null}
              {record.description ? <span className="line-clamp-3 text-sm">{record.description}</span> : null}
            </>
          ) : null}
          {entry.note ? <span className="block whitespace-pre-wrap text-sm font-normal">{entry.note}</span> : null}
          {inlineCredit ? (
            <small className="block text-xs font-normal text-muted-foreground">{inlineCredit}</small>
          ) : null}
        </span>
      ) : null}
    </span>
  );
  return canLink ? (
    <a
      className="max-w-full rounded-sm underline-offset-4 hover:underline"
      title={heading}
      href={subjectHref({ id: record.id, label: record.title }, getLocale()).href}
      aria-label={caption ? undefined : [heading, entry.note].filter(Boolean).join(' ')}
    >
      {content}
    </a>
  ) : (
    content
  );
}
