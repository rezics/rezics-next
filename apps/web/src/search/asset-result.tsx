import type { FilterRange } from '@rezics/filter';
import { Button } from '@rezics/ui/shadcn/button';
import { Box, ChevronDown, Grid2X2, Shapes } from 'lucide-react';
import { type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react';
import { assetFormatName } from '../features/catalogue/asset-codes';
import { dividedSheet } from '../features/catalogue/divided-sheet';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { locales, type Locale } from '../paraglide/runtime.js';
import type { AssetInspection, AssetInspectionAddress } from './asset-result-inspection';
import { ModelTriangles, type ModelReading } from './asset-triangles';
import type { ResultHit } from './results';

export function assetIdentity(hit: ResultHit) {
  if (hit.type !== 'rezics:CreativeAsset' && hit.type !== 'rezics:AssetVersion') return;
  if (hit.summary && (hit.summary.id !== hit.id || hit.summary.type !== hit.type)) return;
  const single = (property: string) => {
    const values = hit.facts?.[property];
    const value = values?.length === 1 ? values[0] : undefined;
    return value?.kind === 'code' && value.value.trim() ? value.value : null;
  };
  return {
    id: hit.id,
    type: hit.type,
    kind: single('rezics:assetKind'),
    version: hit.type === 'rezics:AssetVersion' ? single('rezics:versionLabel') : null,
    format: single('schema:encodingFormat'),
  } as const;
}
export type AssetIdentity = NonNullable<ReturnType<typeof assetIdentity>>;

export function AssetVisual({ kind, children }: { kind: AssetIdentity['kind']; children: ReactNode }) {
  const Icon = kind === 'model' ? Box : kind === 'sprite' ? Grid2X2 : Shapes;
  const symbol = (
    <div aria-hidden className="grid size-8 place-items-center rounded-sm bg-muted text-muted-foreground">
      <Icon className="size-4" strokeWidth={1.5} />
    </div>
  );
  if (!children) return symbol;
  // Cover owns loading and disclosure. Only replace its missing or failed image placeholder.
  return (
    <>
      <div className="peer has-[[data-slot=cover][data-state=placeholder]]:hidden">{children}</div>
      <div className="hidden peer-has-[[data-slot=cover][data-state=placeholder]]:block">{symbol}</div>
    </>
  );
}

type Sheet = Extract<AssetInspection, { status: 'sprite' }>;
function SheetSpecifications({ result, locale }: { result: Sheet; locale: Locale }) {
  const options = { locale };
  const missing = <p>{m.asset_inspect_missing({}, options)}</p>;
  const { width, height, columns, rows } = result;
  if (!width && !height && !columns && !rows) return missing;
  const cells = dividedSheet(
    (key) =>
      ({
        'rezics:pixelWidth': width?.exact,
        'rezics:pixelHeight': height?.exact,
        'rezics:spriteColumns': columns?.exact,
        'rezics:spriteRows': rows?.exact,
      })[key],
  );
  const count = Number(columns?.exact) * Number(rows?.exact);
  return (
    <>
      {(width || height) && (
        <p>{m.asset_search_sheet({ width: width?.text ?? '—', height: height?.text ?? '—' }, options)}</p>
      )}
      {(columns || rows) && (
        <p>
          {columns && rows && Number.isSafeInteger(count)
            ? m.asset_inspect_cells(
                { columns: columns.text, rows: rows.text, count: new Intl.NumberFormat(locale).format(count) },
                options,
              )
            : [
                columns && m.asset_media_cols({}, options) + ' · ' + columns.text,
                rows && m.asset_media_rows({}, options) + ' · ' + rows.text,
              ]
                .filter(Boolean)
                .join(' · ')}
        </p>
      )}
      {cells && Number.isSafeInteger(count) && (
        <p className="font-medium text-foreground">
          {m.asset_search_cell({ width: cells.cellWidth, height: cells.cellHeight }, options)}
        </p>
      )}
    </>
  );
}

type ModelPin = {
  address: AssetInspectionAddress;
  title: string;
  href: string;
  revision: number;
};
type Selection = {
  key: string;
  result?: AssetInspection;
  previous?: ModelReading | undefined;
};

/** One public comparison belongs to the search and reader, independently of visible page boundaries. */
export function useAssetInspection(
  release: string | undefined,
  owner: string | undefined,
  cursor: string | undefined,
  language: string,
  range: FilterRange | undefined,
) {
  const locale = locales.find((value) => value === language) ?? 'en';
  const panel = useId();
  const rangeKey = JSON.stringify(range);
  const [selected, select] = useState<Selection>();
  const [kept, keep] = useState<ModelPin>();
  const pending = useRef<AbortController | null>(null);
  const disclosure = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = disclosure.current;
    if (selected?.result !== undefined && box?.contains(box.ownerDocument.activeElement))
      box.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [selected]);
  useLayoutEffect(() => {
    keep(undefined);
  }, [release, owner, locale, rangeKey]);
  useLayoutEffect(() => {
    select(undefined);
    return () => pending.current?.abort();
  }, [release, owner, locale, rangeKey, cursor]);

  function close() {
    pending.current?.abort();
    select(undefined);
    keep(undefined);
  }

  async function open(key: string, data: AssetInspectionAddress) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const pin = data.kind === 'model' && kept?.address.id !== data.id ? kept : undefined;
    if (data.kind !== 'model') keep(undefined);
    select({ key });
    const pair = await readWithin(
      async (signal) => {
        const { inspectAssetResult } = await import('./asset-result-inspection');
        signal.throwIfAborted();
        return Promise.all([
          inspectAssetResult({ data, signal }),
          pin ? inspectAssetResult({ data: pin.address, signal }) : undefined,
        ]);
      },
      controller.signal,
      8000,
    ).catch(() => null);
    if (controller.signal.aborted) return;
    const [result, other] = pair ?? [null, null];
    if (!result || (pin && !other)) return select({ key, result: null });
    if (pin && (other?.status !== 'model' || !other.triangles)) return select({ key, result: { status: 'changed' } });
    const previous =
      pin && other?.status === 'model' && other.triangles
        ? {
            id: pin.address.id,
            title: pin.title,
            href: pin.href,
            format: pin.address.format,
            version: pin.address.version,
            revision: other.revision,
            triangles: other.triangles,
          }
        : undefined;
    select({ key, result, previous });
  }

  if (!release || !owner) return;
  const inspect = (row: string, asset: AssetIdentity, title: string, href: string) => {
    const { kind } = asset;
    if (kind !== 'model' && kind !== 'sprite') return null;
    const key = JSON.stringify([row, asset, release, locale, rangeKey]);
    const active = selected?.key === key;
    const result = active ? selected?.result : undefined;
    const current =
      result?.status === 'model' && result.triangles
        ? {
            id: asset.id,
            title,
            href,
            format: asset.format,
            version: asset.version,
            revision: result.revision,
            triangles: result.triangles,
          }
        : undefined;
    const previous = current && active ? selected?.previous : undefined;
    const address = { ...asset, kind, release, locale } satisfies AssetInspectionAddress;
    const options = { locale };
    const label = m.asset_inspect_action({}, options);
    const load = () => {
      if (active) disclosure.current?.querySelector('button')?.focus({ preventScroll: true });
      void open(key, address);
    };
    return (
      <div
        ref={active ? disclosure : undefined}
        className="scroll-mt-[calc(var(--shell-header-height,0px)+1rem)] scroll-mb-[calc(var(--bottom-nav-height,0px)+1rem)]"
      >
        <Button
          type="button"
          variant="link"
          size="sm"
          aria-expanded={active}
          aria-controls={active ? panel : undefined}
          className="ui-touch-target h-auto max-w-full justify-start px-0 text-start whitespace-normal"
          onClick={active ? close : load}
        >
          {label}
          <span className="sr-only"> · {title}</span>
          <ChevronDown className={active ? 'rotate-180' : undefined} aria-hidden />
        </Button>
        {active && (
          <div id={panel} className="mt-1 space-y-1 border-s-2 ps-3 text-sm wrap-anywhere text-muted-foreground">
            <div role="status" className="space-y-1">
              {result === undefined ? (
                m.candidate_loading({}, options)
              ) : !result ? (
                m.asset_inspect_unavailable({}, options)
              ) : result.status === 'changed' ? (
                m.asset_inspect_changed({}, options)
              ) : current ? (
                <ModelTriangles current={current} previous={previous} range={range} locale={locale} />
              ) : result.status === 'sprite' ? (
                <SheetSpecifications result={result} locale={locale} />
              ) : (
                m.asset_inspect_missing({}, options)
              )}
              {previous && previous.revision !== kept?.revision && <p>{m.asset_inspect_changed({}, options)}</p>}
            </div>
            {result &&
              result.status !== 'changed' &&
              asset.format &&
              (!previous || previous.format === asset.format) &&
              assetFormatName(asset.format) && (
                <p>
                  {m.asset_search_format({}, options)} · <bdi>{asset.format}</bdi>
                </p>
              )}
            <div className="flex flex-wrap items-center gap-x-3">
              {!previous && result && result.status !== 'changed' && (
                <span>{m.asset_inspect_revision({ revision: result.revision }, options)}</span>
              )}
              {result === null && (
                <Button type="button" variant="link" className="ui-touch-target px-0" onClick={load}>
                  {m.search_facet_retry({}, options)}
                </Button>
              )}
              {!previous && (
                <a
                  data-result-subject={asset.id}
                  href={href}
                  className="ui-touch-target inline-flex items-center font-medium text-destination underline underline-offset-4"
                >
                  {m.asset_inspect_open({}, options)}
                  <span className="sr-only"> · {title}</span>
                </a>
              )}
              {current && !kept && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="ui-touch-target h-auto max-w-full px-0 whitespace-normal"
                  onClick={() => {
                    keep({ address, title, href, revision: current.revision });
                    disclosure.current?.querySelector('button')?.focus({ preventScroll: true });
                    select(undefined);
                  }}
                >
                  {m.asset_inspect_keep({}, options)}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };
  return {
    inspect,
    notice: kept && (
      <div className="flex flex-wrap items-baseline gap-x-3 border-b py-2 text-sm wrap-anywhere">
        <span role="status">
          <bdi className="font-medium">{kept.title}</bdi> · {m.asset_inspect_choose({}, { locale })}
        </span>
        <Button type="button" variant="link" className="ui-touch-target px-0" onClick={close}>
          {m.asset_inspect_end({}, { locale })}
        </Button>
      </div>
    ),
  };
}
