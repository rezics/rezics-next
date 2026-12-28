import { useCallback, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { address, type Connection } from '../connection';
import type { Directory, FolderChange } from './session';

type Download = { folder: string; name: string; size: number; modified: number | null };
type Change = { folder: string; change: FolderChange | { type: 'upload'; name: string }; confirmed: boolean };
type Reminder = { staged: string; name: string } | Download | Change;

function key(item: Reminder) {
  if ('staged' in item) return item.staged;
  if ('change' in item) return JSON.stringify([item.folder, item.change, item.confirmed]);
  return 'download:' + item.folder + '/' + item.name;
}

// Keep remote filenames in this tab's memory only. An edited destination or username
// must never send an old path to the new session, even when both hosts share a label.
export function useFileReviews(connection: Connection) {
  const endpoint = connection.kind === 'sftp' ? address(connection) : undefined;
  const [pending, setPending] = useState<(Reminder & { endpoint: string })[]>([]);
  const remember = useCallback(
    (item: Reminder) => {
      if (!endpoint) return;
      setPending((previous) => [
        { ...item, endpoint },
        ...previous.filter((old) => old.endpoint !== endpoint || key(old) !== key(item)),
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

export type FileReviews = ReturnType<typeof useFileReviews>;

function listed(directory: Directory, name: string) {
  if (directory.items.some((item) => item.name === name)) return 'Listed';
  // The final page alone cannot establish absence from preceding pages.
  return directory.next || directory.page > 1 || directory.skipped ? 'Listing incomplete' : 'Not listed';
}

function source(directory: Directory, file: Download) {
  const entry = directory.items.find((item) => item.name === file.name);
  if (!entry) return listed(directory, file.name);
  if (entry.kind !== 'file') return 'No longer a regular file';
  if (entry.size !== file.size || entry.modified !== file.modified) return 'File details changed';
  return 'Listed';
}

const action = { mkdir: 'Folder creation', rename: 'Rename', delete: 'Deletion', upload: 'Upload' };

function ChangeReview({ item, directory }: { item: Change; directory?: Directory }) {
  const { change, folder, confirmed } = item;
  function file(label: string, name: string) {
    return (
      <div>
        {label}
        {directory && ' · ' + listed(directory, name)}
        <code>
          <bdi>
            {folder === '/' ? '' : folder}/{name}
          </bdi>
        </code>
      </div>
    );
  }
  return (
    <>
      <div className="sm:col-span-2">
        <strong role="status">
          {action[change.type]}
          {confirmed ? ' confirmed' : ' not confirmed'}
        </strong>
        <p>
          {confirmed
            ? 'The folder could not refresh after the change. Check the latest listing before making more changes.'
            : 'The connection ended before the server replied. Check the folder before trying again.'}
        </p>
      </div>
      {file(change.type === 'delete' || change.type === 'rename' ? 'Original name' : 'Destination', change.name)}
      {change.type === 'rename' && file('New name', change.to)}
    </>
  );
}

export function FileReminders({
  reviews,
  directory,
  openFolder,
  busy,
}: {
  reviews: FileReviews;
  directory?: Directory;
  openFolder?: (path: string) => void;
  busy?: boolean;
}) {
  if (!reviews.pending.length) return null;
  return (
    <aside className="remote-notice transfer-warning" aria-label="Files to review">
      {reviews.pending.map((item) => {
        const upload = 'staged' in item;
        const folder = upload ? item.staged.slice(0, item.staged.lastIndexOf('/')) || '/' : item.folder;
        const current = directory?.path === folder ? directory : undefined;
        const path = (folder === '/' ? '' : folder) + '/' + ('change' in item ? item.change.name : item.name);
        const openLabel = upload
          ? 'Open upload folder'
          : 'change' in item
            ? 'Open changed folder'
            : 'Open download folder';
        return (
          <section className="grid min-w-0 gap-2 sm:grid-cols-2" key={key(item)}>
            {'change' in item ? (
              <ChangeReview item={item} directory={current} />
            ) : upload ? (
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
                  {current ? 'Refresh folder' : openLabel}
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
