import { IdentifierDetail } from '../../resource-identifier';
import { ImportBatchItem, ImportBatchList } from '../../features/import-review/batch-list';
import { ImportDetails, ImportTarget } from '../personal-list-import/presentation';
import { m } from '../../paraglide/messages.js';
import { ImportSourceChecks, ImportSourceEvidence } from '../rich-private-entry/source-confirm';
import type { BangumiRowMeta } from './contract';
import { ImportAction } from '../../features/import-review/controls';
import { bangumiMatchLabel, bangumiMediumLabel, bangumiStateLabel } from './meaning';
import { BangumiScoreConfirmation } from './score';

export function BangumiConfirmPage({
  rows,
  busy,
  confirmPrivacy,
  confirmTimestamps,
  onBack,
  onConfirm,
  onConfirmSource,
  onScoreConsent,
}: {
  rows: BangumiRowMeta[];
  busy: boolean;
  confirmPrivacy: boolean;
  confirmTimestamps: boolean;
  onBack: () => void;
  onConfirm: () => void;
  onConfirmSource: (choice: { privacy?: boolean; timestamps?: boolean }) => void;
  onScoreConsent: (ordinal: number, consent: boolean) => void;
}) {
  const ready = rows.filter((row) => row.reviewToken);
  const scoreConsentReady = ready.every((row) => {
    const action = row.scoreReview?.native.selection.action ?? 'preserve';
    return action === 'preserve' || (!!row.target && !!row.scoreReview?.native.question && row.scoreConsent);
  });
  const gated = busy || ready.length === 0 || !confirmPrivacy || !confirmTimestamps || !scoreConsentReady;
  return (
    <section className="space-y-4" data-bangumi-stage="confirm">
      <h2 className="text-xl font-semibold">{m.library_import_confirm()}</h2>
      <p>{m.library_bangumi_confirm_help({ count: ready.length })}</p>
      <ImportBatchList>
        {ready.map((row) => (
          <ImportBatchItem key={row.ordinal} data-bangumi-confirm={row.ordinal} title={row.title}>
            <p className="text-sm">
              {bangumiMediumLabel(row.medium)} · {bangumiMatchLabel(row.match, row.choice.skip)}
            </p>
            <p className="text-sm">
              {m.library_bangumi_confirm_state({
                state: row.choice.skip ? m.library_bangumi_match_skipped() : bangumiStateLabel(row.choice.state),
              })}
            </p>
            {row.proposedState ? (
              <p className="text-sm">{m.library_bangumi_proposed({ state: row.proposedState })}</p>
            ) : null}
            <ImportTarget target={row.target} />
            {row.current ? (
              <p className="text-sm">
                {m.library_bangumi_current({ state: row.current.state, revision: row.current.revision })}
              </p>
            ) : (
              <p className="text-sm">{m.library_bangumi_absence()}</p>
            )}
            <BangumiScoreConfirmation
              row={row}
              disabled={busy}
              onConsent={(consent) => onScoreConsent(row.ordinal, consent)}
            />
            <ImportDetails>
              {row.scoreReview?.native.questionId ? (
                <dl>
                  <IdentifierDetail
                    label={m.library_bangumi_score_question_id()}
                    value={row.scoreReview.native.questionId}
                  />
                </dl>
              ) : null}
              <ImportSourceEvidence preview={row.sourcePreview} />
            </ImportDetails>
          </ImportBatchItem>
        ))}
      </ImportBatchList>
      <p className="text-sm text-muted-foreground">{m.library_import_review_help()}</p>
      <ImportSourceChecks
        prefix="bangumi"
        privacy={confirmPrivacy}
        timestamps={confirmTimestamps}
        disabled={busy}
        onPrivacy={(privacy) => onConfirmSource({ privacy })}
        onTimestamps={(timestamps) => onConfirmSource({ timestamps })}
      />
      <div className="flex flex-wrap gap-3">
        <ImportAction type="button" variant="outline" disabled={busy} onClick={onBack}>
          {m.library_bangumi_return_review()}
        </ImportAction>
        <ImportAction type="button" disabled={gated} onClick={onConfirm} aria-busy={busy}>
          {busy ? m.library_bangumi_confirming() : m.library_bangumi_confirm()}
        </ImportAction>
      </div>
    </section>
  );
}
