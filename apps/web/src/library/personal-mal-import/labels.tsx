import type { LibraryLabelSummary } from '../subject-labels';
import { ExistingLabelPicker } from '../existing-label-picker';
import { ResourceIdentifier } from '../../resource-identifier';
import { ArrowRightIcon } from 'lucide-react';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { ImportDetails } from '../personal-list-import/presentation';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useEffect, useId, useRef, useState } from 'react';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../../paraglide/messages.js';
import type { MalAssignment, MalLabelReview, MalLabelSelection, MalPreviewRow } from './contract';
import { malReviewedLabelStatus, malTagEvidenceLabel } from './meaning';
import { useMalImportPort } from './port';
import { ImportAction } from '../../features/import-review/controls';
import { Input } from '@rezics/ui/shadcn/input';

export type PickedLabel = Pick<LibraryLabelSummary, 'id' | 'name' | 'revision'>;

function pickedLabel(target: MalLabelSelection['target'], picked: readonly PickedLabel[]) {
  if ('name' in target) return null;
  return picked.find((item) => item.id === target.labelId && item.revision === target.revision) ?? null;
}

/** Keep only names attached to the current draft's exact, revisioned label choices. */
export function retainedLabelNames(labels: MalLabelSelection[], picked: readonly PickedLabel[]) {
  const names = new Map<string, PickedLabel>();
  for (const { target } of labels) {
    const name = pickedLabel(target, picked);
    if (name) names.set(name.id, name);
  }
  return [...names.values()];
}

/** Render only the native evidence projection. Never tokenize a display value or XML here. */
export function MalLabelsReview({
  row,
  labels,
  picked = [],
  disabled,
  onChange,
}: {
  row: MalPreviewRow;
  labels: MalLabelSelection[] | undefined;
  picked?: PickedLabel[] | undefined;
  disabled: boolean;
  onChange: (labels: MalLabelSelection[], chosen?: PickedLabel) => void;
}) {
  const evidence = row.tagEvidence;
  const base = useId();
  if (!evidence) return null;
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3 border-t pt-4">
      <legend>{m.library_mal_label_adoption()}</legend>
      <p>{m.library_mal_label_help()}</p>
      <ImportDetails>
        <p>
          {evidence.grammar} · {malTagEvidenceLabel(evidence.kind)}
          {evidence.reason ? ` · ${evidence.reason}` : null}
        </p>
        {evidence.raw !== undefined ? (
          <pre className="h-auto whitespace-pre-wrap [overflow-wrap:anywhere]">{evidence.raw}</pre>
        ) : null}
        <MalLabelReasons review={row.review?.labels} />
      </ImportDetails>
      {evidence.values.map((value) => {
        const selected = labels?.find((s) => s.value === value.index);
        return (
          <div key={value.index} className="space-y-2 border-t pt-2">
            <p className="h-auto [overflow-wrap:anywhere]">
              #{value.index}: {value.value}
            </p>
            <ImportDetails>
              <pre className="h-auto whitespace-pre-wrap [overflow-wrap:anywhere]">{value.raw}</pre>
            </ImportDetails>
            {value.duplicateOf !== null ? <p>{m.library_mal_label_duplicate({ index: value.duplicateOf })}</p> : null}
            <label className="flex items-center gap-2" htmlFor={`${base}-${value.index}`}>
              <input
                id={`${base}-${value.index}`}
                type="checkbox"
                checked={!!selected}
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...(labels ?? []), { value: value.index, target: { name: '' } }]
                      : (labels ?? []).filter((s) => s.value !== value.index),
                  )
                }
              />
              {m.library_mal_label_select({ index: value.index })}
            </label>
            {selected ? (
              <LabelTarget
                selection={selected}
                picked={pickedLabel(selected.target, picked)}
                onChange={(selection, chosen) =>
                  onChange(
                    (labels ?? []).map((s) => (s.value === selection.value ? selection : s)),
                    chosen,
                  )
                }
              />
            ) : null}
          </div>
        );
      })}
      <MalReviewedLabels review={row.review?.labels} picked={picked} />
    </fieldset>
  );
}

function LabelTarget({
  selection,
  picked,
  onChange,
}: {
  selection: MalLabelSelection;
  picked: PickedLabel | null;
  onChange: (s: MalLabelSelection, chosen?: PickedLabel) => void;
}) {
  const id = useId();
  const target = selection.target;
  const targetModeOptions = [
    { value: 'new', label: m.library_mal_label_new() },
    { value: 'existing', label: m.library_mal_label_existing() },
  ];
  return (
    <div className="grid min-w-0 gap-2">
      <Field className="gap-2">
        <FieldLabel id={`${id}-mode-label`} htmlFor={`${id}-mode`}>
          {m.library_mal_label_target()}
        </FieldLabel>
        <Select<string, false>
          items={targetModeOptions}
          value={'name' in target ? 'new' : 'existing'}
          onValueChange={(value) => {
            if (value === 'new' || value === 'existing')
              onChange({ ...selection, target: value === 'new' ? { name: '' } : { labelId: '', revision: 1 } });
          }}
        >
          <SelectTrigger id={`${id}-mode`} aria-labelledby={`${id}-mode-label`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {targetModeOptions.map(({ value, label, ...itemProps }) => (
                <SelectItem key={value ?? ''} value={value} {...itemProps}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      {'name' in target ? (
        <>
          <label htmlFor={`${id}-name`}>{m.library_mal_label_name()}</label>
          <Input
            id={`${id}-name`}
            className="min-w-0"
            value={target.name}
            onChange={(e) => onChange({ ...selection, target: { name: e.target.value } })}
          />
        </>
      ) : (
        <ExistingLabelPicker
          selectedId={target.labelId}
          selectedLabel={picked}
          onChange={(label) =>
            onChange(
              {
                ...selection,
                target: label ? { labelId: label.id, revision: label.revision } : { labelId: '', revision: 1 },
              },
              label ? { id: label.id, name: label.name, revision: label.revision } : undefined,
            )
          }
        />
      )}
    </div>
  );
}

export function MalLabelReasons({ review }: { review: MalLabelReview | undefined }) {
  return review?.selections.map(({ value, reason }) =>
    reason ? (
      <p key={value} className="text-sm">
        {m.library_mal_tags()} #{value} · <code>{reason}</code>
      </p>
    ) : null,
  );
}

export function MalReviewedLabels({
  review,
  picked = [],
}: {
  review: MalLabelReview | undefined;
  picked?: PickedLabel[] | undefined;
}) {
  if (!review?.selections.length) return null;
  const peers = review.selections.flatMap(({ target }) =>
    target && 'labelId' in target && !pickedLabel(target, picked)?.name ? [target.labelId] : [],
  );
  return (
    <ul className="space-y-1 text-sm [overflow-wrap:anywhere]" aria-label={m.library_mal_label_adoption()}>
      {review.selections.map((selection) => (
        <li key={selection.value} className="flex flex-wrap items-center gap-x-2">
          <span>
            #{selection.value}: <bdi>{selection.sourceValue ?? m.library_mal_missing()}</bdi>
          </span>
          {selection.target ? (
            <span className="inline-flex min-w-0 items-center gap-2 font-medium">
              <ArrowRightIcon aria-hidden className="size-3.5 shrink-0" />
              <span className="sr-only">{m.library_mal_label_target()}</span>
              {'name' in selection.target ? (
                <bdi>{selection.target.name}</bdi>
              ) : (
                pickedLabel(selection.target, picked)?.name || (
                  <ResourceIdentifier
                    label={m.library_mal_label_target()}
                    value={selection.target.labelId}
                    peers={peers}
                  />
                )
              )}
            </span>
          ) : null}
          <span className="text-muted-foreground">
            {selection.status === 'duplicate' && selection.reason === 'duplicate-source-value'
              ? m.library_mal_label_repeated()
              : malReviewedLabelStatus(selection.status)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A receipt is an effect acknowledgement. This separate current read never settles delivery uncertainty. */
export function MalCurrentAssignments({ subjectId, disabled = false }: { subjectId: string; disabled?: boolean }) {
  const port = useMalImportPort();
  const [current, setCurrent] = useState<MalAssignment[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const epoch = useRef(0);
  useEffect(() => {
    epoch.current++;
    setCurrent(null);
    setBusy(false);
    setFailed(false);
    return () => {
      epoch.current++;
    };
  }, [port, subjectId]);
  async function read() {
    const request = ++epoch.current;
    setBusy(true);
    setFailed(false);
    try {
      const response = await port.assignments?.(subjectId);
      if (request !== epoch.current) return;
      if (response?.kind === 'assignments') setCurrent(response.assignments);
      else setFailed(true);
    } catch {
      if (request !== epoch.current) return;
      setFailed(true);
    } finally {
      if (request === epoch.current) setBusy(false);
    }
  }
  const missingNames = current?.filter((item) => !item.name).map((item) => item.labelId);
  return (
    <section
      className="h-auto mt-3 space-y-2 border-t pt-3 [overflow-wrap:anywhere]"
      aria-label={m.library_mal_label_current()}
    >
      <h4 className="font-medium">{m.library_mal_label_current()}</h4>
      <ImportAction type="button" variant="outline" disabled={disabled || busy} onClick={() => void read()}>
        {failed ? m.library_import_page_retry() : m.library_anilist_labels_read()}
      </ImportAction>
      {failed ? <p role="status">{m.library_import_page_read_failed()}</p> : null}
      {current === null && !failed ? (
        <p>{m.library_anilist_labels_read_pending()}</p>
      ) : current !== null ? (
        <>
          {!current.length ? <p>{m.library_mal_label_none()}</p> : null}
          <ul>
            {current.map((assignment) => (
              <li key={assignment.id}>
                {assignment.name || (
                  <ResourceIdentifier
                    label={m.library_mal_label_target()}
                    peers={missingNames}
                    value={assignment.labelId}
                  />
                )}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

export function MalRetainedSource({ id }: { id: string }) {
  const port = useMalImportPort();
  const [xml, setXml] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    let active = true;
    if (opened)
      void port.source?.(id).then((result) => {
        if (active && result.kind === 'source') setXml(result.xml);
      });
    return () => {
      active = false;
    };
  }, [port, id, opened]);
  return (
    <details onToggle={(event) => setOpened(event.currentTarget.open)}>
      <LibraryDisclosureSummary className="py-2">{m.library_mal_label_source()}</LibraryDisclosureSummary>
      {xml === null ? (
        <p>{m.library_mal_unavailable()}</p>
      ) : (
        <pre className="h-auto whitespace-pre-wrap [overflow-wrap:anywhere]">{xml}</pre>
      )}
    </details>
  );
}
