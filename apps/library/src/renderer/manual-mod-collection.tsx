import { OffsetPageNavigation } from '@rezics/ui/page-navigation';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Identifier } from './identifier';
import type { ManualModStatus } from '@rezics/launcher-core';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ExternalLink, FileUp } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { modSourceSite, type ManualModApi, type ModExportReview } from '../shared/manual-mods';
import { Failure, Pending, useAction, useRemote } from './actions';
import { ConfirmAction } from './confirm-action';

type FileItem = ManualModStatus['items'][number];
type CollectionProps = {
  api: ManualModApi;
  job: string;
  onAvailability?: (job: string, available: boolean) => void;
  onRemoved?: () => void;
};

const pageSize = 8;
const bytes = new Intl.NumberFormat(undefined, { style: 'unit', unit: 'byte', unitDisplay: 'long' });
const hash = (item: FileItem | ModExportReview) => (item.algorithm === 'sha256' ? 'SHA-256' : 'SHA-512');

function ExportReview({
  review,
  busy,
  finish,
}: {
  review: ModExportReview;
  busy: boolean;
  finish(confirm: boolean): void;
}) {
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) finish(false);
      }}
    >
      <AlertDialogContent className="max-h-[90dvh] overflow-auto wrap-anywhere">
        <AlertDialogHeader>
          <AlertDialogTitle>Export a verified copy?</AlertDialogTitle>
          <AlertDialogDescription>
            This creates a new file. Keep it outside the game folder until you review the import.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="grid min-w-0 gap-2 text-sm">
          <strong>
            <bdi>{review.id}</bdi>
          </strong>
          <p>
            {bytes.format(review.size)} · {hash(review)}
          </p>
          <code dir="ltr" className="select-all text-xs">
            {review.digest}
          </code>
          <p className="muted">Destination</p>
          <bdi className="select-text">{review.file}</bdi>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={busy} onClick={() => finish(true)}>
            {busy ? 'Exporting…' : 'Create copy'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function FileDetails({ item }: { item: FileItem }) {
  return (
    <NativeDisclosure label={hash(item) + (item.page && modSourceSite(item.page) ? ' and source' : ' checksum')}>
      <p>
        Mod <Identifier full value={item.id} label="Mod" />{' '}
        {item.releaseId && (
          <>
            · Release <Identifier value={item.releaseId} full label="Release" />
          </>
        )}
      </p>
      <code dir="ltr" className="block select-all text-xs">
        {item.digest}
      </code>
      {item.page && modSourceSite(item.page) && (
        <p className="mt-2 select-all text-xs" dir="ltr">
          {item.page}
        </p>
      )}
    </NativeDisclosure>
  );
}

export function ManualModCollection(props: CollectionProps) {
  return <Collection key={props.job} {...props} />;
}

function Collection({ api, job, onAvailability, onRemoved }: CollectionProps) {
  const read = useRemote(useCallback(() => api.readManualModJob(job), [api, job]));
  const action = useAction();
  const [selected, select] = useState<string>();
  const [review, setReview] = useState<ModExportReview>();
  const [message, setMessage] = useState('');
  const [query, search] = useState('');
  const [offset, setOffset] = useState(0);
  const [needed, setNeeded] = useState(false);
  const accepted = useRef(false);
  const activeRow = useRef<HTMLLIElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const status = read.data;
  const complete = status?.state === 'available';
  useEffect(() => {
    onAvailability?.(job, complete && !read.pending && !read.error);
  }, [complete, job, onAvailability, read.error, read.pending]);

  useEffect(() => {
    if (!action.pending && accepted.current) {
      accepted.current = false;
      (activeRow.current ?? heading.current)?.focus({ preventScroll: !!activeRow.current });
    }
  }, [action.pending, status]);

  if (read.error)
    return (
      <>
        <Failure error={read.error} retry={read.reload} />
        {onAvailability && onRemoved && (
          <div className="actions">
            <Button size="sm" variant="outline" onClick={onRemoved}>
              Return to package collection
            </Button>
          </div>
        )}
      </>
    );
  if (!status) return <Pending>Checking collected files…</Pending>;

  const verified = status.items.filter((item) => item.status === 'available').length;
  const filter = query.trim().toLowerCase();
  const items = status.items.filter(
    (item) =>
      (!needed || complete || item.status !== 'available') &&
      [item.id, item.filename, item.version, item.releaseId, item.digest].some((value) =>
        value?.toLowerCase().includes(filter),
      ),
  );
  const start = offset < items.length ? offset : Math.max(0, Math.floor((items.length - 1) / pageSize) * pageSize);
  const busy = action.pending || read.pending;
  function act(item: FileItem, work: () => Promise<unknown>) {
    select(item.id);
    setMessage('');
    void action.run(work);
  }
  function finish(confirm: boolean) {
    if (!review) return;
    void action.run(async () => {
      try {
        await api.finishManualModExport(review.revision, confirm);
        if (confirm)
          setMessage('Saved ' + review.file + '. Review this file in your mod manager before installing it.');
      } finally {
        setReview(undefined);
      }
    });
  }
  function page(next: number) {
    setOffset(next);
    heading.current?.focus();
  }
  return (
    <section className="grid min-w-0 gap-2 text-sm wrap-anywhere" aria-label="Collect mod files">
      <div className="section-heading">
        <h3 ref={heading} tabIndex={-1}>
          <span role="status">
            {verified} of {status.items.length} {status.items.length === 1 ? 'file' : 'files'} verified
          </span>
        </h3>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            select(undefined);
            read.reload();
          }}
        >
          {read.pending ? 'Checking…' : 'Recheck files'}
        </Button>
      </div>
      <p className="muted">
        {complete
          ? 'The copies match the requested bytes. Nothing is installed. Use the shared profile for a review or export a copy for your mod manager.'
          : 'Check each publisher and licence. Choose the exact download or a copy from your archive. Launcher keeps verified copies on this device for later.'}
      </p>
      {status.items.length > pageSize && (
        <div className="section-heading">
          <Input
            type="search"
            aria-label="Find a requested mod"
            placeholder="Filter by file, release or checksum"
            className="h-8 max-w-80"
            disabled={busy}
            value={query}
            onChange={(event) => {
              search(event.target.value);
              setOffset(0);
            }}
          />
          {!complete && (
            <Button
              size="sm"
              variant={needed ? 'secondary' : 'outline'}
              aria-pressed={needed}
              disabled={busy}
              onClick={() => {
                setNeeded(!needed);
                setOffset(0);
              }}
            >
              Still needed
            </Button>
          )}
          <span className="muted" role="status">
            {items.length
              ? start + 1 + '–' + Math.min(start + pageSize, items.length) + ' of ' + items.length
              : 'No matching files'}
          </span>
        </div>
      )}
      <ul className="rows min-w-0" aria-label="Requested mod files">
        {items.slice(start, start + pageSize).map((item) => {
          const site = item.page && modSourceSite(item.page);
          const active = selected === item.id;
          const available = item.status === 'available';
          const changed = item.status === 'changed';
          return (
            <li key={item.id} className="row-item grid gap-1 py-3" ref={active ? activeRow : undefined} tabIndex={-1}>
              <div className="section-heading">
                <div className="grid min-w-0 flex-[1_1_17rem] gap-1">
                  <div className="actions">
                    <strong>
                      <bdi>{item.filename || shortenIdentifier(item.id)}</bdi>
                    </strong>
                    <Badge variant={changed ? 'destructive' : 'secondary'}>
                      {available ? 'Verified' : changed ? 'Copy changed' : 'Missing'}
                    </Badge>
                  </div>
                  {(item.size || item.version) && (
                    <p className="muted">
                      {[item.size && bytes.format(item.size), item.version && 'Version ' + item.version]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                  {changed && <p>Choose a fresh copy. The saved file no longer matches.</p>}
                  {!available && !site && (
                    <p className="muted">
                      {item.page
                        ? 'Inspect this source before opening it yourself.'
                        : 'No source page. Use your original file.'}
                    </p>
                  )}
                  {!site && item.page && (
                    <p dir="ltr" className="select-all text-xs">
                      {item.page}
                    </p>
                  )}
                </div>
                <div className="actions">
                  {!available && site && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      aria-label={'Open ' + site + ' for ' + item.id}
                      onClick={() => act(item, () => api.openManualModSource(job, item.id))}
                    >
                      {site} <ExternalLink aria-hidden="true" />
                    </Button>
                  )}
                  {!available && (
                    <Button
                      size="sm"
                      disabled={busy}
                      aria-label={'Choose file for ' + item.id}
                      onClick={() =>
                        act(item, async () => {
                          const next = await api.chooseManualModFile(job, item.id);
                          if (next) {
                            accepted.current = true;
                            read.accept(next);
                          }
                        })
                      }
                    >
                      <FileUp aria-hidden="true" /> Choose file
                    </Button>
                  )}
                  {complete && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      aria-label={'Export copy of ' + item.id}
                      onClick={() =>
                        act(item, async () => setReview((await api.chooseManualModExport(job, item.id)) ?? undefined))
                      }
                    >
                      Export copy
                    </Button>
                  )}
                </div>
              </div>
              <FileDetails item={item} />
              {active && (
                <>
                  {busy && !review && <Pending>Checking files…</Pending>}
                  <Failure error={action.error} reveal />
                  {message && <p role="status">{message}</p>}
                </>
              )}
            </li>
          );
        })}
      </ul>
      <OffsetPageNavigation
        label="Collection files"
        total={items.length}
        offset={start}
        size={pageSize}
        onOffsetChange={page}
        disabled={busy}
        showRange={false}
      />
      {onRemoved && (
        <div className="actions">
          <ConfirmAction
            label="Remove collection"
            title={'Remove collection ' + shortenIdentifier(job) + ' and its saved files?'}
            description="Launcher will delete its private copies. Keep the collection if a profile needs them to rebuild. Downloads, exported files and installed mods stay in place."
            disabled={busy}
            destructive
            confirm={async () => {
              await api.removeManualModJob(job);
              onRemoved();
            }}
          />
        </div>
      )}
      {review && <ExportReview review={review} busy={busy} finish={finish} />}
    </section>
  );
}
