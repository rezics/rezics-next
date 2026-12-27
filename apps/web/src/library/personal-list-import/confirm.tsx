import { ImportBatchItem, ImportBatchList } from '../../features/import-review/batch-list';
import { ImportDetails, ImportTarget } from './presentation';
import { m } from '../../paraglide/messages.js';
import type { VndbJourneySnapshot } from './controller';
import { ImportAction } from '../../features/import-review/controls';
import { VndbStage } from './vndb-workspace';
import type { VndbRow } from './contract';
import { reviewedStateLabel } from './review-status';
import { vndbProgressReview } from './progress-copy';

function selectionLabel(row: VndbRow): string {
  if (!row.decision) return m.library_vndb_action_state();
  const { status, replace } = row.decision;
  if (status === 'skipped') return m.library_vndb_action_skip();
  if (status === 'unsupported') return m.library_vndb_action_retain();
  if (!row.decision.state) return m.library_vndb_action_state();
  const state = reviewedStateLabel(row, row.decision.state);
  return replace ? m.library_vndb_confirm_replace({ state }) : m.library_vndb_confirm_state({ state });
}

export function VndbConfirmPage({
  snap,
  busy,
  onBack,
  onConfirm,
}: {
  snap: VndbJourneySnapshot;
  busy: boolean;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const effectsByOrdinal = new Map<number, typeof snap.unattemptedEffects>();
  for (const effect of snap.unattemptedEffects) {
    const effects = effectsByOrdinal.get(effect.ordinal) ?? [];
    effects.push(effect);
    effectsByOrdinal.set(effect.ordinal, effects);
  }
  return (
    <VndbStage
      stage="confirm"
      actions={
        <div className="flex min-w-0 flex-wrap items-start gap-3">
          <p className="basis-full text-sm text-muted-foreground">{m.library_vndb_no_rollback()}</p>
          <ImportAction type="button" variant="outline" disabled={busy} onClick={onBack}>
            {m.library_bangumi_return_review()}
          </ImportAction>
          <ImportAction
            type="button"
            disabled={busy || snap.selectedEffects === 0}
            onClick={onConfirm}
            aria-busy={busy}
          >
            {m.library_vndb_apply_selection({ count: snap.selectedEffects })}
          </ImportAction>
        </div>
      }
    >
      <h2 className="text-xl font-semibold">{m.library_vndb_confirm_title()}</h2>
      <p>{m.library_vndb_effect_count({ count: snap.selectedEffects })}</p>
      <ImportBatchList>
        {snap.selection.map((row) => {
          const value = row.scoreDecision;
          const score =
            value && 'action' in value && (value.action === 'vote' || value.action === 'clear') ? value : null;
          const effects = effectsByOrdinal.get(row.ordinal) ?? [];
          const target = effects[0]?.targetId;
          const commonTarget = target && effects.every((effect) => effect.targetId === target) ? target : null;
          return (
            <ImportBatchItem key={row.ordinal} title={row.title} data-vndb-confirm={row.ordinal}>
              {row.identifier ? (
                <p className="break-words text-sm">{m.library_vndb_identifier({ value: row.identifier.value })}</p>
              ) : null}
              {commonTarget ? <ImportTarget target={commonTarget} /> : null}
              <ul className="mt-2 space-y-2">
                {effects.map((effect) => (
                  <li
                    key={`${effect.kind}:${effect.reviewId}`}
                    className="break-words rounded-sm bg-muted/40 p-2 text-sm"
                  >
                    <p className="font-medium">
                      {effect.kind === 'entry-state' && row.decision?.action === 'progress'
                        ? m.library_vndb_progress_title()
                        : effect.kind === 'score'
                          ? m.library_vndb_score_effect()
                          : selectionLabel(row)}
                    </p>
                    {effect.kind === 'score' && score?.reviewId === effect.reviewId ? (
                      <p>
                        {score.action === 'clear'
                          ? m.library_vndb_score_selected_clear()
                          : score.units === null
                            ? m.library_vndb_score_apply_unavailable()
                            : m.library_vndb_score_selected_vote({ units: score.units })}
                      </p>
                    ) : null}
                    {effect.kind === 'entry-state' && row.decision?.progress ? (
                      <ul>
                        {row.decision.progress.measures.map((measure) => (
                          <li key={measure.field}>{vndbProgressReview(measure)}</li>
                        ))}
                      </ul>
                    ) : null}
                    <ImportDetails>
                      <p>{m.library_vndb_score_receipt({ id: effect.reviewId })}</p>
                      {effect.targetId ? <p>{m.library_vndb_target_id({ id: effect.targetId })}</p> : null}
                    </ImportDetails>
                    {!commonTarget && effect.targetId ? <ImportTarget target={effect.targetId} /> : null}
                    {effect.kind === 'entry-state' && row.decision?.baseline ? (
                      <p>
                        {m.library_bangumi_current({
                          state: reviewedStateLabel(row, row.decision.baseline.state),
                          revision: row.decision.baseline.revision,
                        })}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </ImportBatchItem>
          );
        })}
      </ImportBatchList>
    </VndbStage>
  );
}
