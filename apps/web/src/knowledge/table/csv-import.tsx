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
import { matchCopy } from './csv-match-copy';
import { CsvReconcile } from './csv-reconcile';
import { CsvReview } from './csv-review';
import { useTableDeparture } from './editor';
import { keys, lengths, type ResearchTable } from './records';

type Props = {
  copy: TableCopy;
  table: ResearchTable;
  cancel: () => void;
  reconcile: (table: ResearchTable, message: string) => void;
  append: (table: ResearchTable, count: number) => void;
};

export function CsvImport(props: Props) {
  const { table, copy, cancel } = props;
  const words = csvCopy[getLocale()];
  const [file, setFile] = useState<Sheet>();
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!reading) choose.current?.focus();
  }, [reading]);
  useTableDeparture(!!file, copy);

  async function open(selected: File) {
    setReading(true);
    setFailed(false);
    try {
      setFile(await readCsv(selected));
    } catch {
      setFailed(true);
    } finally {
      setReading(false);
    }
  }

  if (file) return <Mapping {...props} file={file} />;
  return (
    <section className="max-w-xl space-y-3 border-t border-border pt-4 text-sm">
      <h2 className="text-xl font-semibold">{words.action}</h2>
      <p>{words.hint}</p>
      <p className="text-muted-foreground">{words.limits}</p>
      <p>
        {words.room} · {available(table)}
      </p>
      <input
        hidden
        ref={picker}
        aria-label={words.choose}
        type="file"
        accept=".csv,text/csv"
        onChange={(event) => {
          const selected = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (selected) void open(selected);
        }}
      />
      {failed && (
        <p role="alert" className="text-destructive">
          {words.bad}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button ref={choose} className={knowledgeControl} disabled={reading} onClick={() => picker.current?.click()}>
          {words.choose}
        </Button>
        <Button className={knowledgeControl} variant="ghost" onClick={cancel}>
          {m.editor_cancel()}
        </Button>
      </div>
    </section>
  );
}

function Mapping({ table, copy, cancel, append, reconcile, file }: Props & { file: Sheet }) {
  const words = csvCopy[getLocale()];
  const labels = matchCopy[getLocale()];
  const [match, setMatch] = useState<Column['target']>('');
  const properties = table.properties ?? [];
  const [columns, setColumns] = useState(() => suggest(file.header, copy, properties));
  const [drafts, setDrafts] = useState<Draft[]>(() => file.rows.map((cells) => ({ cells, skip: false })));
  const [review, setReview] = useState(false);
  const [page, setPage] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, [review]);

  const mapping = resolve(columns, properties, copy);
  const targets = destinations(copy, properties);
  const key = mapping?.fields.find((field) => field.target === match);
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
      {review && mapping ? (
        key ? (
          <CsvReconcile
            table={table}
            copy={copy}
            fields={mapping.fields}
            keyField={key}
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
            <div className="grid items-center gap-2 @2xl:grid-cols-[auto_minmax(0,1fr)]">
              <span className="font-medium">{labels.match}</span>
              <ChoiceField<Column['target']>
                wrap
                aria-label={labels.match}
                items={[{ value: '', label: labels.append }, ...identifiers]}
                value={match}
                onValueChange={setMatch}
              />
            </div>
          )}
          <p>{match ? labels.guide : words.guide}</p>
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
                      .map(({ cells }) => cells[index]?.slice(0, 160) || '—')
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
                      ...(room || custom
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
          {!match && !hasTitle && (
            <p role="status">
              {copy.title} · {m.tpl_gallery_required()}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              className={knowledgeControl}
              disabled={!mapping || (match ? !key || adding > 0 : !hasTitle || !available(table))}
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
