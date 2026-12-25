import { useCallback, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { address, type Connection } from '../catalog';
import type { Directory } from './session';

type Download = { folder: string; name: string; size: number; modified: number | null };
type Reminder = { staged: string; name: string } | Download;

// Keep remote filenames in this tab's memory only. An edited destination or username
// must never send an old path to the new session, even when both hosts share a label.
export function useTransferReviews(connection: Connection) {
  const endpoint = connection.kind === 'sftp' ? address(connection) : undefined;
  const [pending, setPending] = useState<(Reminder & { endpoint: string })[]>([]);
  const remember = useCallback(
    (item: Reminder) => {
      if (!endpoint) return;
      setPending((previous) => [
        { ...item, endpoint },
        ...previous.filter(
          (old) =>
            !(
              'folder' in item &&
              'folder' in old &&
              old.endpoint === endpoint &&
              old.folder === item.folder &&
              old.name === item.name
            ),
        ),
      ]);
    },
    [endpoint],
  );
  return {
    pending: pending.filter((item) => item.endpoint === endpoint),
    remember,
    dismiss(item: Reminder) {
      setPending((previous) => previous.filter((entry) => entry !== item));
    },
  };
}

export type TransferReviews = ReturnType<typeof useTransferReviews>;

function listed(directory: Directory, name: string) {
  if (directory.items.some((item) => item.name === name)) return 'Listed';
  return directory.incomplete ? 'Listing incomplete' : 'Not listed';
}

function source(directory: Directory, file: Download) {
  const entry = directory.items.find((item) => item.name === file.name);
  if (!entry) return listed(directory, file.name);
  if (entry.kind !== 'file') return 'No longer a regular file';
  if (entry.size !== file.size || entry.modified !== file.modified) return 'File details changed';
  return 'Listed';
}

export function InterruptedTransfers({
  reviews,
  directory,
  openFolder,
  busy,
}: {
  reviews: TransferReviews;
  directory?: Directory;
  openFolder?: (path: string) => void;
  busy?: boolean;
}) {
  if (!reviews.pending.length) return null;
  return (
    <aside className="remote-notice transfer-warning" aria-label="Interrupted transfers">
      {reviews.pending.map((item) => {
        const upload = 'staged' in item;
        const folder = upload ? item.staged.slice(0, item.staged.lastIndexOf('/')) || '/' : item.folder;
        const current = directory?.path === folder ? directory : undefined;
        const path = (folder === '/' ? '' : folder) + '/' + item.name;
        return (
          <section className="grid min-w-0 gap-2 sm:grid-cols-2" key={upload ? item.staged : 'download:' + path}>
            {upload ? (
              <>
                <div className="sm:col-span-2">
                  <strong role="status">Upload status unknown</strong>
                  <p>Check both files before retrying. A matching name does not prove ownership.</p>
                </div>
                <div>
                  Destination{current && ' · ' + listed(current, item.name)}
                  <code>
                    <bdi>{path}</bdi>
                  </code>
                </div>
                <div>
                  Temporary file
                  {current && ' · ' + listed(current, item.staged.slice(item.staged.lastIndexOf('/') + 1))}
                  <code>
                    <bdi>{item.staged}</bdi>
                  </code>
                </div>
              </>
            ) : (
              <div className="sm:col-span-2">
                <strong role="status">Download interrupted</strong>
                <p>No local file was saved. Check the source before downloading again.</p>
                Source{current && ' · ' + source(current, item)}
                <code>
                  <bdi>{path}</bdi>
                </code>
              </div>
            )}
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              {openFolder && (
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => openFolder(folder)}>
                  {current ? 'Refresh folder' : upload ? 'Open upload folder' : 'Open download folder'}
                </Button>
              )}
              <Button type="button" size="sm" variant="ghost" onClick={() => reviews.dismiss(item)}>
                Dismiss reminder
              </Button>
            </div>
          </section>
        );
      })}
      <p>Dismissing this reminder leaves files untouched.</p>
    </aside>
  );
}
