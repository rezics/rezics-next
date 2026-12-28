import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { SubjectBoard } from '@rezics/document';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, ArrowUpDown, Check, Download, FolderOpen, Plus, Save, Shuffle } from 'lucide-react';
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AccountSync } from '../../account-sync';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { websiteSignInHref } from '../../session/return-target';
import { ProductHeading } from '../../shell/page-heading';
import { AuthoringDepartureProvider } from '../authoring-departure';
import { BoardLayout, createBoard } from './layout';
import { BoardFormats } from './layout-tools';
import { BoardExport } from './layout-export';
import { boardNames } from './editor-input';
import { downloadBoardFile } from './model';
import { PersonalRanking } from './participation';
import { Preview } from './preview';
import { PreviewScope, usePreviews } from './preview-scope';
import { editableBoardFilename } from './rank-file';
import { BoardFile, SavedBoards, SaveBoard, type SnapshotChoice } from './rank-files';
import { RankChallenge } from './rank-challenge';
import type { Answer } from './challenge-answer';
import { answerCopy } from './rank-answer-copy';
import { challengeFormat } from './challenge-model';
import { rankTransfer } from './rank-invitation';
import { readSavedBoard, type SavedBoard } from './rank-storage';
import { RankLibrary, useRankSync } from './rank-sync';
import { libraryCopy } from './rank-library-copy';
import { BoardFields, useBoardEditor, useRankDeparture } from './workshop';

type Start = { board: SubjectBoard; saved?: SavedBoard; resumed?: boolean; answer?: Answer | undefined };
const blank = (): Start => ({ board: createBoard('ranking') });
const action = 'ui-control-sm';

export function RankPage() {
  const client = useQueryClient();
  // Back can recover an interrupted handoff until the destination admits it or the invitation expires.
  const [interrupted] = useState(() => (typeof window === 'undefined' ? undefined : rankTransfer.get(client)));
  const [start, setStart] = useState<Start & { key: number }>(() => ({
    key: 0,
    ...(interrupted ? { board: interrupted.value, resumed: true } : blank()),
  }));
  const library = useRankSync();
  useLayoutEffect(() => interrupted?.retire(), [interrupted]);
  return (
    <AuthoringDepartureProvider sessionBound="subject">
      <RankLibrary.Provider value={library}>
        <PreviewScope identity={start.key}>
          <RankWorkspace key={start.key} start={start} replace={(next) => setStart({ ...next, key: start.key + 1 })} />
        </PreviewScope>
      </RankLibrary.Provider>
    </AuthoringDepartureProvider>
  );
}

function RankWorkspace({ start, replace }: { start: Start; replace: (next: Start) => void }) {
  const editor = useBoardEditor(start.board);
  const { board, change, valid, undo, redo } = editor;
  const [saved, setSaved] = useState(start.saved);
  const [review, setReview] = useState(false);
  const [dialog, show] = useState<'open' | 'save' | 'trial' | 'challenge' | SnapshotChoice>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const workspace = useRef<HTMLElement>(null);
  const title = useRef<HTMLInputElement>(null);
  const savedOpener = useRef<HTMLButtonElement>(null);
  const challenge = useRef<HTMLButtonElement>(null);
  const canCompare = valid && board.items.length >= 2 && challengeFormat(board);
  const trial = useRef<HTMLButtonElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const first = useRef(true);
  const transferring = useRef<(() => void) | null>(null);
  const library = useContext(RankLibrary);
  const [stale, setStale] = useState<SavedBoard>();
  // A sync updates storage only. Preserve the open board, selection and undo history.
  useEffect(() => {
    if (!library || !saved?.owner || saved.owner !== library.account.owner) return;
    let active = true;
    void readSavedBoard(saved.id, () => active, library.account)
      .catch(() => null)
      .then((row) => {
        if (active && library.account.current()) setStale(row?.version === saved.version ? undefined : saved);
      });
    return () => {
      active = false;
    };
  }, [library, saved]);
  const changed = !!saved && stale === saved;
  const stored = !changed && saved?.board === board;
  const dirty = !stored && (board !== start.board || !!saved || !!start.saved || !!start.resumed);
  const leave = useRankDeparture(() => dirty && !transferring.current);
  const session = useSession();
  const client = useQueryClient();
  const router = useRouter();
  const hasItems = board.items.length > 0;
  const names = boardNames();
  function open(next: Start) {
    show(undefined);
    leave.requestNavigation(() => replace(next));
  }
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    reviewButton.current?.focus();
  }, [review]);

  async function discuss() {
    if (pending || transferring.current || !valid || !hasItems) return;
    const retire = rankTransfer.offer(client, board);
    if (!retire) {
      setFailed(true);
      return;
    }
    setFailed(false);
    transferring.current = retire;
    setPending(true);
    const here = router.history.location;
    function interrupted() {
      if (!workspace.current?.isConnected || transferring.current !== retire) return;
      retire?.();
      transferring.current = null;
      setPending(false);
      setFailed(true);
    }
    // A refused history push can leave navigate() unsettled. Inspect the committed history entry,
    // not loader completion, so a slow read still gets the entire lifetime of the offer.
    const check = requestAnimationFrame(() => {
      if (router.history.location === here) interrupted();
    });
    try {
      await router.navigate({
        to: '/discussions/new/$placeId',
        params: { placeId: PAGE_GLOBAL_CONTEXT },
        hash: 'rank',
      });
      if (router.history.location === here || router.state.location.hash !== 'rank') interrupted();
    } catch {
      interrupted();
    } finally {
      cancelAnimationFrame(check);
      if (transferring.current === retire) {
        transferring.current = null;
        setPending(false);
      }
    }
  }

  return (
    <section
      ref={workspace}
      inert={pending}
      className="mx-auto w-full min-w-0 max-w-5xl space-y-3 px-2 py-2 sm:space-y-6 sm:px-6 sm:py-4"
      onKeyDown={(event) => {
        if (
          dialog ||
          review ||
          event.defaultPrevented ||
          event.altKey ||
          !(event.ctrlKey || event.metaKey) ||
          event.key.toLowerCase() !== 'z'
        )
          return;
        if (
          event.target instanceof HTMLElement &&
          event.target.closest('input,textarea,[contenteditable],[role="dialog"]')
        )
          return;
        const step = event.shiftKey ? redo : undo;
        if (step) {
          event.preventDefault();
          step();
        }
      }}
    >
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <ProductHeading product="rank" />
        <p
          role="status"
          className="me-auto flex min-w-0 flex-1 basis-64 items-center gap-1.5 text-sm text-muted-foreground"
        >
          {stored ? (
            <>
              <Check className="size-4" aria-hidden />
              {saved?.owner ? libraryCopy().saved : m.rank_saved()}
            </>
          ) : changed ? (
            libraryCopy().changed
          ) : (
            m.rank_private()
          )}
        </p>
        <div className="flex min-w-0 flex-wrap items-center gap-1 sm:gap-2">
          {library ? (
            <AccountSync key={library.account.owner} adapter={library.adapter} onApplied={library.refreshed} />
          ) : null}
          {hasItems || board.title || saved ? (
            <Button
              type="button"
              variant="ghost"
              title={m.rank_new()}
              className="ui-control-sm max-sm:size-11 max-sm:p-0"
              onClick={() => open(blank())}
            >
              <Plus aria-hidden />
              <span className="max-sm:sr-only">{m.rank_new()}</span>
            </Button>
          ) : null}
          <Button type="button" variant="outline" className={action} ref={savedOpener} onClick={() => show('open')}>
            <FolderOpen aria-hidden />
            {m.rank_saved_boards()}
          </Button>
          {canCompare ? (
            <Button
              ref={challenge}
              type="button"
              variant="outline"
              className={action}
              aria-haspopup="dialog"
              onClick={() => show('challenge')}
            >
              <Shuffle aria-hidden className="max-sm:hidden" />
              {m.rank_challenge_action()}
            </Button>
          ) : null}
          <BoardFile compact answers onOpen={(board, _, answer) => open({ board, answer })} />
        </div>
      </header>
      <div className="min-w-0 space-y-2 sm:space-y-4">
        {!review && !hasItems ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label={m.board_preview_board()}>
            <BoardFormats
              current={board.kind}
              choose={(kind) => {
                if (kind !== board.kind) change({ ...createBoard(kind), title: board.title });
                title.current?.focus();
              }}
            />
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {review ? (
            <h2 className="me-auto text-xl font-semibold">{m.rank_review()}</h2>
          ) : (
            <Input
              ref={title}
              className="h-auto min-w-40 flex-1 basis-64 rounded-lg border-0 px-3 py-2 text-xl font-semibold shadow-none placeholder:text-muted-foreground md:text-2xl"
              aria-label={m.board_layout_title()}
              placeholder={m.board_layout_title()}
              maxLength={160}
              value={board.title}
              onChange={(event) => change({ ...board, title: event.currentTarget.value })}
            />
          )}
          {hasItems ? (
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {!review ? (
                <Button
                  type="button"
                  ref={trial}
                  variant="outline"
                  className={action}
                  disabled={!valid || board.items.length < 2}
                  onClick={() => show('trial')}
                >
                  <ArrowUpDown aria-hidden className="max-sm:hidden" />
                  {m.rank_trial()}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                title={m.library_copy_save()}
                className={review ? action : 'ui-control-sm max-sm:size-11 max-sm:p-0'}
                disabled={!valid}
                onClick={() => show('save')}
              >
                <Save aria-hidden />
                <span className={review ? undefined : 'max-sm:sr-only'}>{m.library_copy_save()}</span>
              </Button>
              <Button
                type="button"
                ref={reviewButton}
                className={action}
                disabled={!valid}
                onClick={() => {
                  editor.select([]);
                  setReview(!review);
                }}
              >
                {review ? (
                  <>
                    <ArrowLeft aria-hidden />
                    {m.library_collection_edit()}
                  </>
                ) : (
                  <>
                    {m.rank_review()}
                    <ArrowRight aria-hidden className="max-sm:hidden" />
                  </>
                )}
              </Button>
            </div>
          ) : null}
        </div>
        {board === start.board && start.answer && (start.answer.passed.size > 0 || start.answer.reasons.size > 0) ? (
          <p className="text-sm text-muted-foreground">{answerCopy().opened}</p>
        ) : null}
        {review ? (
          <RankReview
            board={board}
            signedIn={session.state === 'signed-in'}
            guest={session.state === 'signed-out'}
            discuss={() => void discuss()}
            pending={pending}
            failed={failed}
            stored={stored}
          />
        ) : (
          <div className="min-w-0 space-y-3">
            <BoardFields editor={editor} standalone />
            {!hasItems ? (
              <p className="text-sm text-muted-foreground">{m.rank_start_help()}</p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {names[board.kind]} · {m.rank_shortcut()}
              </p>
            )}
          </div>
        )}
      </div>
      {dialog === 'challenge' || typeof dialog === 'object' ? (
        <RankChallenge
          prior={board === start.board ? start.answer : undefined}
          board={board}
          initial={dialog === 'challenge' ? undefined : dialog}
          opener={dialog === 'challenge' ? challenge : savedOpener}
          close={() => show(undefined)}
          apply={(answer) => {
            change(answer);
            editor.select([]);
          }}
        />
      ) : null}
      {dialog === 'open' ? (
        <SavedBoards
          onCompare={canCompare ? show : undefined}
          onOpen={(row) => open({ board: row.board, saved: row })}
          close={() => show(undefined)}
          onDelete={(row) => {
            if (saved?.id === row.id && saved.owner === row.owner) setSaved(undefined);
          }}
        />
      ) : null}
      {dialog === 'save' ? (
        <SaveBoard
          board={board}
          previous={saved}
          changed={changed}
          close={() => show(undefined)}
          saved={(row) => {
            change(row.board);
            setSaved(row);
            show(undefined);
          }}
        />
      ) : null}
      {dialog === 'trial' ? (
        <PersonalRanking
          alternative
          original={board}
          opener={trial}
          close={() => show(undefined)}
          add={(next) => {
            change(next);
            editor.select([]);
            return true;
          }}
        />
      ) : null}
    </section>
  );
}

function RankReview({
  board,
  signedIn,
  guest,
  discuss,
  pending,
  failed,
  stored,
}: {
  board: SubjectBoard;
  signedIn: boolean;
  guest: boolean;
  discuss: () => void;
  pending: boolean;
  failed: boolean;
  stored: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const fileHelp = useId();
  const ids = board.items.flatMap((item) => (item.subjectId ? [item.subjectId] : []));
  const previews = usePreviews(ids);
  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div ref={root} className="min-w-0">
        <BoardLayout
          board={board}
          renderItem={(entry) => (
            <Preview
              entry={entry}
              record={previews.get(entry.subjectId)}
              placement={board.kind}
              defaults={board.style}
            />
          )}
        />
      </div>
      <div className="contents lg:sticky lg:top-24 lg:block lg:min-w-0 lg:space-y-4 lg:self-start lg:border-s lg:ps-5">
        <div className="order-first min-w-0 space-y-2">
          <Button
            type="button"
            className="ui-control h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere"
            variant="outline"
            aria-describedby={fileHelp}
            onClick={() => downloadBoardFile(board, 'editable')}
          >
            <Download aria-hidden />
            {m.rank_download()}
          </Button>
          <p id={fileHelp} className="text-sm text-muted-foreground wrap-anywhere">
            {m.rank_download_help({ file: editableBoardFilename, open: m.rank_open_file() })}
          </p>
          <div className="flex flex-wrap gap-2">
            <BoardExport board={board} root={root} />
            {ids.some(previews.error) ? (
              <Button className={action} type="button" variant="outline" onClick={() => previews.retry()}>
                {m.document_image_retry()}
              </Button>
            ) : null}
          </div>
        </div>
        <div className="min-w-0 space-y-3 border-t pt-4">
          <p className="text-sm text-muted-foreground">{signedIn ? m.rank_discuss_help() : m.rank_guest_help()}</p>
          {signedIn ? (
            <Button type="button" className="ui-control" onClick={discuss} disabled={pending}>
              {m.board_start_thread()}
              <ArrowRight aria-hidden />
            </Button>
          ) : guest ? (
            <a
              className={buttonVariants({ className: 'ui-control' })}
              target="_blank"
              rel="noopener noreferrer"
              href={websiteSignInHref('/' + getLocale() + '/discussions/new/' + PAGE_GLOBAL_CONTEXT + '#rank')}
            >
              {m.rank_sign_in()}
              <ArrowRight aria-hidden />
            </a>
          ) : (
            <p role="status">{m.board_start_unavailable()}</p>
          )}
          {signedIn && !stored ? <p className="text-sm text-muted-foreground">{m.rank_temporary_warning()}</p> : null}
          {failed ? <p role="alert">{m.board_start_unavailable()}</p> : null}
        </div>
      </div>
    </div>
  );
}
