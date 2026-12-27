import { createFilterConstruction } from '@rezics/filter';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { useId } from 'react';
import { dividedSheet, sheetUnits } from '../features/catalogue/asset-grid';
import { m } from '../paraglide/messages.js';
import type { locales } from '../paraglide/runtime.js';
import type { ConditionMetadata } from './contracts/condition-metadata';
import { isCatalogueHit, type DiscoveryPage } from './discovery';
import { resultPreview } from './work-context/facts';
import type { RefinementData } from './refinement/model';
import { quantityRange, type RangeDraft } from './refinement/range-draft';
import type { SearchLoaderDeps } from './search-params';

type Options = { locale: (typeof locales)[number] };
export const triangles = 'rezics:triangleCount';
export const assetFormat = 'schema:encodingFormat';
export const assetLicence = 'rezics:licenseName';
export type GridDraft = { edge: string; columns: string; rows: string };
type PublicResults = { page: DiscoveryPage; locale: string; yearProperties: readonly string[] };

export function assetScope(state: SearchLoaderDeps) {
  const types = state.facets.type;
  if (
    state.type ||
    state.kinds?.length ||
    state.geo ||
    state.resourceScope ||
    !types?.length ||
    new Set(types).size !== types.length ||
    !types.every((type) => type === 'rezics:CreativeAsset' || type === 'rezics:AssetVersion')
  )
    return;
  return types;
}

/** Restrict shortcuts to the released fields of every selected type. Leave other ranges editable as authored. */
export function assetCriteria(
  state: SearchLoaderDeps,
  metadata?: ConditionMetadata,
  refinement?: RefinementData,
  results?: PublicResults,
) {
  const types = assetScope(state);
  const kinds = state.facets['rezics:assetKind'];
  if (!types || !metadata || !refinement?.initial || kinds?.length !== 1) return;
  const { status } = refinement.initial;
  if (status !== 'ready' && status !== 'preparing' && status !== 'unavailable') return;
  const kind = kinds[0];
  if (kind !== 'model' && kind !== 'sprite') return;
  const supports = (key: string, unit?: string) =>
    types.every((type) => metadata.types[type]?.facets?.includes(key)) &&
    refinement.properties.some(
      (entry) =>
        entry.property === key &&
        (unit ? entry.mode === 'range' && entry.units.includes(unit) : entry.mode === 'values'),
    );
  const fields = [assetFormat, assetLicence].filter(
    (key) => supports(key) && metadata.properties[key]?.datatype === 'string',
  );
  const choices = status === 'ready' && fields.length === 2;
  const pageValues =
    status !== 'ready' && results && metadata.digest && fields.length
      ? assetPageValues(results, metadata, types, fields)
      : undefined;
  const keys = choices ? [assetFormat, assetLicence] : [];
  const range = state.ranges?.[triangles];
  const triangleRange =
    kind === 'model' &&
    supports(triangles, '1') &&
    (!range ||
      (range.unit === '1' &&
        [range.gte, range.lte].every((value) => value === undefined || /^\d+$/.test(String(value)))));
  if (triangleRange) keys.push(triangles);
  const sheet = kind === 'sprite' && Object.entries(sheetUnits).every(([key, unit]) => supports(key, unit));
  const layout =
    sheet &&
    dividedSheet((property, unit) => {
      const value = state.ranges?.[property];
      if (value?.unit === unit && value.gte === value.lte) return value.gte?.toString();
    });
  const packed = layout && layout.cellWidth === layout.cellHeight ? layout : undefined;
  const grid = sheet && (!!packed || !Object.keys(sheetUnits).some((key) => state.ranges?.[key]));

  if (!choices && !triangleRange && !grid && !pageValues) return;
  return { kind, keys, pageValues, choices, triangleRange, grid, packed };
}

// Keep the row's display bounds and validate the original code before offering it.
function assetPageValues(
  { page, locale, yearProperties }: PublicResults,
  metadata: ConditionMetadata,
  types: readonly string[],
  fields: readonly string[],
) {
  const choices = new Map<string, string[]>();
  const construction = createFilterConstruction(metadata);
  for (const hit of page.hits) {
    if (!isCatalogueHit(hit) || !types.includes(hit.key.kind)) continue;
    const { id, kind: type } = hit.key;
    const summary = hit.summary.value;
    if (summary.id !== id || summary.type !== type) continue;
    const row = { ...hit, id, type, labels: hit.labels ?? {}, summary };
    for (const { property, code } of resultPreview(row, '', { locale, yearProperties }).facts) {
      if (!code || !fields.includes(property)) continue;
      const values = choices.get(property) ?? [];
      if (values.includes(code) || construction.validateFilter({ statement: { property, in: [code] } }).length)
        continue;
      values.push(code);
      choices.set(property, values);
    }
  }
  return choices.size ? choices : undefined;
}

function positiveInteger(value: string) {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

export function gridRanges(draft: GridDraft) {
  const { edge, columns, rows } = draft;
  const width = Number(edge) * Number(columns);
  const height = Number(edge) * Number(rows);
  if (![edge, columns, rows].every(positiveInteger) || !Number.isSafeInteger(width) || !Number.isSafeInteger(height))
    return;
  const exact = (property: keyof typeof sheetUnits, size: number) =>
    quantityRange(property, sheetUnits[property], String(size), String(size));
  return {
    width,
    height,
    ranges: {
      'rezics:spriteColumns': exact('rezics:spriteColumns', Number(columns)),
      'rezics:spriteRows': exact('rezics:spriteRows', Number(rows)),
      'rezics:pixelWidth': exact('rezics:pixelWidth', width),
      'rezics:pixelHeight': exact('rezics:pixelHeight', height),
    },
  };
}

export function TriangleLimit({
  options,
  draft,
  onChange,
}: {
  options: Options;
  draft: RangeDraft;
  onChange(value: RangeDraft): void;
}) {
  const id = useId();
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-medium">{m.asset_search_triangles({}, options)}</legend>
      <div className="grid grid-cols-2 gap-2">
        {(['lower', 'upper'] as const).map((bound) => (
          <div key={bound} className="min-w-0 space-y-1">
            <Label htmlFor={id + bound} className="text-muted-foreground">
              {bound === 'lower' ? m.refinement_lower({}, options) : m.refinement_upper({}, options)}
            </Label>
            <Input
              id={id + bound}
              aria-describedby={id}
              inputMode="numeric"
              autoComplete="off"
              value={draft[bound]}
              aria-invalid={draft.invalid || undefined}
              className="ui-touch-target tabular-nums"
              onChange={(event) => {
                const next = { ...draft, [bound]: event.currentTarget.value };
                onChange({ ...next, removed: !next.upper && !next.lower, invalid: false });
              }}
            />
          </div>
        ))}
      </div>
      <p id={id} className="text-sm text-muted-foreground">
        {m.asset_search_triangle_basis({}, options)}
      </p>
      {draft.invalid && <p className="text-sm text-destructive">{m.search_book_invalid_count({}, options)}</p>}
    </fieldset>
  );
}

export function SheetGrid({
  options,
  value,
  invalid,
  onChange,
}: {
  options: Options;
  value: GridDraft | null | undefined;
  invalid: boolean;
  onChange(value: GridDraft | null): void;
}) {
  const id = useId();
  const sheet = value && gridRanges(value);
  const overflow = invalid && value && Object.values(value).every(positiveInteger);
  return (
    <div className="min-w-0 space-y-2">
      <Label className="ui-touch-target">
        <NativeCheckbox
          checked={!!value}
          aria-describedby={id}
          onChange={(event) => onChange(event.currentTarget.checked ? { edge: '', columns: '', rows: '' } : null)}
        />
        {m.asset_search_packed({}, options)}
      </Label>
      <p id={id} className="text-sm text-muted-foreground">
        {m.asset_search_layout({}, options)}
      </p>
      {value && (
        <div className="grid grid-cols-[1.35fr_repeat(2,minmax(0,1fr))] items-end gap-2">
          {(
            [
              ['edge', m.asset_search_edge({}, options)],
              ['columns', m.asset_media_cols({}, options)],
              ['rows', m.asset_media_rows({}, options)],
            ] as const
          ).map(([key, title]) => (
            <div key={key} className="min-w-0 space-y-2">
              <Label htmlFor={id + key} className="wrap-anywhere">
                {title}
              </Label>
              <Input
                id={id + key}
                className="ui-touch-target px-2 tabular-nums"
                inputMode="numeric"
                autoComplete="off"
                value={value[key]}
                aria-invalid={(invalid && (!positiveInteger(value[key]) || !!overflow)) || undefined}
                aria-describedby={invalid ? id + '-status' : undefined}
                onChange={(event) => onChange({ ...value, [key]: event.currentTarget.value })}
              />
            </div>
          ))}
        </div>
      )}
      <p id={id + '-status'} role="status" className="text-sm empty:hidden">
        {sheet && m.asset_search_sheet({ width: sheet.width, height: sheet.height }, options)}
        {invalid && <span className="text-destructive">{m.asset_search_invalid({}, options)}</span>}
      </p>
    </div>
  );
}
