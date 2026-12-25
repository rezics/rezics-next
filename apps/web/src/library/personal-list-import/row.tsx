import { ImportChoice, ImportDetails, ImportTarget } from './presentation';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useEffect, useId, useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { readVndbTargetStates } from './server';
import type { VndbScoreNotice } from './controller';
import type { VndbBaseline, VndbReviewInput, VndbRow, VndbState } from './contract';
import { ImportAction, ImportCheck } from '../../features/import-review/controls';
import { VndbEvidence } from './fields';
import { reviewStatus } from './review-status';
import { VndbScoreReview } from './score-review';
import { VndbProgressReview } from './progress-review';
import { VndbTargetSearch } from './target';
import { useVndbVisit } from './visit';

type StateChoice = { id: string; label: string };

function labelFor(state: VndbState): string {
  const locale = getLocale();
  const labels = Object.entries(state.labels);
  return (
    labels.find(([key]) => key === locale)?.[1] ??
    labels.find(([key]) => key === locale.split('-')[0])?.[1] ??
    labels[0]?.[1] ??
    state.id
  );
}

function matchStatus(status: VndbRow['match']['status']): string {
  if (status === 'matched') return m.library_bangumi_match_matched();
  if (status === 'ambiguous') return m.library_bangumi_match_ambiguous();
  if (status === 'unmatched') return m.library_bangumi_match_unmatched();
  if (status === 'unsupported') return m.library_bangumi_result_unsupported();
  return m.library_bangumi_match_unavailable();
}

export function VndbRowReview({
  row,
  busy,
  scoreNotice,
  onReview,
}: {
  row: VndbRow;
  busy: boolean;
  scoreNotice?: VndbScoreNotice;
  onReview: (body: VndbReviewInput) => void;
}) {
  const id = useId();
  const visit = useVndbVisit();
  const hasMinutes = !!row.fields.minutes && !!row.identifier;
  const notMappable = (row.kind === 'retained' && !hasMinutes) || row.match.status === 'unsupported';
  const [action, setAction] = useState<'state' | 'progress' | 'skip' | 'retain'>(
    row.decision?.action === 'skip' || row.decision?.action === 'retain'
      ? row.decision.action
      : hasMinutes
        ? 'progress'
        : notMappable
          ? 'retain'
          : 'state',
  );
  const [target, setTarget] = useState<EntityPickerSubject | null>(null);
  const [nativeChosen, setNativeChosen] = useState(false);
  const [states, setStates] = useState<StateChoice[]>([]);
  const [stateId, setStateId] = useState('');
  const [replace, setReplace] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<{ targetId: string; baseline: VndbBaseline } | null>(null);
  const targetId = target?.id ?? (nativeChosen ? row.target?.targetId : null);
  const displayedTarget = targetId ?? row.decision?.targetId ?? row.target?.targetId ?? null;
  const baseline =
    row.target && targetId === row.target.targetId
      ? row.target.baseline
      : row.decision && targetId === row.decision.targetId
        ? row.decision.baseline
        : selectedEntry && selectedEntry.targetId === targetId
          ? selectedEntry.baseline
          : null;

  useEffect(() => {
    let current = true;
    setStates([]);
    setStateId('');
    setSelectedEntry(null);
    setReplace(false);
    if (nativeChosen && row.target) {
      setStates(row.target.states.map((item) => ({ id: item.id, label: labelFor(item) })));
      setLoading(false);
      return () => {
        current = false;
      };
    }
    if (!target) {
      setLoading(false);
      return () => {
        current = false;
      };
    }
    const native =
      target.id === row.target?.targetId
        ? row.target.states.map((item) => ({ id: item.id, label: labelFor(item) }))
        : null;
    if (native) {
      setStates(native);
      setLoading(false);
      return () => {
        current = false;
      };
    }
    const type = target.types[0];
    if (!type || !visit) {
      setLoading(false);
      return () => {
        current = false;
      };
    }
    setLoading(true);
    void readVndbTargetStates({ data: { type, targetId: target.id, sender: visit.subject } })
      .then((result) => {
        if (!current || !visit.current()) return;
        if (result.kind === 'target') {
          setStates(result.states.map((option) => ({ id: option.id, label: option.label.text })));
          setSelectedEntry({ targetId: result.targetId, baseline: result.baseline });
        }
        setLoading(false);
      })
      .catch(() => {
        if (current) {
          setStates([]);
          setLoading(false);
        }
      });
    return () => {
      current = false;
    };
  }, [row.target, target, nativeChosen, visit]);

  function selectAction(next: 'state' | 'progress' | 'skip' | 'retain') {
    setAction(next);
    setReplace(false);
  }

  function save() {
    if (action === 'state') {
      if (!targetId || !stateId || !states.some((item) => item.id === stateId)) return;
      onReview({ ordinal: row.ordinal, action, targetId, state: stateId, replace });
    } else if (action !== 'progress') {
      onReview({ ordinal: row.ordinal, action });
    }
  }

  const stateOptions = [
    { value: null, label: m.library_vndb_state_choose() },
    ...states.map((item) => ({ value: item.id, label: item.label })),
  ];
  return (
    <article
      className="min-w-0 space-y-4 border-t border-border pt-4"
      data-vndb-row={row.ordinal}
      data-vndb-match={row.match.status}
    >
      <header className="grid min-w-0 items-center gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">
            VNDB {row.identifier?.value} · {matchStatus(row.match.status)}
          </p>
          <h3 className="h-auto break-words text-lg font-semibold">{row.title || m.library_vndb_untitled()}</h3>
          {row.decision ? (
            <p className="text-sm" role="status">
              {m.library_vndb_review_status({
                status:
                  row.decision.action === 'retain' && row.decision.status === 'unsupported'
                    ? m.library_vndb_kept_private()
                    : reviewStatus(row.decision.status),
              })}
            </p>
          ) : null}
        </div>
        <ImportTarget target={displayedTarget} candidate={!targetId && !row.decision?.targetId} />
      </header>
      <ImportChoice title={m.library_import_state()}>
        {row.kind === 'retained' ? <p>{m.library_vndb_metadata_row()}</p> : null}
        <fieldset className="space-y-3">
          <legend className="font-medium">{m.library_vndb_review_action()}</legend>
          <div className="flex flex-wrap gap-2">
            {(notMappable
              ? (['skip', 'retain'] as const)
              : hasMinutes
                ? (['progress', 'skip', 'retain'] as const)
                : (['state', 'skip', 'retain'] as const)
            ).map((choice) => (
              <ImportAction
                key={choice}
                type="button"
                variant={action === choice ? 'default' : 'outline'}
                disabled={busy}
                aria-pressed={action === choice}
                onClick={() => selectAction(choice)}
              >
                {choice === 'progress'
                  ? m.library_vndb_progress_title()
                  : choice === 'state'
                    ? m.library_vndb_action_state()
                    : choice === 'skip'
                      ? m.library_vndb_action_skip()
                      : m.library_vndb_action_retain()}
              </ImportAction>
            ))}
          </div>
        </fieldset>
        {(action === 'state' || action === 'progress') && !notMappable ? (
          <div className="space-y-3">
            {row.target ? (
              <div className="min-w-0 space-y-2">
                {displayedTarget && displayedTarget !== row.target.targetId ? (
                  <ImportTarget target={row.target.targetId} candidate />
                ) : null}
                <ImportAction
                  type="button"
                  variant="outline"
                  disabled={busy}
                  aria-pressed={nativeChosen}
                  onClick={() => {
                    setTarget(null);
                    setNativeChosen(true);
                    setStateId('');
                    setReplace(false);
                  }}
                >
                  {row.match.status === 'matched' ? m.library_vndb_use_match() : m.library_vndb_use_reviewed_target()}
                </ImportAction>
              </div>
            ) : null}
            <VndbTargetSearch
              disabled={busy}
              value={target}
              onChange={(next) => {
                setTarget(next);
                setNativeChosen(false);
                setStateId('');
                setReplace(false);
              }}
            />
            {targetId && action === 'state' ? (
              <Field>
                <FieldLabel id={`${id}-state-label`} htmlFor={`${id}-state`} className="items-center">
                  {m.library_vndb_state_label()}
                </FieldLabel>
                <Select<string, false>
                  items={stateOptions}
                  disabled={busy || loading || states.length === 0}
                  value={stateId || null}
                  onValueChange={(value) => setStateId(value ?? '')}
                >
                  <SelectTrigger id={`${id}-state`} aria-labelledby={`${id}-state-label`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {stateOptions.map(({ value, label, ...itemProps }) => (
                        <SelectItem key={value ?? ''} value={value} {...itemProps}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {loading ? <p role="status">{m.library_vndb_states_loading()}</p> : null}
                {!loading && states.length === 0 ? <p role="status">{m.library_vndb_states_unavailable()}</p> : null}
              </Field>
            ) : null}
            {row.suggestedRole ? <p>{m.library_vndb_role_is_only_suggestion({ role: row.suggestedRole })}</p> : null}
            {baseline ? (
              <p>{m.library_bangumi_current({ state: baseline.state, revision: baseline.revision })}</p>
            ) : null}
            {baseline && action === 'state' ? (
              <ImportCheck
                id={`${id}-replace`}
                checked={replace}
                disabled={busy}
                label={m.library_bangumi_replace()}
                onToggle={setReplace}
              />
            ) : null}
          </div>
        ) : null}
        {action === 'progress' ? (
          <VndbProgressReview row={row} targetId={displayedTarget} busy={busy} onReview={onReview} />
        ) : null}
        {notMappable ? <p>{m.library_vndb_unmappable_help()}</p> : null}
        {action !== 'progress' ? (
          <ImportAction
            type="button"
            disabled={busy || (action === 'state' && (!targetId || !stateId || loading))}
            onClick={save}
          >
            {m.library_bangumi_save_review()}
          </ImportAction>
        ) : null}
      </ImportChoice>
      {row.kind === 'vn' ? (
        <VndbScoreReview
          row={row}
          busy={busy}
          {...(scoreNotice ? { scoreNotice } : {})}
          targetId={displayedTarget}
          onReview={onReview}
        />
      ) : null}
      <ImportDetails>
        {row.identifier ? <p>{m.library_vndb_identifier({ value: row.identifier.value })}</p> : null}
        {row.match.candidates.length ? (
          <p>{m.library_vndb_candidates({ ids: row.match.candidates.join(', ') })}</p>
        ) : null}
        {displayedTarget ? <p>{m.library_vndb_target_id({ id: displayedTarget })}</p> : null}
        <VndbEvidence row={row} />
      </ImportDetails>
    </article>
  );
}
