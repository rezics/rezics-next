import { useId, useState } from 'react';
import { ImportAction, ImportCheck } from '../../features/import-review/controls';
import { m } from '../../paraglide/messages.js';
import { newVndbKey } from './contract';
import type { LabelCommand, LabelPage } from './label-review';
import { ImportLabelReferences, ImportTarget } from './presentation';

function outcome(item: LabelPage['items'][number]) {
  if (item.status === 'applied') return m.library_bangumi_label_outcome_assigned();
  if (item.status === 'already_present' || item.result?.reason === 'already-present')
    return m.library_bangumi_label_outcome_unchanged();
  if (item.status === 'stale') return m.library_bangumi_label_outcome_stale();
  if (item.status === 'unsupported') return m.library_bangumi_result_unsupported();
  if (item.result?.reason === 'assignment-capacity') return m.library_bangumi_label_outcome_capacity();
  if (item.result?.reason === 'name-occupied') return m.library_anilist_labels_collision();
  if (item.result?.retryable) return m.library_bangumi_result_failed();
  if (item.status === 'refused') return m.library_bangumi_label_conflict_help();
  return m.library_bangumi_label_item_ready();
}

export function VndbLabelItems({
  page,
  names,
  after,
  onCommand,
  onEdit,
}: {
  page: LabelPage;
  names: Record<string, string>;
  after: number;
  onCommand: (command: LabelCommand) => void;
  onEdit: () => void;
}) {
  const id = useId();
  const [selected, setSelected] = useState<number[]>([]);
  const [stop, setStop] = useState(false);
  const cancelled = page.state === 'cancelled';
  const { previewId, next } = page;
  return (
    <div className="min-w-0 space-y-3">
      <p className="font-semibold">
        {m.library_import_row_range({ first: after + 2, last: after + 1 + page.items.length, total: page.total })}
      </p>
      {cancelled ? (
        <p>{m.library_consolidation_cancelled()}</p>
      ) : (
        <p className="text-sm">{m.library_import_page_confirm_local()}</p>
      )}
      <ul className="divide-y">
        {page.items.map((item) => {
          const mapping = page.mappings[item.mapping]!;
          const { target, source } = mapping;
          const name = 'name' in target ? target.name : names[target.labelId];
          const available =
            !cancelled && !!item.subjectId && !!name && (item.status === 'ready' || item.result?.retryable === true);
          const description =
            source +
            ' → ' +
            ('name' in target
              ? m.library_bangumi_label_review_new({ name: target.name })
              : (name ?? m.library_bangumi_label_outcome_stale()));
          return (
            <li key={item.item} className="grid min-w-0 gap-2 py-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-2">
                <ImportCheck
                  id={id + '-' + item.item}
                  disabled={!available}
                  checked={selected.includes(item.item)}
                  onToggle={(checked) =>
                    setSelected((current) =>
                      checked ? [...current, item.item] : current.filter((value) => value !== item.item),
                    )
                  }
                  label={description}
                />
                <p className="text-sm text-muted-foreground">
                  {!name && item.status === 'ready' ? m.library_bangumi_label_conflict_help() : outcome(item)}
                </p>
                <ImportLabelReferences
                  label={item.result?.label ?? mapping.label}
                  assignment={item.result?.assignment}
                />
              </div>
              {item.subjectId ? (
                <ImportTarget target={item.subjectId} />
              ) : (
                <p>{m.library_bangumi_label_subject_unavailable()}</p>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex min-w-0 flex-wrap gap-2">
        {!cancelled ? (
          <ImportAction
            type="button"
            disabled={!selected.length || stop}
            onClick={() => onCommand({ kind: 'apply', body: { previewId, items: [...selected] } })}
          >
            {m.library_vndb_apply_selection({ count: selected.length })}
          </ImportAction>
        ) : null}
        {after >= 0 ? (
          <ImportAction
            type="button"
            variant="outline"
            onClick={() => onCommand({ kind: 'page', after: Math.max(-1, after - page.limits.page) })}
          >
            {m.library_vndb_previous_page()}
          </ImportAction>
        ) : null}
        {next !== null ? (
          <ImportAction type="button" variant="outline" onClick={() => onCommand({ kind: 'page', after: next })}>
            {m.library_vndb_next_page()}
          </ImportAction>
        ) : null}
        <ImportAction type="button" variant="outline" onClick={() => onCommand({ kind: 'page', after })}>
          {m.library_vndb_refresh_page()}
        </ImportAction>
        {page.state === 'reviewed' ? (
          <ImportAction type="button" variant="outline" onClick={onEdit}>
            {m.library_vndb_label_replace()}
          </ImportAction>
        ) : null}
      </div>
      {!cancelled ? (
        <div className="space-y-2 border-t pt-3">
          <ImportCheck id={id + '-stop'} label={m.library_vndb_label_stop()} checked={stop} onToggle={setStop} />
          {stop ? (
            <ImportAction
              type="button"
              variant="outline"
              onClick={() => onCommand({ kind: 'cancel', key: newVndbKey(), body: { previewId } })}
            >
              {m.library_import_confirm()}
            </ImportAction>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
