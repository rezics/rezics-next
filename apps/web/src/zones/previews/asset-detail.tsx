import { MediaStage, MediaViewerDialog, type MediaZoom } from '@rezics/ui/media-viewer';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Bookmark, BookmarkCheck, Check, ChevronRight, Image } from 'lucide-react';
import { useRef, useState } from 'react';
import { tools, type Tool } from '../../features/asset-tools/catalogue';
import { ToolSample } from '../../features/asset-tools/workspace';
import { galleryCopy } from '../../features/catalogue/subject-gallery/copy';
import { AssetDetailLayout, AssetExpandHint } from '../../features/pages/asset-detail';
import { m } from '../../paraglide/messages.js';
import { channels, licenses, type AssetWork } from './assets-data';

type Preview = {
  asset: AssetWork;
  locale: string;
  versionHref: (id: string) => string;
  selectedId: string;
  creatorHref: string;
  saved: boolean;
  onSave: () => void;
};

// These samples have an authored local counterpart. A matching format alone is insufficient.
const samples = new Map<string, Tool>([
  ['harbor-lantern', 'model'],
  ['moon-moth', 'image'],
  ['brass-chime', 'audio'],
  ['ember-trail', 'particles'],
]);

function AssetMedia({ asset, locale }: Pick<Preview, 'asset' | 'locale'>) {
  const o = { locale: locale as never };
  const [interactive, setInteractive] = useState(false);
  const zoom = useRef<MediaZoom>(null);
  const cover = useRef<HTMLButtonElement>(null);
  const sample = samples.get(asset.id);
  const tool = sample && tools[sample];
  const labels = { ...galleryCopy(locale), close: m.subject_gallery_close({}, o) };
  const single = { index: 0, count: 1, onSelect: () => {}, labels };
  const art = asset.art;
  return (
    <div data-slot="asset-preview" className="relative grid min-w-0 gap-3">
      {tool && (
        <div
          className={
            interactive
              ? 'flex min-w-0 flex-wrap items-center gap-2'
              : 'absolute start-3 bottom-3 z-10 max-w-[calc(100%-1.5rem)]'
          }
        >
          <Button
            type="button"
            variant={interactive ? 'outline' : 'default'}
            className={
              interactive
                ? 'min-h-11'
                : 'h-auto min-h-11 max-w-full gap-2 border border-white/20 bg-black/75 text-white whitespace-normal shadow-sm backdrop-blur-md hover:bg-black/90'
            }
            onClick={() => setInteractive((active) => !active)}
          >
            {interactive ? (
              <>
                <Image aria-hidden />
                {m.zone_asset_detail_cover({}, o)}
              </>
            ) : (
              <>
                <tool.icon aria-hidden />
                {tool.label({}, o)}
              </>
            )}
          </Button>
          {interactive && <span className="text-sm text-muted-foreground">{m.asset_tool_sample({}, o)}</span>}
        </div>
      )}
      {interactive && sample ? (
        <ToolSample tool={sample} locale={locale} particlePreset={asset.id === 'ember-trail' ? 'lantern' : undefined} />
      ) : (
        <Dialog>
          <DialogTrigger
            ref={cover}
            className="group relative block aspect-video w-full cursor-zoom-in overflow-hidden rounded-xl bg-muted"
            aria-label={m.subject_cover_open({ title: asset.title }, o)}
          >
            <img className="size-full object-cover" src={art} alt={asset.title} fetchPriority="high" />
            <AssetExpandHint />
          </DialogTrigger>
          <MediaViewerDialog {...single} title={asset.title} returnFocus={() => cover.current ?? false}>
            <MediaStage
              {...single}
              media={{ type: 'image', src: art, alt: asset.title }}
              zoom={{
                ref: zoom,
                in: m.asset_media_zoom_in({}, o),
                out: m.asset_media_zoom_out({}, o),
                onChange: () => {},
              }}
            />
          </MediaViewerDialog>
        </Dialog>
      )}
    </div>
  );
}

function byteSize(bytes: number, locale: string) {
  const large = bytes >= 1_000_000;
  const value = bytes / (large ? 1_000_000 : 1000);
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: large ? 'megabyte' : 'kilobyte',
    maximumFractionDigits: 1,
  }).format(value);
}

export function PreviewAssetDetail({ asset, locale, selectedId, versionHref, creatorHref, saved, onSave }: Preview) {
  const o = { locale: locale as never };
  const version = asset.versions.find(({ id }) => id === selectedId);
  const compatible = version?.channels.map((id) => channels.find((option) => option.id === id)?.label).filter(Boolean);
  const licence = licenses.find((option) => option.id === version?.license);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  return (
    <AssetDetailLayout
      label={m.subject_details({}, o)}
      media={<AssetMedia key={asset.id} asset={asset} locale={locale} />}
      identity={
        <div className="grid gap-1">
          <p className="text-sm text-muted-foreground">{asset.category}</p>
          <h1
            id="subject-heading"
            tabIndex={-1}
            className="text-2xl leading-tight font-semibold tracking-tight text-balance"
          >
            {asset.title}
          </h1>
          <div className="min-w-0 text-destination">
            <a className="inline-flex min-h-8 items-center gap-1 text-sm font-medium" href={creatorHref}>
              {asset.creator}
              <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
            </a>
          </div>
        </div>
      }
      inspector={
        <div className="grid min-w-0 gap-3">
          <nav aria-label={m.zone_asset_versions({}, o)} className="min-w-0">
            <h2 className="pb-2 text-sm font-semibold">{m.zone_asset_versions({}, o)}</h2>
            <div className="flex min-w-0 flex-wrap gap-2">
              {asset.versions.map((item) => (
                <a
                  key={item.id}
                  className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-lg border px-3 text-sm font-medium aria-[current]:border-destination aria-[current]:bg-destination/5"
                  href={versionHref(item.id)}
                  aria-current={version === item ? 'page' : undefined}
                >
                  {version === item && <Check aria-hidden className="size-4 text-destination" />}
                  <bdi>{item.format}</bdi>
                  <bdi className="text-muted-foreground">{item.label}</bdi>
                </a>
              ))}
            </div>
          </nav>
          {version && (
            <dl className="grid min-w-0 gap-2 border-y py-3 text-sm">
              {!!compatible?.length && (
                <div className="flex min-w-0 flex-wrap justify-between gap-x-2 gap-y-1">
                  <dt className="text-muted-foreground">{m.zone_asset_detail_compatible({}, o)}</dt>
                  <dd>{compatible.join(' · ')}</dd>
                </div>
              )}
              <div className="flex min-w-0 flex-wrap justify-between gap-x-2 gap-y-1">
                <dt className="text-muted-foreground">{m.zone_asset_detail_size({}, o)}</dt>
                <dd title={version.size.toLocaleString(locale) + ' B'}>{byteSize(version.size, locale)}</dd>
              </div>
              <div className="flex min-w-0 flex-wrap justify-between gap-x-2 gap-y-1">
                <dt className="text-muted-foreground">{m.subject_source_licence({}, o)}</dt>
                <dd>{licence?.label ?? m.asset_licence_missing({}, o)}</dd>
              </div>
            </dl>
          )}
        </div>
      }
      actions={
        version && (
          <>
            <Button
              type="button"
              variant={saved ? 'outline' : 'default'}
              className="h-auto min-h-11 w-full whitespace-normal"
              aria-pressed={saved}
              onClick={onSave}
            >
              {saved ? <BookmarkCheck aria-hidden /> : <Bookmark aria-hidden />}
              {saved ? m.zone_asset_detail_saved({}, o) : m.zone_asset_detail_save({}, o)}
            </Button>
            <p className="text-sm leading-relaxed text-muted-foreground">{m.zone_asset_detail_rights({}, o)}</p>
          </>
        )
      }
    >
      <div className="grid min-w-0 gap-3">
        <p className="max-w-prose text-base leading-relaxed">{asset.summary}</p>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
          <span>
            {m.creator_editions_published({}, o)}{' '}
            <time dateTime={asset.published}>{date.format(new Date(asset.published))}</time>
          </span>
          <span>
            {m.library_updated({}, o)} <time dateTime={asset.updated}>{date.format(new Date(asset.updated))}</time>
          </span>
        </div>
      </div>
    </AssetDetailLayout>
  );
}
