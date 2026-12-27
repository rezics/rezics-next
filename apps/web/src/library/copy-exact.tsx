import { CancelledError, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useRouter } from '@tanstack/react-router';
import { returnToCopies } from './copy-inventory-return';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { SessionRecoveryPage } from '../session';
import { PageHeading } from '../shell/page-heading';
import { LibrarySignInLink } from './page-status';
import { useSession } from './application';
import { readCopyDetailCurrent, undoCopy } from './copies-actions';
import { CopyLoanPanel } from './copy-loan-panel';
import { CopyForm, CopyRow, type CopiesOrigin } from './copies-page';
import { copiesAddress, copiesSubjectId, sameCopiesAddress } from './copies-query';
import type { CopyDetailResult, CopyItem, CopyRemoved } from './copies-read';
import { UndoNotice } from './copies-undo';
import { useLibraryWorkspaceAdmission } from './workspace/library-workspace-admission';
import type { loansReadQuery } from './loans-query';
import { useManagementCurrentOrigin, type ManagementGuard } from './management-current-origin';
import { rowRatio } from './subject-row';

const operations = ['copy.get', 'copy.list', 'copy.create', 'copy.update', 'copy.delete'] as const;
const subscribe = () => () => {};
const backClass = 'ui-control inline-flex items-center text-sm text-primary underline underline-offset-4';

export function ExactCopyCurrent({
  id,
  locale,
  loanSearch,
}: {
  id: string;
  locale: Locale;
  loanSearch?: ReturnType<typeof loansReadQuery> | undefined;
}) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const session = useSession();
  const router = useRouter({ warn: false });
  const { value } = useLibraryWorkspaceAdmission(operations);
  const subject = value.subject;
  const copyId = copiesSubjectId(id)?.toLowerCase();
  const origin = useManagementCurrentOrigin(subject, JSON.stringify([id, locale]), 'copy.get', hydrated, operations);
  const readVersion = value.dispatch[0];
  const allowed = hydrated && value.allowed[0] === true && !!subject && origin.isCurrent();

  if (hydrated && session.state === 'unavailable')
    return <SessionRecoveryPage pathname={`/${locale}/library/copies/${encodeURIComponent(id)}`} locale={locale} />;
  return (
    <section className="min-w-0 max-w-4xl space-y-3 [overflow-wrap:anywhere]">
      <nav className="flex flex-wrap items-center gap-x-4 border-b border-border">
        <Link
          to="/library/copies"
          className={backClass}
          preload={false}
          onClick={(event) => {
            if (router && subject && origin.isCurrent()) returnToCopies(router, subject, event);
          }}
        >
          {m.library_copy_heading()}
        </Link>
        {loanSearch ? (
          <Link to="/library/loans" search={loanSearch} className={backClass} preload={false}>
            {m.library_copy_exact_back_to_loans()}
          </Link>
        ) : null}
      </nav>
      <PageHeading>{m.library_copy_exact_heading()}</PageHeading>
      {!copyId ? (
        <p role="alert">{m.library_copy_exact_invalid()}</p>
      ) : allowed ? (
        <ExactCopyRead
          key={`${origin.id}:${readVersion}`}
          loanSearch={loanSearch}
          copyId={copyId}
          locale={locale}
          subject={subject}
          origin={origin}
        />
      ) : hydrated && session.state === 'signed-out' ? (
        <LibrarySignInLink pathname={`/${locale}/library/copies/${copyId}`} />
      ) : (
        <p role="status">
          {!hydrated || session.state === 'unknown'
            ? m.library_copy_detail_loading()
            : m.library_copy_detail_forbidden()}
        </p>
      )}
    </section>
  );
}

function ExactCopyRead({
  loanSearch,
  copyId,
  locale,
  subject,
  origin,
}: {
  loanSearch?: ReturnType<typeof loansReadQuery> | undefined;
  copyId: string;
  locale: Locale;
  subject: string;
  origin: ReturnType<typeof useManagementCurrentOrigin>;
}) {
  const [key] = useState(() => ['copy-exact', origin.id, crypto.randomUUID()] as const);
  const queryClient = useQueryClient();
  const requested = copiesAddress({}, locale);
  async function readPoint(current: () => boolean, signal?: AbortSignal): Promise<CopyDetailResult> {
    if (!current()) throw new CancelledError({ silent: true, revert: true });
    const value = await readCopyDetailCurrent({ data: { id: copyId }, ...(signal ? { signal } : {}) });
    if (!current()) throw new CancelledError({ silent: true, revert: true });
    if (
      value.sessionSubject !== subject ||
      value.id !== copyId ||
      !sameCopiesAddress(value.requested, requested) ||
      (value.result.ok && value.result.copy.id !== copyId)
    )
      return { ok: false, reason: 'unavailable' };
    return value.result;
  }
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => readPoint(origin.capture(), signal),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const accepted = query.isSuccess && query.data.ok ? query.data.copy : undefined;
  const guard = accepted ? origin.accept(key, (value) => value === query.data, operations) : null;
  if (accepted && guard?.isCurrent()) {
    return (
      <ExactCopyDetails
        loanSearch={loanSearch}
        copy={accepted}
        viewer={subject}
        guard={guard}
        readDetail={async () => {
          const result = await readPoint(() => guard.isCurrent('copy.get'));
          if (!result.ok && result.reason !== 'unavailable' && guard.isCurrent('copy.get')) {
            queryClient.setQueryData(key, result);
          }
          return result;
        }}
      />
    );
  }
  const reason = query.data && !query.data.ok ? query.data.reason : undefined;
  if (query.isPending || query.isFetching) return <p role="status">{m.library_copy_detail_loading()}</p>;
  if (reason === 'forbidden') return <p role="status">{m.library_copy_detail_forbidden()}</p>;
  if (reason === 'closed') return <p role="status">{m.library_subject_closed()}</p>;
  return (
    <div className="space-y-3">
      <p role="alert">{m.library_copy_exact_unavailable()}</p>
      <Button
        className="ui-control"
        type="button"
        variant="outline"
        onClick={() => origin.isCurrent() && void query.refetch()}
      >
        {m.subject_view_retry()}
      </Button>
    </div>
  );
}

function ExactCopyDetails({
  loanSearch,
  copy: initial,
  viewer,
  guard,
  readDetail,
}: {
  loanSearch?: ReturnType<typeof loansReadQuery> | undefined;
  copy: CopyItem;
  viewer: string;
  guard: ManagementGuard;
  readDetail: () => Promise<CopyDetailResult>;
}) {
  const [copy, setCopy] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [removed, setRemoved] = useState<{ result: CopyRemoved; deadline: number }>();
  const editControl = useRef<HTMLButtonElement>(null);
  const loanControl = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const [review, setReview] = useState<'idle' | 'open' | 'closed'>('idle');
  const [locked, setLocked] = useState(false);
  const [openLoan, setOpenLoan] = useState<boolean>();
  const canReview = guard.isCurrent('copy.list');
  const reviewing = canReview && review !== 'idle';
  useLayoutEffect(() => {
    if (review === 'closed') loanControl.current?.focus();
  }, [review]);
  const originating: CopiesOrigin = {
    ...guard,
    viewer,
    readDetail: async (id) => (id === copy.id ? readDetail() : { ok: false, reason: 'unavailable' }),
    readSubject: async () => ({ state: 'unavailable' }),
  };
  if (removed) {
    return (
      <UndoNotice
        message={m.library_copy_exact_removed()}
        deadline={removed.deadline}
        available={!!removed.result.undo}
        operation="copy.update"
        failure={m.library_copy_failure()}
        restore={async (idempotencyKey) => {
          const headers = guard.headers('copy.update');
          if (!headers || !removed.result.undo) return false;
          const result = await undoCopy({
            data: { id: copy.id, ...removed.result.undo, idempotencyKey },
            headers,
          });
          if (!guard.isCurrent('copy.update') || !result.ok || result.copy.id !== copy.id) return false;
          setCopy({ ...copy, ...result.copy, idempotencyKey: crypto.randomUUID() });
          setRemoved(undefined);
          return true;
        }}
      />
    );
  }
  return (
    <>
      <div hidden={canReview && review === 'open'}>
        {saved ? <p role="status">{m.library_copy_exact_saved()}</p> : null}
        <CopyRow
          as="div"
          copy={copy}
          ratio={rowRatio([copy.subject])}
          showReadingContext={false}
          detailActions={
            <div className="flex flex-wrap gap-2 py-2">
              {canReview ? (
                <Button
                  ref={loanControl}
                  type="button"
                  className="ui-control"
                  aria-expanded={review === 'open'}
                  aria-controls={panelId}
                  onClick={() => {
                    if (!guard.isCurrent('copy.list')) return;
                    setReview('open');
                  }}
                >
                  {m.library_loans_inspect()}
                </Button>
              ) : null}
              {guard.headers('copy.update') || guard.headers('copy.delete') ? (
                <Button
                  ref={editControl}
                  type="button"
                  variant="outline"
                  className="ui-control"
                  disabled={locked}
                  onClick={() => {
                    if (locked || !guard.isCurrent('copy.get')) return;
                    setSaved(false);
                    setEditing(true);
                  }}
                >
                  {m.library_copy_edit()}
                </Button>
              ) : null}
            </div>
          }
        />
      </div>
      <div id={panelId} hidden={review !== 'open'}>
        {reviewing ? (
          <CopyLoanPanel
            loanSearch={loanSearch}
            copy={copy}
            originating={guard}
            viewer={viewer}
            disabled={editing}
            onLoanChange={setOpenLoan}
            standalone={{ open: review === 'open', onClose: () => setReview('closed'), onLockChange: setLocked }}
          />
        ) : null}
      </div>
      {editing ? (
        <CopyForm
          copy={copy}
          subjectId={copy.subject?.id ?? null}
          addKey={copy.idempotencyKey}
          originating={originating}
          showLoans={!reviewing}
          openLoan={reviewing ? openLoan : undefined}
          finalFocus={() => editControl.current ?? false}
          onClose={() => setEditing(false)}
          onCreated={() => {}}
          onKey={() => {}}
          onSaved={(next) => {
            setReview('idle');
            setCopy(next);
            setSaved(true);
          }}
          onReviewed={(next) => {
            setReview('idle');
            setCopy(next);
          }}
          onRemoved={(id, result, deadline) => {
            if (id !== copy.id) return;
            setReview('idle');
            setEditing(false);
            setRemoved({ result, deadline });
          }}
        />
      ) : null}
    </>
  );
}
