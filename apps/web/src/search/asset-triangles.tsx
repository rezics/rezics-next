import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { FilterRange } from '@rezics/filter';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { AssetInspection } from './asset-result-inspection';

export type ModelReading = {
  version: string | null;
  id: string;
  title: string;
  format: string | null;
  href: string;
  revision: number;
  triangles: NonNullable<Extract<AssetInspection, { status: 'model' }>['triangles']>;
};

function integerLimit(value: number | string | undefined) {
  if (value === undefined) return true;
  return typeof value === 'string' ? /^\d+$/.test(value) : Number.isSafeInteger(value) && value >= 0;
}

// Compare the fresh reading only to the applied range. A later revision can fall outside it.
function difference(exact: string | undefined, range: FilterRange | undefined, locale: Locale) {
  if (exact === undefined || !range || range.type === 'time' || range.unit !== '1') return;
  const { gte, lte } = range;
  if (!integerLimit(gte) || !integerLimit(lte)) return;
  const lower = gte === undefined ? undefined : BigInt(gte);
  const upper = lte === undefined ? undefined : BigInt(lte);
  if (lower !== undefined && upper !== undefined && lower > upper) return;

  const value = BigInt(exact);
  const format = new Intl.NumberFormat(locale).format;
  const options = { locale };
  if (lower !== undefined && value < lower)
    return m.asset_inspect_below_min({ gap: format(lower - value), limit: format(lower) }, options);
  if (upper !== undefined && value > upper)
    return m.asset_inspect_above_max({ gap: format(value - upper), limit: format(upper) }, options);
  return [
    (upper === value || lower === value) && m.asset_inspect_at_limit({ limit: format(value) }, options),
    lower !== undefined &&
      lower < value &&
      m.asset_inspect_above_min({ gap: format(value - lower), limit: format(lower) }, options),
    upper !== undefined &&
      upper > value &&
      m.asset_inspect_below_max({ gap: format(upper - value), limit: format(upper) }, options),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function ModelTriangles({
  current,
  previous,
  range,
  locale,
}: {
  current: ModelReading;
  previous: ModelReading | undefined;
  range: FilterRange | undefined;
  locale: Locale;
}) {
  const options = { locale };
  const label = m.asset_search_triangles({}, options);
  function reading({ triangles }: ModelReading) {
    const delta = difference(triangles.exact, range, locale);
    return (
      <>
        <strong className="tabular-nums text-foreground">{triangles.text}</strong>
        {delta && <span className="block tabular-nums">{delta}</span>}
      </>
    );
  }

  return (
    <>
      {previous ? (
        <>
          <p className="font-medium text-foreground">{label}</p>
          <dl className="max-w-md space-y-2">
            {[previous, current].map((row) => (
              <div
                key={row.id}
                className="grid grid-cols-1 items-baseline gap-x-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]"
              >
                <dt className="min-w-0">
                  <a
                    data-result-subject={row.id}
                    href={row.href}
                    className="ui-touch-target inline-flex max-w-full items-center font-medium text-destination underline underline-offset-4"
                  >
                    <span className="sr-only">{m.asset_inspect_open({}, options)} · </span>
                    <bdi>{row.title}</bdi>
                  </a>
                  <span className="block">
                    {row.title === current.title && row.title === previous.title && (
                      <bdi>{shortenIdentifier(row.id, [current.id, previous.id])} · </bdi>
                    )}
                    {row.version && !row.title.includes(row.version) && <bdi>{row.version} · </bdi>}
                    {m.asset_inspect_revision({ revision: row.revision }, options)}
                    {previous.format !== current.format && row.format && (
                      <>
                        {' '}
                        · <bdi>{row.format}</bdi>
                      </>
                    )}
                  </span>
                </dt>
                <dd className="min-w-0 sm:text-end">{reading(row)}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <p>
          {label} · {reading(current)}
        </p>
      )}
      <p>{m.asset_search_triangle_basis({}, options)}</p>
    </>
  );
}
