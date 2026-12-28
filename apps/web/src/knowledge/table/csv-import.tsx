import { useLayoutEffect, useRef, useState } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { knowledgeControl } from '../workspace';
import type { TableCopy } from './copy';
import { available, destinations, readCsv, resolve, suggest, type Column, type Draft, type Sheet } from './csv';
import { csvCopy } from './csv-copy';
import { mappedKey } from './csv-match';
import { matchCopy } from './csv-match-copy';
import { memoSheetCopy } from './memo-sheet-copy';
import { useNoteAccess } from './note-access';
import { NoteIntake } from './note-intake';
import { intakeCopy } from './intake-copy';
import { MemoSheetPicker } from './memo-sheet-picker';
import { readMemoSheet, type MemoFile, type Survey } from './memo-sheet';
import { CsvReconcile } from './csv-reconcile';
import { CsvReview } from './csv-review';
import { useTableDeparture } from './editor';
import { keys, lengths, type ResearchTable } from './records';

type Props = {
  copy: TableCopy;
  table: ResearchTable;
  cancel: () => void;
  reconcile: (table: ResearchTable, message: string) => void;
  destination: 'account' | 'device' | 'temporary';
  addNotes: (table: ResearchTable, message: string) => void;
  append: (table: ResearchTable, count: number) => void;
};

export function CsvImport(props: Props) {
  const { table, copy, cancel } = props;
  const words = csvCopy[getLocale()];
  const memo = memoSheetCopy[getLocale()];
  const { key, access } = useNoteAccess();
  const intake = intakeCopy[getLocale()];
  const [picking, setPicking] = useState<string>();
  const [file, setFile] = useState<Sheet>();
  const [notes, setNotes] = useState<MemoFile>();
  const [chosen, setChosen] = useState<Survey[]>();
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState<string>();
  const csvPicker = useRef<HTMLInputElement>(null);
  const memoPicker = useRef<HTMLInputElement>(null);
  const csvButton = useRef<HTMLButtonElement>(null);
  const memoButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!reading) (failed === memo.bad ? memoButton : csvButton).current?.focus();
  }, [reading, failed, memo.bad, notes, picking]);
  useTableDeparture(!!file || !!notes, copy);

  async function open(input: HTMLInputElement, format: 'csv' | 'memo') {
    const selected = input.files?.[0];
    input.value = '';
    if (!selected || reading) return;
    setReading(true);
    setFailed(undefined);
    try {
      if (format === 'memo') setNotes(await readMemoSheet(selected));
      else setFile(await readCsv(selected));
    } catch {
      setFailed(format === 'memo' ? memo.bad : words.bad);
    } finally {
      setReading(false);
    }
  }

  if (picking) {
    if (picking !== key || !access?.browse)
      return (
        <section className="space-y-3 text-sm">
          <p role="alert">{m.knowledge_navigation_denied()}</p>
          <Button className={knowledgeControl} onClick={cancel}>
            {m.editor_cancel()}
          </Button>
        </section>
      );
    return <NoteIntake {...props} access={access} browse={access.browse} cancel={() => setPicking(undefined)} />;
  }
  if (file) return <Mapping {...props} file={file} />;
  if (notes && chosen?.length) {
    return (
      <Mapping
        {...props}
        sources={chosen}
        file={{
          name: notes.name,
          header: [m.notes_form_stamp(), ...chosen[0]!.labels],
          rows: chosen.map((row) => [row.heading, ...row.values]),
        }}
        append={(next, count) => props.reconcile(next, m.notes_month_count({ count }))}
        cancel={() => setChosen(undefined)}
      />
    );
  }
  if (notes) return <MemoSheetPicker file={notes} choose={setChosen} cancel={() => setNotes(undefined)} />;
  return (
    <section className="space-y-3 border-t border-border pt-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{words.action}</h2>
        <p>
          {words.room} · {available(table)}
        </p>
      </div>
      {access?.browse && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border pb-4">
          <Button className={knowledgeControl} disabled={reading || !available(table)} onClick={() => setPicking(key)}>
            {intake.action}
          </Button>
          <p className="flex-[1_1_16rem]">{available(table) ? intake.hint : copy.full}</p>
        </div>
      )}
      <div className="grid gap-5 @2xl:grid-cols-2">
        <div className="space-y-2">
          <input
            hidden
            ref={csvPicker}
            aria-label={words.choose}
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => void open(event.currentTarget, 'csv')}
          />
          <Button
            ref={csvButton}
            className={knowledgeControl}
            disabled={reading}
            onClick={() => csvPicker.current?.click()}
          >
            {words.choose}
          </Button>
          <p>{words.hint}</p>
          <p className="text-muted-foreground">{words.limits}</p>
        </div>
        <div className="space-y-2">
          <input
            hidden
            ref={memoPicker}
            aria-label={memo.choose}
            type="file"
            accept=".json,application/json"
            onChange={(event) => void open(event.currentTarget, 'memo')}
          />
          <Button
            ref={memoButton}
            className={knowledgeControl}
            disabled={reading || (!available(table) && !table.rows.length)}
            onClick={() => memoPicker.current?.click()}
          >
            {memo.choose}
          </Button>
          <p>{memo.hint}</p>
          {!available(table) && <p>{table.rows.length ? memo.full : copy.full}</p>}
          <p className="text-muted-foreground">{memo.limits}</p>
        </div>
      </div>
      {failed && (
        <p role="alert" className="text-destructive">
          {failed}
        </p>
      )}
      <Button className={knowledgeControl} variant="ghost" onClick={cancel}>
        {m.editor_cancel()}
      </Button>
    </section>
  );
}

function Mapping({
  table,
  copy,
  cancel,
  append,
  reconcile,
  file,
  sources,
}: Props & { file: Sheet; sources?: Survey[] }) {
  const words = csvCopy[getLocale()];
  const labels = matchCopy[getLocale()];
  const memo = memoSheetCopy[getLocale()];
  const [mode, setMode] = useState<Column['target'] | 'choose'>(sources && table.rows.length ? 'choose' : '');
  const match = mode === 'choose' ? '' : mode;
  const [second, setSecond] = useState<Column['target']>('');
  const [original] = useState(table);
  const properties = table.properties ?? [];
  const [columns, setColumns] = useState<Column[]>(() => {
    const proposed = suggest(file.header, copy, properties);
    return sources
      ? proposed.map(({ name }, index) => ({ name, target: index === 0 && !table.rows.length ? 'title' : '' }))
      : proposed;
  });
  const missingAnswer = !!sources && !columns.slice(1).some((column) => column.target);
  const [drafts, setDrafts] = useState<Draft[]>(() => file.rows.map((cells) => ({ cells, skip: false })));
  const [review, setReview] = useState(false);
  const [page, setPage] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, [review]);

  if (table !== original)
    return (
      <div className="space-y-2">
        <p role="alert">{labels.stale}</p>
        <Button className={knowledgeControl} onClick={cancel}>
          {copy.discard}
        </Button>
      </div>
    );

  const mapping = resolve(columns, properties, copy);
  const targets = destinations(copy, properties);
  const key = mapping && mappedKey(mapping.fields, match, second);
  const identifiers = targets.filter(
    ({ value }) => value === 'source' || properties.some((p) => p.type === 'text' && p.key === value),
  );
  const hasTitle = columns.some(({ target }) => target === 'title');
  const adding = columns.filter(({ target }) => target === 'text' || target === 'count').length;
  const room = properties.length + adding < keys.length;
  const update = (index: number, change: Partial<Column>) =>
    setColumns(columns.map((col, i) => (i === index ? { ...col, ...change } : col)));

  const updateDraft = (index: number, next: Draft) => setDrafts(drafts.map((row, i) => (i === index ? next : row)));
  return (
    <section className="space-y-3 border-t border-border pt-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-20 text-xl font-semibold">
          {review ? m.rw_knowledge_preview() : words.map}
        </h2>
        <p>
          <bdi>{file.name}</bdi> · {copy.records} {drafts.length}
        </p>
      </div>
      {review && mapping && (!match || key) ? (
        key ? (
          <CsvReconcile
            table={table}
            copy={copy}
            sources={sources}
            fields={mapping.fields}
            keyFields={key}
            file={file}
            drafts={drafts}
            update={updateDraft}
            back={() => setReview(false)}
            reconcile={reconcile}
          />
        ) : (
          <CsvReview
            table={table}
            copy={copy}
            sources={sources}
            mapping={mapping}
            drafts={drafts}
            file={file}
            page={page}
            setPage={setPage}
            update={updateDraft}
            back={() => setReview(false)}
            append={append}
          />
        )
      ) : (
        <>
          {!!table.rows.length && (
            <div className={match && identifiers.length > 1 ? 'grid gap-3 @2xl:grid-cols-2' : ''}>
              <div className="grid items-center gap-1 @2xl:grid-cols-[auto_minmax(0,1fr)] @2xl:gap-2">
                <span className="font-medium">{labels.match}</span>
                <ChoiceField<Column['target'] | 'choose'>
                  wrap
                  aria-label={labels.match}
                  items={[
                    ...(mode === 'choose' ? [{ value: 'choose' as const, label: memo.mode, disabled: true }] : []),
                    ...(!sources || available(table) ? [{ value: '' as const, label: labels.append }] : []),
                    ...identifiers.filter((item) => item.value !== second),
                  ]}
                  value={mode}
                  onValueChange={(value) => {
                    setMode(value);
                    if (!value) setSecond('');
                  }}
                />
              </div>
              {match && identifiers.length > 1 && (
                <div className="grid items-center gap-1 @2xl:grid-cols-[auto_minmax(0,1fr)] @2xl:gap-2">
                  <span className="font-medium">{labels.second}</span>
                  <ChoiceField<Column['target']>
                    wrap
                    aria-label={labels.second}
                    items={[{ value: '', label: labels.single }, ...identifiers.filter((item) => item.value !== match)]}
                    value={second}
                    onValueChange={setSecond}
                  />
                </div>
              )}
            </div>
          )}
          {sources && !available(table) && <p>{memo.full}</p>}
          <p>{mode ? labels.guide : sources ? memo.map : words.guide}</p>
          <div className="divide-y divide-border border-y border-border">
            {columns.map(({ target, name }, index) => {
              const custom = target === 'text' || target === 'count';
              const label = `${index + 1} · ${file.header[index] || '—'}`;
              return (
                <div
                  key={index}
                  className="grid items-center gap-2 py-2 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1.4fr)] @2xl:gap-x-6"
                >
                  <bdi className="font-medium">{label}</bdi>
                  <p className="line-clamp-2 whitespace-pre-wrap text-muted-foreground" dir="auto">
                    {drafts
                      .slice(0, 2)
                      .map(
                        ({ cells }, i) =>
                          (sources ? `#${sources[i]!.number} · ` : '') + (cells[index]?.slice(0, 160) || '—'),
                      )
                      .join(' · ')}
                  </p>
                  <ChoiceField<Column['target']>
                    wrap
                    aria-label={label}
                    value={target}
                    items={[
                      { value: '', label: m.subject_compare_need_skip() },
                      ...targets.map((item) => ({
                        ...item,
                        disabled: columns.some((col, i) => i !== index && col.target === item.value),
                      })),
                      ...((room && (!sources || !mode)) || custom
                        ? [
                            { value: 'text' as const, label: words.newText },
                            { value: 'count' as const, label: words.newCount },
                          ]
                        : []),
                    ]}
                    onValueChange={(target) => update(index, { target })}
                  />
                  {custom && (
                    <label className="grid gap-1 @2xl:col-start-3">
                      {m.catalogue_create_label()}
                      <Input
                        dir="auto"
                        className="ui-control"
                        autoComplete="off"
                        maxLength={lengths.name}
                        value={name}
                        onChange={(event) => update(index, { name: event.target.value })}
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
          {!mapping && (
            <p role="alert">
              {copy.unique} · {m.catalogue_create_label()} (1–48)
            </p>
          )}
          {match && (!key || adding > 0) && <p role="status">{labels.map}</p>}
          {!mode && !hasTitle && (
            <p role="status">
              {copy.title} · {m.tpl_gallery_required()}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              className={knowledgeControl}
              disabled={
                mode === 'choose' ||
                !mapping ||
                missingAnswer ||
                (match ? !key || adding > 0 : !hasTitle || !available(table))
              }
              onClick={() => setReview(true)}
            >
              {m.rw_knowledge_preview()}
            </Button>
            <Button className={knowledgeControl} variant="ghost" onClick={cancel}>
              {copy.discard}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
