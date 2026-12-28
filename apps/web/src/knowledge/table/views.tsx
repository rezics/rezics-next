import { NotebookPen } from 'lucide-react';
import { RecordCheck, type Selection } from './batch';
import { noteKind } from './note-review';
import { ChoiceField } from '@rezics/ui/choice-field';
import { knowledgeActionLink } from '../workspace';
import { m } from '../../paraglide/messages.js';
import { answerLabel, optionLabel, propertyLabel } from './labels';
import { groupValue } from './totals';
import { stages, withAnswer, type Property, type Study, type View } from './records';
import type { TableCopy } from './copy';

type Actions = {
  copy: TableCopy;
  selected: Selection;
  select: (next: Selection) => void;
  edit: (row: Study) => void;
  move: (row: Study) => void;
};

export function StudyTitle({ row }: { row: Study }) {
  return (
    <span className="min-w-0">
      <span className="text-xs font-normal whitespace-nowrap text-muted-foreground">#{row.id}</span>{' '}
      <bdi>{row.title}</bdi>
    </span>
  );
}

export function StudyViews({
  rows,
  matches,
  view,
  properties,
  ...actions
}: Actions & { rows: Study[]; matches: Study[]; view: View; properties: Property[] }) {
  const { copy, edit, move } = actions;
  function identity(row: Study) {
    return (
      <div className="flex items-start">
        <RecordCheck row={row} selected={actions.selected} change={actions.select} />
        <div className="min-w-0">
          <button
            type="button"
            className={`${knowledgeActionLink} text-start font-medium no-underline hover:underline`}
            data-study={row.id}
            onClick={() => edit(row)}
          >
            <StudyTitle row={row} />
          </button>
          {row.reference && (
            <p className="flex items-center gap-1 text-xs font-medium">
              <NotebookPen aria-hidden className="size-3.5" />
              {noteKind(row.reference)}
            </p>
          )}
          {row.source && (
            <p dir="auto" className="text-sm font-normal text-muted-foreground">
              {row.source}
            </p>
          )}
        </div>
      </div>
    );
  }
  const status = (row: Study) => (
    <ChoiceField
      wrap
      aria-label={`${copy.status} #${row.id} · ${row.title}`}
      value={row.status}
      items={stages.map((value) => ({ value, label: copy[value] }))}
      onValueChange={(status) => {
        if (row.status !== status) move({ ...row, status });
      }}
    />
  );
  const groupBy = properties.find((p) => p.key === view.group);
  const choice = groupBy?.type === 'choice' ? groupBy : undefined;
  const answers = (row: Study) => {
    const fields = properties.filter((p) => !(view.board && p === choice) && row.answers?.[p.key] !== undefined);
    if (!fields.length) return null;
    return (
      <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {fields.map((field) => (
          <div className="min-w-0" key={field.key}>
            <dt className="inline text-muted-foreground">
              <bdi>{propertyLabel(field.name, copy)}</bdi> ·{' '}
            </dt>
            <dd className="inline font-medium">
              <bdi>{answerLabel(field, row.answers?.[field.key])}</bdi>
            </dd>
          </div>
        ))}
      </dl>
    );
  };
  if (view.board) {
    const groups = choice
      ? [
          ...choice.options.map((value) => ({ value, label: optionLabel(choice, value) })),
          { value: '', label: m.subject_value_none() },
        ]
      : stages.map((value) => ({ value, label: copy[value] }));
    return (
      <div className="grid min-w-0 gap-5 @2xl:grid-cols-3">
        {groups.map(({ value, label }) => {
          const group = rows.filter((row) => groupValue(row, choice) === value);
          const total = matches.filter((row) => groupValue(row, choice) === value).length;
          return (
            <section key={value} className="min-w-0 space-y-2">
              <h2 className="flex items-center justify-between gap-2 border-b border-border pb-2 font-semibold">
                <bdi>{label}</bdi>
                <span className="shrink-0 text-sm font-normal tabular-nums text-muted-foreground">
                  {group.length}
                  {matches.length > rows.length && ` / ${total}`}
                </span>
              </h2>
              {group.map((row) => (
                <article
                  key={row.id}
                  className={`scroll-mt-32 scroll-mb-32 space-y-2 rounded-xl border p-3 text-sm ${actions.selected.has(row.id) ? 'border-primary bg-muted' : 'border-border bg-card'}`}
                >
                  <div>{identity(row)}</div>
                  {row.finding && (
                    <p dir="auto" className="line-clamp-3 whitespace-pre-wrap">
                      {row.finding}
                    </p>
                  )}
                  {answers(row)}
                  <div className="grid grid-cols-[1fr_minmax(7rem,46%)] items-center gap-2">
                    <div className="text-muted-foreground">
                      {copy.year} {row.year ?? '—'}
                      {choice && <div className="text-foreground">{copy[row.status]}</div>}
                    </div>
                    {choice ? (
                      <ChoiceField
                        wrap
                        aria-label={`${propertyLabel(choice.name, copy)} #${row.id} · ${row.title}`}
                        items={groups}
                        value={value}
                        onValueChange={(next) => {
                          if (next !== value) move({ ...row, answers: withAnswer(row.answers, choice.key, next) });
                        }}
                      />
                    ) : (
                      status(row)
                    )}
                  </div>
                </article>
              ))}
            </section>
          );
        })}
      </div>
    );
  }
  return (
    <table className="block w-full table-fixed text-start text-sm @2xl:table">
      <thead className="sr-only @2xl:not-sr-only">
        <tr className="text-muted-foreground [&_th]:py-2 [&_th]:text-start [&_th]:font-medium">
          <th scope="col" className="w-[34%] ps-11">
            {copy.title} · {copy.source}
          </th>
          <th scope="col" className="w-[10%]">
            {copy.year}
          </th>
          <th scope="col">
            {copy.finding}
            {properties.length > 0 && ` · ${copy.properties}`}
          </th>
          <th scope="col" className="w-[22%]">
            {copy.status}
          </th>
        </tr>
      </thead>
      <tbody className="block @2xl:table-row-group">
        {rows.map((row) => (
          <tr
            key={row.id}
            className={`grid min-w-0 grid-cols-[1fr_minmax(8rem,44%)] items-center gap-2 border-t border-border py-3 @2xl:table-row [&>*]:min-w-0 @2xl:[&>*]:py-2 ${actions.selected.has(row.id) ? 'bg-muted' : ''}`}
          >
            <th scope="row" className="col-span-2 text-start @2xl:pe-4">
              {identity(row)}
            </th>
            <td className="row-start-3 text-muted-foreground">
              <span className="@2xl:hidden">{copy.year} </span>
              {row.year ?? '—'}
            </td>
            <td className="col-span-2 @2xl:pe-4">
              <p dir="auto" className="line-clamp-3 whitespace-pre-wrap">
                {row.finding}
              </p>
              {answers(row)}
            </td>
            <td className="row-start-3">{status(row)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
