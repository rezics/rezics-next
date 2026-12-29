import { sameReadingLocation } from '@rezics/operations/resource';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { useEffect, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { ImportFileField } from '../../../../features/import-review/file-field';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../../resource-identifier';
import { downloadLocalBlob } from '../../../../shell/local-download';
import { collectionSharedMemberAddress } from '../../../../subject/collection-return';
import { LibraryDisclosureSummary } from '../../../disclosure-summary';
import { readingDate } from '../../reading-schedule';
import { currentSession, proposedSession, readSessionFile, sessionFile } from './session-file';
import { saveReading } from './reading-shelf';
import { shelfLabels } from './reading-shelf-labels';
import { savedSessions, sessionKey, type Session, type SessionNote } from './session-notes';

const control = 'ui-control h-auto max-w-full whitespace-normal';
function summary(row: Session) {
  return [readingDate(row.day, getLocale()), row.chapter, row.title, row.guide].join(' · ');
}

function Preview({ row, show }: { row: SessionNote; show: boolean }) {
  return (
    <div className="space-y-1 border-s-2 ps-3 wrap-anywhere">
      <p>{summary(row)}</p>
      <p className="text-muted-foreground">
        {row.finished ? m.collection_session_finished() : m.collection_session_todo()}
      </p>
      {show && row.question && <p className="whitespace-pre-wrap">{row.question}</p>}
    </div>
  );
}

function Choice({ checked, label, change }: { checked: boolean; label: string; change: (value: boolean) => void }) {
  return (
    <label className="ui-control flex cursor-pointer items-center gap-2">
      <Checkbox checked={checked} onCheckedChange={(value) => change(value === true)} />
      {label}
    </label>
  );
}

type DownloadProps = { row: SessionNote; earlier?: SessionNote | undefined };
export function PreparationDownload({ row, earlier }: DownloadProps) {
  const [open, setOpen] = useState(false);
  return (
    <details data-session-download onToggle={(event) => setOpen(event.currentTarget.open)}>
      <LibraryDisclosureSummary className="font-medium">{m.collection_transfer_review()}</LibraryDisclosureSummary>
      {open && <Download key={JSON.stringify([row, earlier])} row={row} earlier={earlier} />}
    </details>
  );
}

function Download({ row, earlier }: DownloadProps) {
  const [original, setOriginal] = useState(false);
  const [include, setInclude] = useState(false);
  const [notice, setNotice] = useState<string>();
  const selected = original && earlier ? earlier : row;
  return (
    <div className="space-y-2 pb-2">
      <p className="text-muted-foreground">{m.collection_transfer_scope()}</p>
      {earlier && (
        <Choice
          checked={original}
          label={m.collection_transfer_earlier()}
          change={(value) => {
            setOriginal(value);
            setInclude(false);
            setNotice(undefined);
          }}
        />
      )}
      <Preview row={selected} show={include} />
      <div>
        <ResourceIdentifier value={selected.id} />
      </div>
      {selected.question && (
        <Choice
          checked={include}
          label={m.collection_transfer_include()}
          change={(value) => {
            setInclude(value);
            setNotice(undefined);
          }}
        />
      )}
      <Button
        className={control}
        type="button"
        variant="outline"
        onClick={() => {
          try {
            downloadLocalBlob(
              sessionFile(selected, include),
              'reading-' + selected.day + '-' + selected.id.slice(-8) + (include ? '-with-question.json' : '.json'),
            );
            setNotice(m.collection_plan_downloaded());
          } catch {
            setNotice(m.library_export_save_failed());
          }
        }}
      >
        {m.collection_transfer_download()}
      </Button>
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}

type IntakeProps = { collectionId?: string | undefined; owner: string | null };
export function PreparationIntake({ ref, ...props }: IntakeProps & { ref: Ref<HTMLElement> }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="min-w-0 max-w-prose text-sm"
      data-session-intake
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <LibraryDisclosureSummary ref={ref}>{m.collection_transfer_open()}</LibraryDisclosureSummary>
      {open && <ChooseFile {...props} />}
    </details>
  );
}

function ChooseFile({ collectionId, owner }: IntakeProps) {
  const [file, setFile] = useState<{ row: SessionNote; visit: number }>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const version = useRef(0);
  async function choose(input: File | undefined) {
    const visit = ++version.current;
    setError('');
    setFile(undefined);
    setLoading(!!input);
    if (!input) return;
    try {
      const row = await readSessionFile(input);
      if (visit !== version.current) return;
      if (collectionId && collectionId !== row.collectionId) setError(m.collection_transfer_other());
      else setFile({ row, visit });
    } catch {
      if (visit === version.current) setError(m.collection_transfer_invalid());
    } finally {
      if (visit === version.current) setLoading(false);
    }
  }
  return (
    <div className="space-y-3 pb-3">
      <ImportFileField
        label={m.collection_transfer_file()}
        guidance={m.collection_transfer_local()}
        accept=".json,application/json"
        error={error}
        onChange={(event) => void choose(event.currentTarget.files?.[0])}
      />
      {loading && <p role="status">{m.collection_lists_agenda_loading()}</p>}
      {file && <PreparationReview key={file.visit} file={file.row} owner={owner} />}
    </div>
  );
}

type Comparison = { current: Session; local: SessionNote | undefined };
export function PreparationReview({
  file,
  owner,
  fromDevice,
}: {
  file: SessionNote;
  owner: string | null;
  fromDevice?: boolean;
}) {
  const [check, setCheck] = useState<Comparison>();
  const [include, setInclude] = useState(false);
  const [notice, setNotice] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const response = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!busy && (check || notice)) response.current?.focus();
  }, [busy, check, notice]);
  const proposal = check && proposedSession(file, check.current, check.local, include);

  async function review(apply: boolean) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setNotice('');
    try {
      const current = await currentSession(file, controller.signal);
      if (controller.signal.aborted) return;
      setCheck(undefined);
      if (!current || !sameReadingLocation(current, file)) {
        setNotice(m.collection_transfer_unavailable());
        return;
      }
      if (
        fromDevice &&
        (!owner ||
          JSON.stringify(savedSessions(null)?.find((row) => sessionKey(row) === sessionKey(file))) !==
            JSON.stringify(file))
      ) {
        setNotice(m.collection_transfer_changed());
        return;
      }
      const rows = savedSessions(owner);
      if (!rows) {
        setNotice(m.collection_session_error());
        return;
      }
      const local = rows.find((row) => sessionKey(row) === sessionKey(file));
      const latest = { current, local };
      setCheck(latest);
      if (!apply) return;
      if (!proposal || JSON.stringify(latest) !== JSON.stringify(check)) {
        setInclude(false);
        setNotice(m.collection_transfer_changed());
        return;
      }
      const result = await saveReading(
        owner,
        current,
        local,
        proposal,
        controller.signal,
        fromDevice ? file : undefined,
      );
      if (controller.signal.aborted) return;
      if (result === 'saved') {
        setDone(true);
        setNotice(m.collection_session_saved());
      } else
        setNotice(
          result === 'full'
            ? m.collection_session_full()
            : result === 'changed'
              ? m.collection_transfer_changed()
              : owner
                ? shelfLabels().failed
                : m.collection_session_error(),
        );
    } catch {
      if (!controller.signal.aborted) {
        setCheck(undefined);
        setNotice(m.collection_lists_agenda_error());
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <div className="space-y-2 wrap-anywhere">
      <Preview row={file} show />
      <div>
        <ResourceIdentifier value={file.id} />
      </div>
      {!check && (
        <Button className={control} type="button" variant="outline" disabled={busy} onClick={() => void review(false)}>
          {m.collection_session_check()}
        </Button>
      )}
      {busy && <p role="status">{m.collection_lists_agenda_loading()}</p>}
      <div ref={response} tabIndex={-1} className="space-y-2 outline-none">
        {notice && <p role="status">{notice}</p>}
        {check && (
          <a
            className="ui-control inline-flex items-center font-medium underline underline-offset-4"
            href={collectionSharedMemberAddress('/' + getLocale() + '/collections/' + file.collectionId, file.id)}
          >
            {m.collection_session_current({ value: summary(check.current) })}
          </a>
        )}
        {check && !done && (
          <>
            {check.local && (
              <>
                <p className="font-medium">{owner ? shelfLabels().account : m.collection_transfer_existing()}</p>
                <Preview row={check.local} show />
              </>
            )}
            {!check.local && file.chapter !== check.current.chapter && <p>{m.collection_transfer_replaced()}</p>}
            <p className="text-muted-foreground">{owner ? shelfLabels().scope : m.collection_session_scope()}</p>
            {file.question && !busy && (
              <Choice
                checked={include}
                label={m.collection_transfer_include()}
                change={(value) => {
                  setInclude(value);
                  setNotice('');
                }}
              />
            )}
            {proposal ? (
              <Button type="button" className={control} disabled={busy} onClick={() => void review(true)}>
                {check.local
                  ? m.collection_transfer_append()
                  : owner
                    ? shelfLabels().save
                    : m.collection_session_save()}
              </Button>
            ) : (
              check.local && <p>{m.collection_transfer_keep()}</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
