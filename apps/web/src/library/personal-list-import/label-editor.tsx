import { useId, useState } from 'react';
import { Input } from '@rezics/ui/shadcn/input';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { ImportAction, ImportCheck } from '../../features/import-review/controls';
import { m } from '../../paraglide/messages.js';
import { ExistingLabelPicker } from '../existing-label-picker';
import type { LibraryLabelSummary } from '../subject-labels';
import type { VndbRow } from './contract';
import { labelSources, type LabelReview } from './label-review';
import { ImportTarget } from './presentation';

type Choice = { label: LibraryLabelSummary | null } | { name: string };
export function VndbLabelEditor({
  rows,
  visible,
  onReview,
}: {
  rows: VndbRow[];
  visible: VndbRow[];
  onReview: (review: LabelReview) => void;
}) {
  const id = useId();
  const [selected, setSelected] = useState<string[]>([]);
  const [choices, setChoices] = useState(new Map<string, Choice>());
  // A replacement row review is a new choice, even for the same source ordinal.
  const picked = rows.filter(
    (row) => row.decision && selected.includes(row.decision.reviewId) && labelSources(row).length,
  );
  const candidates = [
    ...picked.filter((row) => !visible.some((current) => current.ordinal === row.ordinal)),
    ...visible.filter((row) => labelSources(row).length),
  ];
  const sources = [...new Set(picked.flatMap(labelSources))];
  const active = sources.filter((source) => choices.has(source));
  const mappings: LabelReview['mappings'] = [];
  for (const source of active) {
    const choice = choices.get(source)!;
    if ('name' in choice) {
      if (choice.name.trim()) mappings.push({ source, target: { name: choice.name } });
    } else if (choice.label)
      mappings.push({ source, target: { labelId: choice.label.id, revision: choice.label.revision } });
  }
  function update(source: string, choice: Choice | null) {
    const next = new Map(choices);
    if (choice) next.set(source, choice);
    else next.delete(source);
    setChoices(next);
  }
  function toggle(row: VndbRow, checked: boolean) {
    const next = checked ? [...picked, row] : picked.filter((value) => value.ordinal !== row.ordinal);
    setSelected(next.map((value) => value.decision!.reviewId));
    const remaining = new Set(next.flatMap(labelSources));
    setChoices(new Map([...choices].filter(([source]) => remaining.has(source))));
  }
  return (
    <div className="min-w-0 space-y-4">
      {!candidates.length ? <p className="text-sm">{m.library_vndb_label_match()}</p> : null}
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {candidates.map((row) => {
          const checked = picked.some((value) => value.ordinal === row.ordinal);
          return (
            <div key={row.ordinal} className="min-w-0 space-y-2">
              <ImportCheck
                id={id + '-row-' + row.ordinal}
                checked={checked}
                disabled={
                  !checked &&
                  (picked.length >= 8 || picked.some((value) => value.decision?.targetId === row.decision?.targetId))
                }
                label={
                  m.library_mal_label_select({ index: row.ordinal + 1 }) +
                  ' · ' +
                  (row.title || m.library_vndb_untitled())
                }
                onToggle={(value) => toggle(row, value)}
              />
              <ImportTarget target={row.decision?.targetId} />
            </div>
          );
        })}
      </div>
      {sources.length ? (
        <>
          <p className="text-sm">{m.library_mal_label_help()}</p>
          <p role="status">{m.library_bangumi_label_selection_count({ selected: active.length, maximum: 8 })}</p>
          {sources.map((source, index) => {
            const choice = choices.get(source);
            const input = id + '-name-' + index;
            return (
              <div key={source} className="min-w-0 space-y-3 border-t pt-3">
                <ImportCheck
                  id={id + '-source-' + index}
                  checked={!!choice}
                  disabled={!choice && active.length >= 8}
                  label={source}
                  onToggle={(checked) => update(source, checked ? { label: null } : null)}
                />
                {choice ? (
                  <div className="min-w-0 space-y-3 ps-6">
                    <div className="flex flex-wrap gap-2">
                      <ImportAction
                        type="button"
                        variant={'label' in choice ? 'secondary' : 'outline'}
                        aria-pressed={'label' in choice}
                        onClick={() => {
                          if (!('label' in choice)) update(source, { label: null });
                        }}
                      >
                        {m.library_mal_label_existing()}
                      </ImportAction>
                      <ImportAction
                        type="button"
                        variant={'name' in choice ? 'secondary' : 'outline'}
                        aria-pressed={'name' in choice}
                        onClick={() => {
                          if (!('name' in choice)) update(source, { name: source });
                        }}
                      >
                        {m.library_mal_label_new()}
                      </ImportAction>
                    </div>
                    {'label' in choice ? (
                      <ExistingLabelPicker
                        selectedId={choice.label?.id ?? ''}
                        selectedLabel={choice.label}
                        onChange={(label) => update(source, { label })}
                      />
                    ) : (
                      <Field>
                        <FieldLabel htmlFor={input}>{m.library_mal_label_name()}</FieldLabel>
                        <Input
                          id={input}
                          maxLength={200}
                          value={choice.name}
                          onChange={(e) => update(source, { name: e.target.value })}
                        />
                      </Field>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
          <ImportAction
            type="button"
            disabled={!active.length || mappings.length !== active.length}
            onClick={() =>
              onReview({
                rows: picked
                  .filter((row) => active.some((source) => row.labels.includes(source)))
                  .map((row) => ({ ordinal: row.ordinal, reviewId: row.decision!.reviewId })),
                mappings,
              })
            }
          >
            {m.library_bangumi_label_review_mapping()}
          </ImportAction>
        </>
      ) : null}
    </div>
  );
}
