import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { IdentifierDetail } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { formatEconomyAmount } from './amount';
import { EconomyFacts, EconomySection, EconomyTime } from './frame';
import type { PredictionViewData } from './native';
import { MarketRecordTime } from './market-record-time';
import { ObservationHistory, predictionOutcomes } from './prediction-review/observation-history';
import { PredictionOrderPreview } from './prediction-review/order-preview';
import {
  PredictionPositionReview,
  PredictionLiquidity,
  type PredictionPositionActivity,
} from './prediction-review/position';
import type { SubmitEconomyCommand } from './spot-order-form';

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

export function PredictionView({
  market,
  locale,
  activity,
  subject,
  submit,
  refresh,
  canReadWallet,
}: {
  market: PredictionViewData;
  locale: string;
  activity?: PredictionPositionActivity;
  subject?: string | undefined;
  submit?: SubmitEconomyCommand | undefined;
  refresh?: (() => void) | undefined;
  canReadWallet?: boolean | undefined;
}) {
  const { position, resolution } = market;
  const linkedActivity =
    activity && activity.marketId === market.marketId && (!position || activity.side === position.side)
      ? activity
      : undefined;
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
      <PredictionOrderPreview
        key={`${subject ?? ''}/${market.marketId}`}
        market={market}
        locale={locale}
        subject={subject}
        submit={submit}
        refresh={refresh}
      />
      <EconomySection title={m.economy_resolution()}>
        {resolution ? (
          <EconomyFacts
            entries={[
              [m.economy_prediction_outcome(), predictionOutcomes[resolution.outcome]()],
              [m.economy_prediction_reason(), reasons[resolution.reason]()],
              [
                m.economy_prediction_decided_at(),
                <details className="space-y-2">
                  <NativeDisclosureSummary className="ui-control ms-auto w-fit">
                    <MarketRecordTime time={resolution.resolvedAt} locale={locale} timeZone={market.closeZone} />
                    <span className="sr-only"> · {m.economy_prediction_decision_id()}</span>
                  </NativeDisclosureSummary>
                  <dl>
                    <IdentifierDetail
                      label={m.economy_prediction_decision_id()}
                      value={resolution.id}
                      locale={locale}
                    />
                  </dl>
                </details>,
              ],
            ]}
          />
        ) : (
          <p className="text-muted-foreground">{m.economy_prediction_unresolved()}</p>
        )}
      </EconomySection>
      <PredictionPositionReview market={market} locale={locale} canReadWallet={canReadWallet} />
      <EconomySection title={m.economy_prediction_observations()}>
        <ObservationHistory observations={market.observations} locale={locale} zone={market.closeZone} />
      </EconomySection>
      <PredictionLiquidity activity={linkedActivity} open={market.state === 'open'} locale={locale} />
    </div>
  );
}
