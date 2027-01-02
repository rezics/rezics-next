import { ArrowLeft, Check, Monitor, Trash2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import type { MemoIntent } from './memo';
import { deviceCopy } from './memo-device-copy';
import { DeviceList, type DeviceSelection } from './memo-device-list';
import { changeDeviceMemo, readDeviceMemo, type DeviceEntry } from './memo-device-store';
import { MemoFileLinks } from './memo-file-links';
import type { MemoOperations } from './memo-workspace';
import { knowledgeControl } from './workspace';

type Props = {
  operations: MemoOperations;
  accountId: string;
  locale: string;
  disabled: boolean;
  onImported: () => void;
};

export function DeviceMemos(props: Props) {
  const { accountId, operations } = props;
  if (!operations.can('create') || !operations.current()) return null;
  return <DeviceChooser key={accountId} {...props} />;
}

type Retry = { row: DeviceSelection; intent: MemoIntent };

function DeviceChooser({ operations, accountId, locale, disabled, onImported }: Props) {
  const copy = deviceCopy[getLocale()];
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<DeviceSelection[]>();
  const [links, setLinks] = useState(new Set<string>());
  const [revealed, setRevealed] = useState(new Set<string>());
  const [saved, setSaved] = useState(new Set<string>());
  const [removing, setRemoving] = useState<DeviceEntry>();
  const [removed, setRemoved] = useState(new Set<string>());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<Retry>();
  const job = useRef<AbortController | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const destination = useRef<HTMLParagraphElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const current = () => operations.current() && operations.can('create');
  const protectedNow = busy || !!retry;

  function clear() {
    job.current?.abort();
    job.current = null;
    setBusy(false);
    setRetry(undefined);
    setRows(undefined);
    setError('');
    setSaved(new Set());
    setRemoving(undefined);
    setRemoved(new Set());
    setRevealed(new Set());
    setLinks(new Set());
  }
  function close() {
    clear();
    setOpen(false);
  }
  const { requestDiscard } = useAuthoringDeparture(
    () => !!job.current || protectedNow,
    protectedNow,
    JSON.stringify([busy, !!retry]),
    close,
    close,
    undefined,
    {
      title: m.notes_import_leave(),
      pending: m.notes_import_pending(),
      unsaved: m.notes_import_discard(),
      discardTitle: m.notes_import_leave(),
      discardPending: m.notes_import_pending(),
      discardAction: m.notes_import_clear(),
    },
    ({ pathname, search }) => JSON.stringify([pathname, search]),
  );
  useLayoutEffect(() => {
    window.addEventListener('pagehide', close);
    return () => {
      window.removeEventListener('pagehide', close);
      job.current?.abort();
      job.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    if (rows) destination.current?.focus();
  }, [rows]);
  useLayoutEffect(() => {
    if (error || saved.size) notice.current?.scrollIntoView({ block: 'nearest' });
  }, [error, saved]);

  // Each explicit retry replays exactly one intent. A new press is required to continue the group.
  async function send() {
    if (!rows || job.current || disabled || !current()) return;
    const controller = new AbortController();
    job.current = controller;
    const active = () => job.current === controller && current();
    setBusy(true);
    setError('');
    let imported = false;
    try {
      for (const row of retry ? [retry.row] : rows) {
        if (!active() || controller.signal.aborted) break;
        const { entry, note } = row;
        if (saved.has(entry.id)) continue;
        let intent = retry?.intent;
        if (!intent) {
          const prepared = await operations.prepare().catch(() => ({ state: 'unavailable' as const }));
          if (!active() || controller.signal.aborted) break;
          if (prepared.state !== 'ready' || prepared.binding.viewer !== accountId) {
            setError(m.notes_import_unavailable());
            break;
          }
          const body = links.has(entry.id) && note.links ? note.links.body : note.preview;
          intent = {
            change: { kind: 'create', body },
            binding: { ...prepared.binding, idempotencyKey: crypto.randomUUID() },
          };
        }
        // The local version may change in another tab while membership is being rechecked.
        const latest = await readDeviceMemo(entry, active);
        if (!active() || controller.signal.aborted) break;
        if (latest.state !== 'ready') {
          if (!retry) {
            setError(latest.state === 'changed' ? copy.outdated : copy.unavailable);
            break;
          }
          // Reconcile the submitted snapshot without authorizing another create or deleting a newer local version.
          intent = { ...intent, receiptOnly: true };
        }
        const result = await operations.write(intent).catch(() => ({ state: 'uncertain' as const }));
        if (!active()) return;
        if (result.state === 'acknowledged') {
          imported = true;
          setRetry(undefined);
          setSaved((previous) => new Set(previous).add(entry.id));
        } else {
          if (retry || result.state === 'uncertain') {
            setRetry({ row, intent });
            setError(m.notes_import_uncertain({ number: rows.indexOf(row) + 1 }));
          } else setError(result.state === 'rejected' ? m.knowledge_memo_rejected() : m.notes_import_unavailable());
          break;
        }
      }
    } finally {
      if (active()) {
        job.current = null;
        setBusy(false);
        if (imported) onImported();
      }
    }
  }

  async function removeOriginal(entry: DeviceEntry) {
    if (entry !== removing || !saved.has(entry.id) || job.current || disabled || !current()) return;
    const controller = new AbortController();
    job.current = controller;
    const active = () => job.current === controller && current();
    setBusy(true);
    setError('');
    const result = await changeDeviceMemo({ remove: entry }, active);
    if (!active()) return;
    job.current = null;
    setBusy(false);
    setRemoving(undefined);
    if (result.state === 'removed') setRemoved((previous) => new Set(previous).add(entry.id));
    else setError(result.state === 'changed' ? copy.outdated : copy.unavailable);
  }

  const remaining = (rows?.length ?? 0) - saved.size;
  const concealed = rows?.some(({ entry }) => entry.concealed && !revealed.has(entry.id));
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className={knowledgeControl}
        ref={button}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          if (current()) setOpen(true);
        }}
      >
        <Monitor aria-hidden />
        {copy.open}
      </Button>
      <ResponsiveDialog
        open={open}
        title={rows ? copy.review : copy.open}
        description={rows && !remaining ? undefined : copy.choose}
        closeLabel={m.editor_workbench_close()}
        className="sm:max-w-xl"
        finalFocus={() => button.current ?? false}
        onOpenChange={(next) => {
          if (!next) {
            if (busy || job.current) setError(m.notes_transfer_busy());
            else if (retry) requestDiscard(close);
            else close();
          }
        }}
      >
        {open && (
          <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
            <p ref={destination} tabIndex={-1} className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
              {m.lifecycle_account_id()}
              <ResourceIdentifier full label={m.lifecycle_account_id()} value={accountId} locale={locale} />
            </p>
            {!rows ? (
              <DeviceList current={current} locale={locale} review={setRows} />
            ) : (
              <>
                {!saved.size && !protectedNow && (
                  <Button variant="ghost" className={knowledgeControl} onClick={clear}>
                    <ArrowLeft aria-hidden />
                    {m.notes_transfer_back()}
                  </Button>
                )}
                <ol className="divide-y divide-border">
                  {rows.map(({ entry, note }, index) => {
                    const done = saved.has(entry.id);
                    if (removed.has(entry.id))
                      return (
                        <li role="status" className="py-3" key={entry.id}>
                          {index + 1} · {m.notes_import_saved()} · {copy.deleted}
                        </li>
                      );
                    return (
                      <li className="min-w-0 space-y-2 py-3" key={entry.id}>
                        <div className="flex flex-wrap items-center gap-2 font-medium">
                          {index + 1} · {new Date(entry.updated).toLocaleString(locale)}
                          {done && (
                            <>
                              <Check aria-hidden className="size-4" />
                              {m.notes_import_saved()}
                            </>
                          )}
                        </div>
                        {entry.concealed && !revealed.has(entry.id) ? (
                          <Button
                            variant="outline"
                            className={knowledgeControl}
                            onClick={() => setRevealed(new Set(revealed).add(entry.id))}
                          >
                            {m.notes_export_spoilers()}
                          </Button>
                        ) : (
                          <>
                            <div tabIndex={0} className="max-h-44 min-w-0 overflow-auto">
                              <DocumentBody document={note.preview} />
                            </div>
                            {note.links && (
                              <MemoFileLinks
                                destinations={note.links.destinations}
                                checked={links.has(entry.id)}
                                disabled={protectedNow || done}
                                change={(checked) => {
                                  const next = new Set(links);
                                  if (checked) next.add(entry.id);
                                  else next.delete(entry.id);
                                  setLinks(next);
                                }}
                              />
                            )}
                            {done &&
                              !remaining &&
                              (removing === entry ? (
                                <div className="space-y-2">
                                  <p>{copy.confirm}</p>
                                  <div className="flex flex-wrap gap-2">
                                    <Button
                                      variant="outline"
                                      className={knowledgeControl}
                                      disabled={busy}
                                      onClick={() => setRemoving(undefined)}
                                    >
                                      {m.editor_cancel()}
                                    </Button>
                                    <Button
                                      variant="destructive"
                                      className={knowledgeControl}
                                      disabled={busy || disabled}
                                      onClick={() => void removeOriginal(entry)}
                                    >
                                      {copy.remove}
                                    </Button>
                                  </div>
                                </div>
                              ) : (
                                <Button
                                  variant="ghost"
                                  className={knowledgeControl}
                                  disabled={busy || disabled || !!removing}
                                  onClick={() => setRemoving(entry)}
                                >
                                  <Trash2 aria-hidden />
                                  {copy.remove}
                                </Button>
                              ))}
                          </>
                        )}
                      </li>
                    );
                  })}
                </ol>
                <p role="status" ref={notice}>
                  {error || m.notes_import_totals({ total: rows.length, saved: saved.size })}
                </p>
                {busy && !removing ? (
                  <Button className={knowledgeControl} variant="outline" onClick={() => job.current?.abort()}>
                    {m.notes_import_stop()}
                  </Button>
                ) : remaining ? (
                  <Button className={knowledgeControl} disabled={disabled || concealed} onClick={() => void send()}>
                    {retry ? m.knowledge_private_retry_exact() : copy.save + ' (' + remaining + ')'}
                  </Button>
                ) : (
                  <Button className={knowledgeControl} disabled={busy} onClick={close}>
                    {m.editor_workbench_close()}
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </ResponsiveDialog>
    </>
  );
}
