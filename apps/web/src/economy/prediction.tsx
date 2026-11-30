import { m } from '../paraglide/messages.js';
import { formatEconomyAmount } from './amount';
import { EconomyFacts, EconomySection, EconomyTime } from './frame';
import type { PredictionViewData } from './native';
import { PredictionOrderPreview } from './prediction-review/order-preview';

const outcomes = {
  yes: m.economy_yes,
  no: m.economy_no,
  ambiguous: m.economy_ambiguous,
  void: m.economy_void,
};
const reasons = {
  source_confirmed: m.economy_source_confirmed,
  missing_evidence: m.economy_missing_evidence,
  disputed_evidence: m.economy_disputed_evidence,
};
const states = {
  open: m.economy_prediction_open,
  closed: m.economy_prediction_closed,
  challenge: m.economy_prediction_challenge,
  resolved: m.economy_prediction_resolved,
};

function safeSource(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function PredictionView({ market, locale }: { market: PredictionViewData; locale: string }) {
  const { position, resolution } = market;
  const source = safeSource(market.sourceUrl);
  const marketUnits = (value: string) =>
    m.economy_amount_and_asset({ amount: formatEconomyAmount(locale, value), asset: market.assetId });
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <EconomySection title={market.question}>
        <EconomyFacts
          entries={[
            [m.economy_status(), states[market.state]()],
            [m.economy_prediction_rule(), market.resolutionRule],
            [
              m.economy_prediction_source(),
              source ? (
                <a className="wrap-anywhere underline! underline-offset-4" href={source} rel="noreferrer">
                  {new URL(source).hostname}
                </a>
              ) : (
                m.economy_prediction_source_unavailable()
              ),
            ],
            [
              m.economy_prediction_close(),
              <EconomyTime time={market.closesAt} locale={locale} timeZone={market.closeZone} />,
            ],
            [m.economy_prediction_time_zone(), market.closeZone],
            [
              m.economy_prediction_challenge_ends(),
              <EconomyTime time={market.challengeEndsAt} locale={locale} timeZone={market.closeZone} />,
            ],
            [m.economy_prediction_cap(), marketUnits(market.collateralCap)],
          ]}
        />
      </EconomySection>
      {market.state === 'open' && position === null && (
        <PredictionOrderPreview key={market.marketId} market={market} locale={locale} />
      )}
      <EconomySection title={m.economy_resolution()}>
        {resolution ? (
          <EconomyFacts
            entries={[
              [m.economy_prediction_outcome(), outcomes[resolution.outcome]()],
              [m.economy_prediction_reason(), reasons[resolution.reason]()],
              [
                m.economy_prediction_decided_at(),
                <EconomyTime time={resolution.resolvedAt} locale={locale} timeZone={market.closeZone} />,
              ],
              [m.economy_prediction_decision_id(), <code>{resolution.id}</code>],
            ]}
          />
        ) : (
          <p className="text-muted-foreground">{m.economy_prediction_unresolved()}</p>
        )}
      </EconomySection>
      <EconomySection title={m.economy_prediction_observations()}>
        {market.observations.length ? (
          <ul className="divide-y">
            {market.observations.map((observation) => (
              <li key={observation.observationId} className="py-3">
                <EconomyFacts
                  entries={[
                    [m.economy_prediction_observed(), outcomes[observation.observedOutcome]()],
                    [
                      m.economy_prediction_observed_at(),
                      <EconomyTime time={observation.observedAt} locale={locale} timeZone={market.closeZone} />,
                    ],
                    [m.economy_prediction_reference(), observation.sourceReference],
                    [m.economy_prediction_digest(), <code>{observation.sourceSha256}</code>],
                  ]}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{m.economy_prediction_no_evidence()}</p>
        )}
      </EconomySection>
      <EconomySection title={m.economy_prediction_your_position()}>
        {position ? (
          <>
            <EconomyFacts
              entries={[
                [m.economy_side(), outcomes[position.side]()],
                [m.economy_prediction_stake(), marketUnits(position.stake)],
              ]}
            />
            {position.result ? (
              <EconomyFacts
                entries={[
                  [m.economy_status(), m.economy_settled()],
                  [m.economy_prediction_returned(), marketUnits(position.result.returnedUnits)],
                  [m.economy_prediction_paid(), marketUnits(position.result.paidUnits)],
                  [m.economy_trade_receipt(), <code>{position.result.receiptId}</code>],
                ]}
              />
            ) : (
              <p role="status" className="text-muted-foreground">
                {resolution ? m.economy_settlement_pending() : m.economy_prediction_stake_held()}
              </p>
            )}
          </>
        ) : (
          <p className="text-muted-foreground">{m.economy_prediction_no_position()}</p>
        )}
      </EconomySection>
    </div>
  );
}
