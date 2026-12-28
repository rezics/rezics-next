import { useRef, useState } from 'react';
import { Download, FolderOpen, FileSpreadsheet } from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { downloadLocalBlob } from '../../shell/local-download';
import { getLocale } from '../../paraglide/runtime.js';
import { exportCopy } from './csv-export-copy';
import { csvCopy } from './csv-copy';
import { m } from '../../paraglide/messages.js';
import { knowledgeControl } from '../workspace';
import { fileLimit, readTable, writeTable, type ResearchTable } from './records';
import type { TableCopy } from './copy';

type Review =
  | { kind: 'open'; name: string; table: ResearchTable }
  | { kind: 'choose' }
  | { kind: 'download'; json: string; partial: boolean };

export function TableFiles({
  csv,
  exportCsv,
  copy,
  table,
  dirty,
  replace,
  confirm,
}: {
  exportCsv: () => void;
  csv: (() => void) | undefined;
  copy: TableCopy;
  table: ResearchTable;
  dirty: boolean;
  replace: ((table: ResearchTable) => void) | undefined;
  confirm: () => void;
}) {
  const populated = !!(table.rows.length || table.properties?.length || table.views?.length);
  const picker = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [review, setReview] = useState<Review>();
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function open(file: File) {
    setReading(true);
    setFailed(false);
    try {
      if (file.size > fileLimit) throw new Error('File too large');
      const candidate = readTable(new Uint8Array(await file.arrayBuffer()));
      setReview({ kind: 'open', name: file.name, table: candidate });
    } catch {
      setFailed(true);
    } finally {
      setReading(false);
    }
  }

  const linked = table.rows.filter((row) => row.reference).length;
  function prepare(include: boolean) {
    setFailed(false);
    try {
      const json = writeTable(table, include);
      setReview({ kind: 'download', json, partial: !!linked && !include });
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      {replace && (
        <>
          <input
            ref={picker}
            type="file"
            aria-label={copy.open}
            hidden
            accept=".json,application/json"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void open(file);
            }}
          />
          <Button
            className={knowledgeControl}
            variant="outline"
            disabled={reading}
            onClick={(event) => {
              trigger.current = event.currentTarget;
              picker.current?.click();
            }}
          >
            <FolderOpen aria-hidden />
            {copy.open}
          </Button>
        </>
      )}
      {csv && (
        <Button className={knowledgeControl} variant="outline" disabled={reading} data-action="csv" onClick={csv}>
          <FileSpreadsheet aria-hidden />
          {csvCopy[getLocale()].action}
        </Button>
      )}
      {populated && (
        <Button
          className={knowledgeControl}
          variant="outline"
          disabled={reading}
          data-action="export"
          onClick={exportCsv}
        >
          <FileSpreadsheet aria-hidden />
          {exportCopy[getLocale()].action}
        </Button>
      )}
      {(populated || dirty) && (
        <Button
          className={knowledgeControl}
          variant="outline"
          disabled={reading}
          onClick={(event) => {
            trigger.current = event.currentTarget;
            if (linked) setReview({ kind: 'choose' });
            else prepare(false);
          }}
        >
          <Download aria-hidden />
          {m.notes_visitor_keep()}
        </Button>
      )}
      {failed && (
        <p role="alert" className="basis-full text-sm text-destructive">
          {copy.invalid}
        </p>
      )}
      <ResponsiveDialog
        open={!!review}
        onOpenChange={(next) => {
          if (!next) setReview(undefined);
        }}
        title={review?.kind === 'open' ? copy.open : m.notes_visitor_keep()}
        description={null}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => trigger.current ?? false}
      >
        {review?.kind === 'open' ? (
          <div className="space-y-3 [overflow-wrap:anywhere]">
            <p>
              <bdi>{review.name}</bdi> · {copy.records} {review.table.rows.length}
            </p>
            {review.table.rows.some((row) => row.reference) && (
              <p className="text-sm">
                {copy.linkCount} · {review.table.rows.filter((row) => row.reference).length}. {copy.linkWarning}
              </p>
            )}
            {!!review.table.properties?.length && (
              <p className="text-sm">
                {copy.properties} · {review.table.properties.map((p) => p.name).join(' · ')}
              </p>
            )}
            {review.table.views?.[0] && (
              <p className="text-sm">
                {m.library_view()} · <bdi>{review.table.views[0].name}</bdi>
              </p>
            )}
            <ul className="divide-y divide-border text-sm">
              {review.table.rows.slice(0, 3).map((row) => (
                <li key={row.id} className="py-2">
                  #{row.id} · <bdi>{row.title}</bdi> · {copy[row.status]}
                  {row.source && (
                    <p className="text-muted-foreground line-clamp-2" dir="auto">
                      {row.source}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            {dirty && <p role="alert">{copy.lose}</p>}
            <div className="flex flex-wrap gap-2">
              <Button className={knowledgeControl} variant="outline" onClick={() => setReview(undefined)}>
                {m.editor_cancel()}
              </Button>
              <Button
                className={knowledgeControl}
                variant={dirty ? 'destructive' : 'default'}
                onClick={() => {
                  replace?.(review.table);
                  setReview(undefined);
                }}
              >
                {dirty || populated ? copy.replace : copy.open}
              </Button>
            </div>
          </div>
        ) : review?.kind === 'choose' ? (
          <div className="space-y-3 text-sm">
            <p className="font-medium">
              {copy.linkCount} · {linked}
            </p>
            <p>{copy.linkWarning}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className={knowledgeControl} onClick={() => prepare(false)}>
                {copy.omitLinks}
              </Button>
              <Button className={knowledgeControl} onClick={() => prepare(true)}>
                {copy.includeLinks}
              </Button>
            </div>
          </div>
        ) : (
          review && (
            <DownloadReview
              partial={review.partial}
              json={review.json}
              copy={copy}
              first={table.views?.[0]?.name}
              confirm={() => {
                confirm();
                setReview(undefined);
              }}
            />
          )
        )}
      </ResponsiveDialog>
    </>
  );
}

function DownloadReview({
  partial,
  json,
  copy,
  first,
  confirm,
}: {
  partial: boolean;
  first: string | undefined;
  json: string;
  copy: TableCopy;
  confirm: () => void;
}) {
  const [delivery, setDelivery] = useState<'requested' | 'blocked' | 'copied'>();
  const preview = useRef<HTMLTextAreaElement>(null);
  function select() {
    preview.current?.focus();
    preview.current?.select();
  }
  function download() {
    try {
      if (!('download' in HTMLAnchorElement.prototype)) throw new Error('No browser download');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      downloadLocalBlob(new Blob([json], { type: 'application/json' }), `research-table-${stamp}.json`);
      setDelivery('requested');
    } catch {
      setDelivery('blocked');
      select();
    }
  }
  return (
    <div className="space-y-3 text-sm">
      <p>{partial ? copy.partialCopy : copy.check}</p>
      {first && (
        <p className="[overflow-wrap:anywhere]">
          {copy.reopen} · <bdi>{first}</bdi>
        </p>
      )}
      <Button className={knowledgeControl} onClick={download}>
        <Download aria-hidden />
        {m.notes_export_download()} JSON
      </Button>
      <Textarea
        ref={preview}
        readOnly
        autoComplete="off"
        spellCheck={false}
        aria-label={m.thread_portable_export_preview()}
        className="h-44 max-h-64 [field-sizing:fixed] font-mono text-sm"
        value={json}
        onCopy={({ currentTarget }) => {
          if (currentTarget.selectionStart === 0 && currentTarget.selectionEnd === json.length) setDelivery('copied');
        }}
      />
      {delivery && (
        <p role="status">
          {delivery === 'blocked'
            ? m.knowledge_transfer_save_failed()
            : delivery === 'copied'
              ? m.notes_visitor_paste()
              : m.knowledge_transfer_download_requested()}
        </p>
      )}
      <div className="flex flex-wrap justify-between gap-2">
        <Button className={knowledgeControl} variant="ghost" onClick={select}>
          {m.notes_visitor_select()}
        </Button>
        {!partial && (delivery === 'requested' || delivery === 'copied') && (
          <Button className={knowledgeControl} variant="outline" onClick={confirm}>
            {m.notes_visitor_confirm()}
          </Button>
        )}
      </div>
    </div>
  );
}
