import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../../paraglide/messages.js';
import type { SourceObservationItem, SourceObservationProvider } from './contract';

export function ObservationFigures({
  current,
  selected,
  source,
  locale,
}: {
  current: SourceObservationItem;
  selected: SourceObservationItem;
  source: SourceObservationProvider;
  locale: string;
}) {
  const left = selected.payload;
  const right = current.payload;
  if (!('scale' in left) || !('scale' in right)) return null;
  const o = { locale: locale as never };
  const sameRecord = left.sourceAlias === right.sourceAlias && left.sourceRecordId === right.sourceRecordId;
  const records = [left.sourceRecordId, right.sourceRecordId];
  const sameScale = left.scale.min === right.scale.min && left.scale.max === right.scale.max;
  const ratingsComparable = sameRecord && sameScale;
  const number = new Intl.NumberFormat(locale, { maximumSignificantDigits: 17 }).format;
  const leftBins = left.figures?.distribution;
  const rightBins = right.figures?.distribution;
  const scores = new Set([...(leftBins?.bins ?? []), ...(rightBins?.bins ?? [])].map((bin) => bin.score));
  const completeness = (value: typeof leftBins) => {
    if (!value) return undefined;
    return value.completeness === 'complete'
      ? m.source_observation_complete({}, o)
      : m.source_observation_partial({}, o);
  };
  const cell = (value: string | number | undefined) =>
    value === undefined ? (
      <span className="text-xs font-normal text-muted-foreground">{m.rwsourcechange_unknown({}, o)}</span>
    ) : (
      <bdi>{typeof value === 'number' ? number(value) : value}</bdi>
    );
  function row(
    label: string,
    before: number | string | undefined,
    latest: number | string | undefined,
    comparable = ratingsComparable,
  ) {
    const different = comparable && before !== undefined && latest !== undefined && before !== latest;
    return (
      <tr key={label} data-different={different || undefined} className="border-b border-border">
        <th scope="row" className="py-2 pe-1 text-start font-normal">
          {label}
          {different && (
            <span className="block text-xs font-semibold sm:ms-2 sm:inline">{m.rwsourcechange_different({}, o)}</span>
          )}
        </th>
        <td className="py-2 ps-2 text-end">{cell(before)}</td>
        <td className={different ? 'py-2 ps-2 text-end font-semibold' : 'py-2 ps-2 text-end'}>{cell(latest)}</td>
      </tr>
    );
  }
  return (
    <div className="min-w-0 space-y-2" data-slot="source-observation-figures">
      {!sameRecord ? (
        <p role="status">{m.rwsourcechange_records({}, o)}</p>
      ) : !sameScale ? (
        <p role="status">{m.rwsourcechange_incompatible({}, o)}</p>
      ) : null}
      <table className="w-full table-fixed text-sm tabular-nums [overflow-wrap:anywhere]">
        <caption className="pb-2 text-start font-semibold">
          {source === 'vndb' ? 'VNDB' : 'Bangumi'}
          {sameRecord && (
            <>
              {' · '}
              <bdi>{shortenIdentifier(left.sourceRecordId)}</bdi>
            </>
          )}
        </caption>
        <thead className="border-b border-border">
          <tr className="align-bottom">
            <th scope="col" className="w-[34%] pb-2 text-start">
              {m.rwsourcechange_figures({}, o)}
            </th>
            <th scope="col" className="pb-2 ps-2 text-end">
              {m.source_observation_selected({}, o)}
            </th>
            <th scope="col" className="pb-2 ps-2 text-end">
              {m.source_observation_current({}, o)}
            </th>
          </tr>
        </thead>
        <tbody>
          {!sameRecord && row(m.source_observation_alias({}, o), left.sourceAlias, right.sourceAlias, true)}
          {!sameRecord &&
            row(
              m.source_observation_record({}, o),
              shortenIdentifier(left.sourceRecordId, records),
              shortenIdentifier(right.sourceRecordId, records),
              true,
            )}
          {row(m.rwsourcechange_date({}, o), left.asOf, right.asOf, sameRecord)}
          {row(
            m.rwsourcechange_scale({}, o),
            `${number(left.scale.min)}–${number(left.scale.max)}`,
            `${number(right.scale.min)}–${number(right.scale.max)}`,
            sameRecord,
          )}
          {row(m.rwsourcechange_mean({}, o), left.mean, right.mean)}
          {row(m.subject_ratings({}, o), left.count, right.count)}
          {source === 'bangumi' && (
            <>
              {row(m.rwsourcechange_rank({}, o), left.figures?.rank?.position, right.figures?.rank?.position)}
              {row(m.rwsourcechange_population({}, o), left.figures?.rank?.population, right.figures?.rank?.population)}
              {row(m.subject_ratings_distribution({}, o), completeness(leftBins), completeness(rightBins))}
              {[...scores]
                .sort((a, b) => a - b)
                .map((score) =>
                  row(
                    m.rwsourcechange_score({ score: number(score) }, o),
                    leftBins?.bins.find((bin) => bin.score === score)?.count,
                    rightBins?.bins.find((bin) => bin.score === score)?.count,
                  ),
                )}
            </>
          )}
        </tbody>
      </table>
    </div>
  );
}
