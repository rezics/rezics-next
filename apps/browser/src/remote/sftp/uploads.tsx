import { useCallback, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { address, type Connection } from '../catalog';
import type { Directory } from './session';

type Upload = { staged: string; name: string };

// Keep remote filenames in this tab's memory only. An edited destination or username
// must never send an old path to the new session, even when both hosts share a label.
export function useUploadReviews(connection: Connection) {
  const endpoint = connection.kind === 'sftp' ? address(connection) : undefined;
  const [pending, setPending] = useState<(Upload & { endpoint: string })[]>([]);
  const remember = useCallback(
    (upload: Upload) => {
      if (!endpoint) return;
      setPending((previous) => [{ ...upload, endpoint }, ...previous]);
    },
    [endpoint],
  );
  return {
    pending: pending.filter((item) => item.endpoint === endpoint),
    remember,
    dismiss(item: Upload) {
      setPending((previous) => previous.filter((entry) => entry !== item));
    },
  };
}

export type UploadReviews = ReturnType<typeof useUploadReviews>;

function listed(directory: Directory, name: string) {
  if (directory.items.some((item) => item.name === name)) return 'Listed';
  return directory.incomplete ? 'Listing incomplete' : 'Not listed';
}

export function InterruptedUploads({
  reviews,
  directory,
  openFolder,
  busy,
}: {
  reviews: UploadReviews;
  directory?: Directory;
  openFolder?: (path: string) => void;
  busy?: boolean;
}) {
  if (!reviews.pending.length) return null;
  return (
    <aside className="remote-notice upload-warning" aria-label="Interrupted uploads">
      <strong role="status">Upload status unknown</strong>
      <p>Check both files before retrying. A matching name does not prove ownership.</p>
      {reviews.pending.map((item) => {
        const { staged, name } = item;
        const slash = staged.lastIndexOf('/');
        const folder = staged.slice(0, slash) || '/';
        const current = directory?.path === folder ? directory : undefined;
        return (
          <div className="mt-2 grid min-w-0 gap-2 border-t pt-2 sm:grid-cols-2" key={staged}>
            <div>
              Destination{current && ' · ' + listed(current, name)}
              <code>
                <bdi>
                  {folder === '/' ? '' : folder}/{name}
                </bdi>
              </code>
            </div>
            <div>
              Temporary file{current && ' · ' + listed(current, staged.slice(slash + 1))}
              <code>
                <bdi>{staged}</bdi>
              </code>
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              {openFolder && (
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => openFolder(folder)}>
                  {current ? 'Refresh folder' : 'Open upload folder'}
                </Button>
              )}
              <Button type="button" size="sm" variant="ghost" onClick={() => reviews.dismiss(item)}>
                Dismiss reminder
              </Button>
            </div>
          </div>
        );
      })}
      <p>Dismissing this reminder leaves server files untouched.</p>
    </aside>
  );
}
