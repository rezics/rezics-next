import { Download } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { downloadLocalBlob } from '../../shell/local-download';
import { knowledgeControl } from '../workspace';
import type { Study } from './records';
import type { TableCopy } from './copy';
import { csvCopy } from './csv-copy';
import { exportCopy } from './csv-export-copy';
import { csvLine, type project } from './csv-output';

const pageSize = 4;

export function CsvDelivery({
  copy,
  scope,
  selection,
  omitted,
  skipped,
  references,
  output,
  back,
}: {
  copy: TableCopy;
  scope: string;
  selection: { records: Study[]; outside: ReadonlySet<number> } | undefined;
  omitted: number;
  skipped: string[];
  references: number;
  output: ReturnType<typeof project>;
  back: () => void;
}) {
  const words = exportCopy[getLocale()];
  const { header, values, invalid, flagged, example } = output;
  const [page, setPage] = useState(1);
  const [includeHidden, setIncludeHidden] = useState(false);
  const [approved, setApproved] = useState(false);
  const [delivery, setDelivery] = useState<'requested' | 'blocked'>();
  const id = useId();
  const start = (page - 1) * pageSize;
  const pages = Math.ceil(values.length / pageSize);
  const preview = values.slice(start, start + pageSize);
  const hidden = selection?.outside.size ?? 0;
  const allowed = !invalid && (!flagged || approved) && (!hidden || includeHidden);
  function content() {
    return csvLine(header) + values.map(csvLine).join('');
  }
  function download() {
    if (!allowed) return;
    try {
      if (!('download' in HTMLAnchorElement.prototype)) throw new Error('Download unavailable');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `research-${values.length ? 'records' : 'template'}-${stamp}.csv`;
      downloadLocalBlob(new Blob([content()], { type: 'text/csv;charset=utf-8' }), filename);
      setDelivery('requested');
    } catch {
      setDelivery('blocked');
    }
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button className={knowledgeControl} variant="outline" onClick={back}>
          {m.notes_transfer_back()}
        </Button>
        <strong>{scope}</strong>
        <span>
          {m.library_columns()} · {header.length}
        </span>
        <span>
          {m.notes_import_skipped()} · {copy.records} × {omitted} · {copy.note} × {references}
        </span>
      </div>
      <div className="space-y-1">
        {!!skipped.length && (
          <p>
            {csvCopy[getLocale()].skipped} · {skipped.join(' / ')}
          </p>
        )}
        <p>{words.privacy}</p>
      </div>
      <div className="space-y-2">
        {!!values.length && (
          <p role="status" className="tabular-nums text-muted-foreground">
            {selection ? words.local : copy.records} {start + 1}–{start + preview.length} / {values.length}
          </p>
        )}
        {selection && (
          <ol className="divide-y divide-border border-y border-border">
            {selection.records.slice(start, start + pageSize).map((row, index) => (
              <li key={row.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
                <span className="text-muted-foreground tabular-nums">CSV {start + index + 1}</span>
                <span className="min-w-0 font-medium">
                  #{row.id} · <bdi>{row.title}</bdi>
                </span>
                <span className="min-w-0 text-muted-foreground">
                  <bdi>{row.source}</bdi>
                  {row.source && row.year && ' · '}
                  {row.year}
                </span>
                {selection.outside.has(row.id) && <strong>{copy.hidden}</strong>}
              </li>
            ))}
          </ol>
        )}
        <pre
          key={page}
          tabIndex={0}
          dir="ltr"
          aria-label={m.thread_portable_export_preview()}
          className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-muted p-3 font-mono leading-relaxed text-foreground [overflow-wrap:anywhere]"
        >
          {csvLine(header) + preview.map(csvLine).join('')}
        </pre>
        {pages > 1 && (
          <CataloguePageNavigation
            page={page}
            pages={pages}
            onPageChange={setPage}
            labels={{
              navigation: copy.records,
              previous: m.prq_previous(),
              next: m.prq_next(),
              page: (number) => m.library_window_number({ page: number }),
            }}
          />
        )}
      </div>
      <p className="max-w-prose">{words.text}</p>
      {invalid ? (
        <p role="alert" className="text-destructive">
          {words.invalid} · <bdi>{invalid}</bdi>
        </p>
      ) : (
        flagged > 0 && (
          <div className="space-y-1">
            <p className="font-medium">
              {words.formula} · {flagged}
            </p>
            <p className="font-mono">
              <bdi>{example}</bdi>
            </p>
            <div className="flex items-center gap-3 pl-2">
              <Checkbox
                id={id}
                checked={approved}
                onCheckedChange={(value) => {
                  setApproved(value);
                  setDelivery(undefined);
                }}
              />
              <FieldLabel htmlFor={id} className="min-h-11 cursor-pointer">
                {words.literal}
              </FieldLabel>
            </div>
          </div>
        )
      )}
      {hidden > 0 && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 ps-3 font-medium">
          <Checkbox
            checked={includeHidden}
            onCheckedChange={(value) => {
              setIncludeHidden(value);
              setDelivery(undefined);
            }}
          />
          {words.includeHidden} · {hidden}
        </label>
      )}
      <Button className={knowledgeControl} disabled={!allowed} onClick={download}>
        <Download aria-hidden />
        {m.notes_export_download()} CSV
      </Button>
      {delivery === 'requested' && <p role="status">{m.knowledge_transfer_download_requested()}</p>}
      {delivery === 'blocked' && (
        <>
          <p role="alert">{m.knowledge_transfer_save_failed()}</p>
          <Textarea
            readOnly
            aria-label={m.notes_visitor_select()}
            value={content()}
            spellCheck={false}
            onFocus={(event) => event.currentTarget.select()}
            className="h-44 max-h-64 [field-sizing:fixed] font-mono text-sm"
          />
        </>
      )}
    </div>
  );
}
