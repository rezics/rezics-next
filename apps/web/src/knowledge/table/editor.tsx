import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Trash2 } from 'lucide-react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../paraglide/messages.js';
import { useAuthoringDeparture } from '../../threads/authoring-departure';
import { knowledgeControl } from '../workspace';
import type { TableCopy } from './copy';
import { RowNote } from './note-dialog';
import { AnswerFields } from './answers';
import { lengths, stages, type Study, type Property } from './records';

export function useTableDeparture(dirty: boolean, copy: TableCopy) {
  useAuthoringDeparture(
    dirty,
    false,
    String(dirty),
    undefined,
    undefined,
    undefined,
    { title: copy.leave, unsaved: copy.lose, pending: copy.lose },
    ({ pathname, search }) => JSON.stringify([pathname, search]),
  );
}

export function RecordEditor({
  copy,
  initial,
  rows,
  properties,
  creating,
  cancel,
  apply,
  remove,
}: {
  copy: TableCopy;
  initial: Study;
  rows: Study[];
  properties: Property[];
  creating: boolean;
  cancel: () => void;
  apply: (row: Study) => void;
  remove: () => void;
}) {
  const [row, setRow] = useState(initial);
  const [year, setYear] = useState(initial.year?.toString() ?? '');
  const [deleting, setDeleting] = useState(false);
  const title = useRef<HTMLInputElement>(null);
  const dirty =
    properties.some(({ key }) => row.answers?.[key] !== initial.answers?.[key]) ||
    row.reference !== initial.reference ||
    row.title !== initial.title ||
    row.source !== initial.source ||
    row.finding !== initial.finding ||
    row.status !== initial.status ||
    year !== (initial.year?.toString() ?? '');
  useTableDeparture(dirty, copy);
  useLayoutEffect(() => {
    title.current?.focus();
  }, []);
  const heading = creating ? copy.add : copy.edit;
  const confirm = useRef<HTMLButtonElement>(null);
  const deletion = useRef<HTMLButtonElement>(null);
  function toggleDelete(open: boolean) {
    setDeleting(open);
    requestAnimationFrame(() => (open ? confirm : deletion).current?.focus());
  }
  return (
    <form
      autoComplete="off"
      className="max-w-2xl space-y-4 text-sm [&_label]:grid [&_label]:gap-1.5 [&_label]:font-medium"
      onSubmit={(event) => {
        event.preventDefault();
        if (dirty && !deleting && row.title.trim()) apply({ ...row, year: year ? Number(year) : null });
      }}
    >
      <h2 className="text-xl font-semibold">
        {heading} · #{initial.id}
        {dirty && (
          <span role="status" className="ms-2 text-sm font-normal text-muted-foreground">
            {copy.unsaved}
          </span>
        )}
      </h2>
      <RecordFields title={title} {...{ row, setRow, year, setYear, properties, copy }}>
        <RowNote row={row} rows={rows} copy={copy} change={(reference) => setRow({ ...row, reference })} />
      </RecordFields>
      {deleting ? (
        <div className="space-y-2">
          <p role="alert">
            {copy.remove} · #{initial.id} · <bdi>{initial.title}</bdi>
            {initial.source && (
              <>
                {' '}
                · <bdi>{initial.source}</bdi>
              </>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className={knowledgeControl}
              ref={confirm}
              onClick={() => toggleDelete(false)}
            >
              {m.editor_cancel()}
            </Button>
            <Button type="button" variant="destructive" className={knowledgeControl} onClick={remove}>
              {copy.remove}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" className={knowledgeControl} disabled={!dirty || !row.title.trim()}>
            {creating ? copy.add : m.editor_apply()}
          </Button>
          <Button type="button" variant="outline" className={knowledgeControl} onClick={cancel}>
            {dirty ? copy.discard : m.editor_cancel()}
          </Button>
          {!creating && (
            <Button
              type="button"
              variant="ghost"
              className={`${knowledgeControl} ms-auto`}
              ref={deletion}
              onClick={() => toggleDelete(true)}
            >
              <Trash2 aria-hidden />
              {copy.remove}
            </Button>
          )}
        </div>
      )}
    </form>
  );
}

export function RecordFields({
  row,
  setRow,
  year,
  setYear,
  properties,
  copy,
  title,
  children,
}: {
  row: Study;
  setRow: (row: Study) => void;
  year: string;
  setYear: (year: string) => void;
  properties: Property[];
  copy: TableCopy;
  title?: Ref<HTMLInputElement>;
  children?: ReactNode;
}) {
  return (
    <>
      <label>
        {copy.title}
        <Input
          ref={title}
          className="ui-control"
          dir="auto"
          value={row.title}
          required
          pattern={String.raw`.*\S.*`}
          maxLength={lengths.title}
          onChange={(event) => setRow({ ...row, title: event.target.value })}
        />
      </label>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-[1_1_15rem]">
          {copy.source}
          <Input
            className="ui-control"
            dir="auto"
            value={row.source}
            maxLength={lengths.source}
            onChange={(event) => setRow({ ...row, source: event.target.value })}
          />
        </label>
        {children}
      </div>
      <div className="grid grid-cols-[minmax(5rem,1fr)_minmax(0,2fr)] items-end gap-3">
        <label>
          {copy.year}
          <Input
            className="ui-control"
            placeholder="1–9999"
            inputMode="numeric"
            pattern="[1-9][0-9]{0,3}"
            maxLength={4}
            value={year}
            onChange={(event) => setYear(event.target.value)}
          />
        </label>
        <ChoiceField
          wrap
          label={copy.status}
          items={stages.map((value) => ({ value, label: copy[value] }))}
          value={row.status}
          onValueChange={(status) => setRow({ ...row, status })}
        />
      </div>
      <label>
        {copy.finding}
        <Textarea
          dir="auto"
          rows={5}
          className="min-h-28 max-h-60 text-base"
          maxLength={lengths.finding}
          value={row.finding}
          onChange={(event) => setRow({ ...row, finding: event.target.value })}
        />
      </label>
      {!!properties.length && (
        <div className="grid gap-3 @lg:grid-cols-2 items-end">
          <AnswerFields
            properties={properties}
            values={row.answers}
            copy={copy}
            change={(answers) => setRow({ ...row, answers })}
          />
        </div>
      )}
    </>
  );
}
