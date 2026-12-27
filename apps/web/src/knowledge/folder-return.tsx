import { useRef } from 'react';
import { Link } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { Download, FileInput } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { downloadLocalBlob } from '../shell/local-download';
import { knowledgeControl, KnowledgeDetails, knowledgeActionLink } from './workspace';
import { type FolderRecord, withReceipts } from './folder-record';
import type { FolderRecovery } from './folder-recovery';
import type { FolderTransfer } from './folder-transfer';

export function displayPath(path: string) {
  return path.startsWith(':') ? path.slice(1) + ' / ' + m.knowledge_folder_links() : path;
}

export function RecordDownload({
  record,
  transfer,
  failed,
}: {
  record: FolderRecord;
  transfer: FolderTransfer | undefined;
  failed: () => void;
}) {
  return (
    <div className="space-y-1">
      <p className="text-muted-foreground">{m.knowledge_folder_record_hint()}</p>
      <Button
        className={knowledgeControl}
        variant="outline"
        onClick={() => {
          try {
            const snapshot = transfer ? withReceipts(record, transfer.saved) : record;
            downloadLocalBlob(
              new Blob([JSON.stringify(snapshot)], { type: 'application/json' }),
              'rezics-folder-' + Date.now() + '.json',
            );
          } catch {
            failed();
          }
        }}
      >
        <Download aria-hidden />
        {m.knowledge_folder_download()}
      </Button>
    </div>
  );
}

export function RecordPicker({ load, disabled }: { load: (file: File) => void; disabled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        hidden
        ref={input}
        type="file"
        accept=".json"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (file) load(file);
          event.currentTarget.value = '';
        }}
      />
      <Button variant="outline" className={knowledgeControl} disabled={disabled} onClick={() => input.current?.click()}>
        <FileInput aria-hidden />
        {m.knowledge_folder_load()}
      </Button>
    </>
  );
}

export function findingLabels() {
  return {
    checked: m.knowledge_folder_checked(),
    found: m.knowledge_folder_found(),
    unknown: m.knowledge_folder_unknown(),
    moved: m.knowledge_folder_moved(),
    edited: m.knowledge_folder_edited(),
    changed: m.knowledge_folder_changed(),
    trashed: m.knowledge_folder_trashed(),
    absent: m.knowledge_folder_absent(),
  };
}
export function RecoverySummary({ recovery }: { recovery: FolderRecovery }) {
  const { verified, findings } = recovery;
  const labels = findingLabels();
  return (
    <div className="space-y-2">
      <p>{m.knowledge_folder_use({ count: verified.size })}</p>
      <KnowledgeDetails label={m.knowledge_folder_checked() + ' (' + verified.size + ')'}>
        <ul className="divide-y divide-border">
          {[...verified].map(([path, { notebookId, documentId }]) => (
            <li key={path} className="py-1">
              <Link
                className={knowledgeActionLink}
                preload={false}
                target="_blank"
                rel="noopener noreferrer"
                to="/knowledge/notebooks/$notebookId/documents/$documentId"
                params={{ notebookId, documentId }}
              >
                <bdi>{displayPath(path)}</bdi>
              </Link>
              <p className="text-muted-foreground">
                {labels[findings.get(path)!]} · <bdi>{documentId}</bdi>
              </p>
            </li>
          ))}
        </ul>
      </KnowledgeDetails>
      {verified.size < findings.size && (
        <>
          <p>{m.knowledge_folder_conflicts()}</p>
          <ul className="border-s-2 border-border ps-3">
            {[...findings].map(
              ([path, result]) =>
                !verified.has(path) && (
                  <li key={path}>
                    <bdi>{displayPath(path)}</bdi> · {labels[result]}
                  </li>
                ),
            )}
          </ul>
        </>
      )}
    </div>
  );
}
