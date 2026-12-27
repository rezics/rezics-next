import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { m } from '../../paraglide/messages.js';
import { marketRecordTime } from '../market-record-time';
import type { PredictionViewData } from '../native';

type Observations = PredictionViewData['observations'];
export const predictionOutcomes = {
  yes: m.economy_yes,
  no: m.economy_no,
  ambiguous: m.economy_ambiguous,
  void: m.economy_void,
};

export function ObservationHistory({
  observations,
  locale,
  zone,
}: {
  observations: Observations;
  locale: string;
  zone: string;
}) {
  if (!observations.length) return <p className="text-muted-foreground">{m.economy_prediction_no_evidence()}</p>;
  const records = observations.map((observation) => ({
    ...observation,
    time: marketRecordTime(observation.observedAt, locale, zone),
    outcome: predictionOutcomes[observation.observedOutcome](),
  }));
  const peers = identityPeers(
    records,
    (row) => row.observationId,
    (row) => [row.time, row.outcome, row.sourceReference],
  );
  return (
    <ol className="divide-y text-sm">
      {records.map((row) => {
        const matches = peers.get(row.observationId);
        const cue = matches && shortenIdentifier(row.observationId, matches);
        return (
          <li key={row.observationId} className="space-y-1 py-3 first:pt-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span>
                <span className="text-muted-foreground">{m.economy_prediction_observed()}</span>{' '}
                <strong className="font-semibold">{row.outcome}</strong>
              </span>
              <time className="text-muted-foreground tabular-nums" dateTime={row.observedAt}>
                <span className="sr-only">{m.economy_prediction_observed_at()} </span>
                {row.time}
              </time>
            </div>
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="sr-only">{m.economy_prediction_reference()} </span>
              <bdi>{row.sourceReference}</bdi>
              {cue && (
                <code dir="ltr" className="text-xs text-muted-foreground">
                  <span className="sr-only">{m.economy_prediction_observation_id()} </span>
                  {cue}
                </code>
              )}
            </p>
            <details className="space-y-2">
              <NativeDisclosureSummary className="ui-control w-fit flex-wrap font-medium">
                {m.economy_prediction_digest()}
                <span className="sr-only">
                  {' '}
                  · {row.time} · {row.outcome} · {row.observationId}
                </span>
              </NativeDisclosureSummary>
              <ResourceIdentifier
                value={row.sourceSha256}
                label={m.economy_prediction_digest() + ' · ' + row.observationId}
                locale={locale}
                full
              />
              <dl>
                <dt className="text-muted-foreground">{m.economy_prediction_observation_id()}</dt>
                <dd>
                  <code dir="ltr" className="text-xs">
                    {row.observationId}
                  </code>
                </dd>
              </dl>
            </details>
          </li>
        );
      })}
    </ol>
  );
}
