import { useId } from 'react';
import { Trash2Icon, TriangleAlertIcon } from 'lucide-react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import type { CommunityVisitApplication } from '../../contract/visit';
import { canTrackStatus } from '../../realm-community/discussion-policy-schema';
import { OptionEditor, OptionSummary, PolicyInput, Toggle, optionNames, optionProblem, ruleOptions } from './options';
import {
  fieldIssue,
  optionIssue,
  policyText,
  put,
  reliesOnSubjects,
  removedOptions,
  unavailable,
  type Editing,
  type Field,
  type Subject,
} from './policy';

function problem(field: Field, fields: Field[], names: ReturnType<typeof optionNames>, saved: Field | undefined) {
  const issue = fieldIssue(field, fields);
  if (issue === 'required') return m.rfm_open_choice();
  if (issue === 'unavailable') {
    const reselect = field.options.some(
      (value) => unavailable(value) && !saved?.options.some((item) => item.id === value.id),
    );
    return reselect ? m.rfm_reselect_help() : m.rfm_hidden_help();
  }
  return optionProblem(issue, names);
}

function summary(field: Field) {
  return [
    ...(field.status ? [m.rfm_status_summary()] : []),
    field.source === 'approval' ? m.rfm_approval() : field.required ? m.rfm_required() : m.rfm_optional(),
    field.maximum > field.options.length
      ? m.rfm_maximum() + ' ' + field.maximum
      : m.rfm_limit({ maximum: field.maximum, total: field.options.length }),
  ].join(' · ');
}

function SubjectWarning({ field }: { field: Field }) {
  if (!reliesOnSubjects(field)) return null;
  return (
    <p role="status" className="flex max-w-prose items-start gap-2 text-sm sm:col-span-2">
      <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      {m.rfm_subject_fallback()}
    </p>
  );
}

function count(fields: Field[]) {
  return fields.reduce((n, field) => n + field.options.length, 0);
}

function editButton(name: string, id: string, click: () => void) {
  return (
    <Button
      type="button"
      variant="outline"
      className="ui-control-sm"
      data-field-opener={id}
      aria-label={m.rfm_edit_named({ name })}
      onClick={click}
    >
      {m.rfm_edit()}
    </Button>
  );
}

function removeButton(name: string, click: () => void, compact = false) {
  return (
    <Button
      type="button"
      variant="ghost"
      className={
        compact
          ? 'ui-control-sm min-w-11 text-muted-foreground hover:text-destructive'
          : 'ui-control-sm text-destructive'
      }
      title={m.rfm_remove_named({ name })}
      aria-label={m.rfm_remove_named({ name })}
      onClick={click}
    >
      {compact ? <Trash2Icon aria-hidden /> : m.rfm_remove_named({ name })}
    </Button>
  );
}

export function FieldList({
  before,
  fields,
  subjects,
  edit,
}: {
  before: Field[];
  fields: Field[];
  subjects: Subject[];
  edit: (field?: Field) => void;
}) {
  const names = optionNames(subjects, before);
  const total = count(fields);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {fields.length ? m.rfm_usage({ fields: fields.length, options: total }) : m.rfm_empty()}
        </p>
        <Button
          type="button"
          variant={fields.length ? 'outline' : 'default'}
          className="ui-control"
          data-field-opener="new"
          disabled={fields.length >= 8 || total >= 64}
          onClick={() => edit()}
        >
          {m.rfm_add_field()}
        </Button>
      </div>
      <ul className="space-y-1">
        {fields.map((field) => {
          const issue = problem(
            field,
            fields,
            names,
            before.find((item) => item.id === field.id),
          );
          return (
            <ListRow key={field.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
              <div className="min-w-0 flex-1 basis-48">
                <h3 className="font-medium">
                  <bdi>{field.name}</bdi>
                </h3>
                <p className="text-sm text-muted-foreground">{summary(field)}</p>
                {issue && <p className="text-sm text-destructive wrap-anywhere">{issue}</p>}
              </div>
              {editButton(field.name, field.id, () => edit(field))}
            </ListRow>
          );
        })}
      </ul>
    </>
  );
}

// Reparenting or lowering the maximum can invalidate a rule on another field.
function affectedRule(field: Field, fields: Field[], names: ReturnType<typeof optionNames>) {
  for (const owner of fields) {
    if (owner.id === field.id) continue;
    for (const option of owner.options) {
      const issue = optionIssue(owner, option, fields);
      if (issue && issue !== 'dependency' && issue.field === field)
        return optionProblem(issue, (choice) => owner.name + ' · ' + names(choice));
    }
  }
  return null;
}

function reducesLimit(saved: Field | undefined, field: Field) {
  if (!saved || field.maximum >= saved.maximum) return false;
  const retained = new Set(field.options.map((item) => item.id));
  return saved.options.filter((item) => retained.has(item.id)).length > field.maximum;
}

type FieldProps = {
  before: Field[];
  editing: Editing;
  fields: Field[];
  subjects: Subject[];
  active: boolean;
  coverSrc: CommunityVisitApplication['coverSrc'];
  update: (editing: Editing, subject?: Subject) => void;
  finish: (field?: Field) => void;
  remove: () => void;
};

export function FieldEditor({
  editing,
  fields,
  before,
  subjects,
  active,
  coverSrc,
  update,
  finish,
  remove,
}: FieldProps) {
  const input = useId();
  const { field, option, original } = editing;
  const saved = before.find((item) => item.id === field.id);
  const all = put(fields, field);
  const names = optionNames(subjects, before);
  const others = ruleOptions(field, all, names);
  const total = count(all);
  const approval = field.source === 'approval';
  const name = policyText(field.name, 'name');
  const duplicate = fields.some((other) => other.id !== field.id && other.name === name.value);
  const change = (next: Partial<Field>) => update({ ...editing, field: { ...field, ...next } });

  if (option) {
    const back = { ...editing };
    delete back.option;
    return (
      <OptionEditor
        active={active}
        names={names}
        value={option}
        field={field}
        fields={all}
        subjects={subjects}
        coverSrc={coverSrc}
        onChange={(value, subject) => update({ ...editing, option: value }, subject)}
        cancel={() => update(back)}
        apply={(value) => update({ ...back, field: { ...field, options: put(field.options, value) } })}
      />
    );
  }

  const issue = problem(field, all, names, saved);
  const statusField = fields.find((item) => item.id !== field.id && item.status);
  const statusIssue = statusField
    ? m.rfm_status_used({ name: statusField.name })
    : !canTrackStatus(field)
      ? m.rfm_status_requirements()
      : null;
  const statusHelp = statusIssue ?? (field.status ? m.rfm_status_help() : null);
  const warnLimit = reducesLimit(saved, field);
  const affected = affectedRule(field, all, names);
  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.valid && !duplicate && field.options.length) finish({ ...field, name: name.value });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid content-start gap-1.5">
          <PolicyInput label={m.rfm_name()} text={name} onChange={(name) => change({ name })} />
          {duplicate && (
            <p role="alert" className="text-sm text-destructive">
              {m.rfm_duplicate()}
            </p>
          )}
        </div>
        {original || field.options.length ? (
          <div className="grid content-start gap-1.5 text-sm">
            <span className="font-medium">{m.rfm_source()}</span>
            {approval ? m.rfm_approval() : m.rfm_assignment()}
          </div>
        ) : (
          <ChoiceField
            label={m.rfm_source()}
            disabled={field.status}
            value={field.source}
            items={[
              { value: 'assignment', label: m.rfm_assignment() },
              { value: 'approval', label: m.rfm_approval() },
            ]}
            onValueChange={(value) =>
              change({ source: value === 'approval' ? 'approval' : 'assignment', required: false })
            }
          />
        )}
        <ChoiceField
          label={m.rfm_maximum()}
          disabled={field.status}
          aria-describedby={affected || warnLimit ? input + '-limit' : undefined}
          value={String(field.maximum)}
          items={Array.from({ length: 8 }, (_, index) => ({ value: String(index + 1), label: index + 1 }))}
          onValueChange={(value) => change({ maximum: Number(value) })}
        />
        {approval ? (
          <p className="self-center text-sm text-muted-foreground">{m.rfm_approval_help()}</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-x-5 self-end">
              <Toggle checked={field.required} disabled={field.status} onChange={(required) => change({ required })}>
                {m.rfm_required()}
              </Toggle>
              <Toggle
                checked={!!field.status}
                disabled={!!statusIssue}
                describedBy={statusHelp ? input + '-status' : undefined}
                onChange={(checked) => {
                  const next = { ...field };
                  if (checked) next.status = true;
                  else delete next.status;
                  update({ ...editing, field: next });
                }}
              >
                {m.rfm_status()}
              </Toggle>
            </div>
            {statusHelp && (
              <p id={input + '-status'} className="text-sm text-muted-foreground wrap-anywhere sm:col-span-2">
                {statusHelp}
              </p>
            )}
          </>
        )}
        {!issue && <SubjectWarning field={field} />}
        {affected ? (
          <p id={input + '-limit'} role="status" className="text-sm text-destructive wrap-anywhere sm:col-span-2">
            {affected}
          </p>
        ) : (
          warnLimit && (
            <p id={input + '-limit'} role="status" className="text-sm sm:col-span-2">
              {m.rfm_lower_limit()}
            </p>
          )
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <div>
          <h3 className="font-semibold">
            {m.rfm_options()} · {field.options.length}
          </h3>
          {total >= 64 && (
            <p className="text-sm text-muted-foreground">{m.rfm_usage({ fields: all.length, options: total })}</p>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          data-field-opener="option"
          disabled={total >= 64}
          onClick={() =>
            update({
              ...editing,
              option: {
                id: crypto.randomUUID(),
                managerOnly: approval || !!field.status,
                ...(approval ? {} : { label: '' }),
              },
            })
          }
        >
          {m.rfm_add_option()}
        </Button>
      </div>
      {issue && (
        <p role="status" className="text-sm text-destructive">
          {issue}
        </p>
      )}
      <ul className="space-y-1">
        {field.options.map((value) => (
          <ListRow key={value.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <OptionSummary field={field} value={value} names={names} other={others} />
            <div className="flex flex-wrap gap-1">
              {(!unavailable(value) || !saved?.options.some((item) => item.id === value.id)) &&
                editButton(names(value), value.id, () => update({ ...editing, option: value }))}
              {removeButton(
                names(value),
                () => change({ options: field.options.filter((item) => item.id !== value.id) }),
                !unavailable(value),
              )}
            </div>
          </ListRow>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="ui-control" disabled={!name.valid || duplicate || !field.options.length}>
          {m.rfm_done()}
        </Button>
        <Button type="button" variant="outline" className="ui-control" onClick={() => finish()}>
          {m.action_cancel()}
        </Button>
        {original && <div className="ms-auto">{removeButton(original.name, remove)}</div>}
      </div>
    </form>
  );
}

export function PolicyReview({ before, fields, subjects }: { before: Field[]; fields: Field[]; subjects: Subject[] }) {
  const names = optionNames(subjects, before);
  const removed = removedOptions(before, fields);
  const removedStatus = before.find((item) => item.status && !fields.some((field) => field.id === item.id));
  return (
    <div className="space-y-4">
      {removed.length > 0 && (
        <div className="space-y-2">
          <p className="font-medium text-destructive">{m.rfm_remove_warning()}</p>
          {removedStatus && (
            <p className="text-sm">
              <bdi>{removedStatus.name}</bdi> · {m.rfm_status_off()}
            </p>
          )}
          <ul className="list-disc space-y-1 ps-5 text-sm">
            {removed.map(({ field, value }) => (
              <li key={value.id}>
                <bdi>{field.name}</bdi> · <bdi>{names(value)}</bdi>
              </li>
            ))}
          </ul>
        </div>
      )}
      {fields.map((field) => {
        const others = ruleOptions(field, fields, names);
        const previous = before.find((item) => item.id === field.id);
        if (JSON.stringify(previous) === JSON.stringify(field)) return null;
        return (
          <section key={field.id} className="space-y-1 border-t pt-3">
            <h3 className="font-semibold">
              {previous && previous.name !== field.name && (
                <>
                  <bdi>{previous.name}</bdi> →{' '}
                </>
              )}
              <bdi>{field.name}</bdi>
            </h3>
            <p className="text-sm text-muted-foreground">{summary(field)}</p>
            {field.status && !previous?.status && <p className="text-sm">{m.rfm_status_help()}</p>}
            {previous?.status && !field.status && <p className="text-sm">{m.rfm_status_off()}</p>}
            <SubjectWarning field={field} />
            {reducesLimit(previous, field) && <p className="text-sm">{m.rfm_lower_limit()}</p>}
            <ul className="grid gap-x-4 gap-y-2 pt-1 sm:grid-cols-2">
              {field.options.map((value) => (
                <li key={value.id}>
                  <OptionSummary
                    field={field}
                    value={value}
                    names={names}
                    other={others}
                    reviewFrom={previous ?? null}
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
