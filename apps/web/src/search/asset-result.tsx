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
import type { DiscoveryPage } from './discovery';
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
    <div aria-hidden className="grid size-10 place-items-center rounded-lg bg-muted text-muted-foreground sm:size-14">
      <Icon className="size-5 sm:size-7" strokeWidth={1.5} />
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

type Selection = { key: string; result?: AssetInspection; kept?: ModelReading | undefined };
export function useAssetInspection(
  release: string | undefined,
  page: DiscoveryPage | undefined,
  language: string,
  range: FilterRange | undefined,
) {
  const locale = locales.find((value) => value === language) ?? 'en';
  const panel = useId();
  const rangeKey = JSON.stringify(range);
  const [selected, select] = useState<Selection>();
  const pending = useRef<AbortController | null>(null);
  const disclosure = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = disclosure.current;
    if (selected?.result !== undefined && box?.contains(box.ownerDocument.activeElement))
      box.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [selected]);
  useLayoutEffect(() => {
    select(undefined);
    return () => pending.current?.abort();
  }, [release, page, locale, rangeKey]);

  async function open(key: string, data: AssetInspectionAddress, kept?: ModelReading) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    select({ key, kept });
    const result = await readWithin(
      async (signal) => {
        const { inspectAssetResult } = await import('./asset-result-inspection');
        signal.throwIfAborted();
        return inspectAssetResult({ data, signal });
      },
      controller.signal,
      8000,
    ).catch(() => null);
    if (controller.signal.aborted) return;
    // A failed request can be retried explicitly. A changed or missing measurement ends the comparison.
    select({
      key,
      result,
      kept: result === null || (result.status === 'model' && result.triangles) ? kept : undefined,
    });
  }

  if (!release || !page) return;
  return (row: string, asset: AssetIdentity, title: string, href: string, subjects: readonly ResultHit[]) => {
    const { kind } = asset;
    if (kind !== 'model' && kind !== 'sprite') return null;
    const key = JSON.stringify([row, asset, release, page.as_of, locale, rangeKey]);
    const active = selected?.key === key;
    const result = active ? selected?.result : undefined;
    const current =
      result?.status === 'model' && result.triangles
        ? {
            key,
            id: asset.id,
            title,
            href,
            format: asset.format,
            revision: result.revision,
            triangles: result.triangles,
          }
        : undefined;
    const kept = selected?.kept;
    const previous = current && kept && kept.id !== asset.id ? kept : undefined;
    const compare = current && subjects.some((hit) => hit.id !== asset.id && assetIdentity(hit)?.kind === 'model');
    const options = { locale };
    const label = m.asset_inspect_action({}, options);
    const load = () => {
      if (active) disclosure.current?.querySelector('button')?.focus({ preventScroll: true });
      // Carry the chosen model to one other row, or through a retry of that row.
      const carry = kept && kind === 'model' && kept.id !== asset.id && (active || kept.key === selected?.key);
      void open(key, { ...asset, kind, release, locale }, carry ? kept : undefined);
    };
    const close = () => {
      pending.current?.abort();
      select(undefined);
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
              {current && kept && !previous && <p>{m.asset_inspect_choose({}, options)}</p>}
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
              {result && compare && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="ui-touch-target h-auto max-w-full px-0 whitespace-normal"
                  onClick={() => select({ key, result, kept: kept ? undefined : current })}
                >
                  {kept ? m.asset_inspect_end({}, options) : m.asset_inspect_keep({}, options)}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };
}
