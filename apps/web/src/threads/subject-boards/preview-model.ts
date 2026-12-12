import type { BoardItem, BoardLayoutKind, PreviewStyle, SubjectPreview } from '@rezics/document';
import { previewArtworkDefaults, type CoverSummary } from '@rezics/ui/cover';
import type { SubjectPreviewRecord } from '../../subject/preview-lookup';
import type { DocumentImagePresentation } from '../document-media';

export type Placement = 'text' | 'standalone' | 'table' | BoardLayoutKind;
export type Entry = SubjectPreview | BoardItem;

const modes = {
  text: 'text',
  standalone: 'card',
  table: 'inline',
  tier: 'image',
  ranking: 'row',
  matrix: 'image',
  grid: 'tile',
} as const;
const sizes = { text: 24, inline: 28, image: 72, tile: 96, row: 64, card: 108 };

export function previewAppearance(position: Placement, style: PreviewStyle, record?: SubjectPreviewRecord) {
  const mode = style.mode ?? modes[position];
  const preset = previewArtworkDefaults(record?.types ?? [], style.ratio === '1:1');
  const role = style.role ?? preset.role;
  const square = ['avatar', 'icon', 'logo'].includes(role);
  const ratio =
    style.ratio ??
    (square
      ? '1:1'
      : role === 'banner' || role === 'background'
        ? '16:9'
        : style.role && preset.role !== role
          ? '5:7'
          : preset.ratio);
  const gallery = record?.artwork ?? [];
  const pinned = style.artwork
    ? gallery.find((a) => a.cover.media === style.artwork && (!style.role || a.role === style.role))
    : undefined;
  const preferred = gallery.find((a) => a.role === role);
  const chosen = pinned ?? preferred ?? (record?.cover ? undefined : gallery[0]);
  const cover = chosen?.cover ?? record?.cover ?? null;
  const focus = style.upload ? null : cover?.focalPoint;
  const x = style.x ?? Math.round((focus?.x ?? 0.5) * 100);
  const y = style.y ?? Math.round((focus?.y ?? (role === 'avatar' ? 0 : 0.5)) * 100);
  const fit = style.fit ?? (role === 'avatar' || (!style.upload && (chosen?.zoom ?? 100) > 100) ? 'cover' : 'contain');
  return {
    mode,
    role,
    ratio,
    cover,
    width: style.size ?? sizes[mode],
    crop: { fit, position: `${x}% ${y}%`, zoom: style.zoom ?? (style.upload ? 100 : (chosen?.zoom ?? 100)) },
    x,
    y,
  };
}

/** A caller may only pass a presentation bound to its exact post or editing visit. */
export function attachmentCover(image: DocumentImagePresentation): CoverSummary {
  return {
    media: image.id,
    width: image.width,
    height: image.height,
    focalPoint: image.focalPoint,
    variants: [...image.variants],
    placeholder: image.placeholder ?? { color: '#42434a', thumbhash: '' },
    credit: image.credit,
  };
}

export type StylePatch = { [K in keyof PreviewStyle]?: PreviewStyle[K] | undefined };
export function styleChange(style: PreviewStyle, change: StylePatch) {
  const next = { ...style };
  for (const [key, value] of Object.entries(change)) {
    if (value === undefined) delete next[key as keyof PreviewStyle];
    else Object.assign(next, { [key]: value });
  }
  return next;
}
