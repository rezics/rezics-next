import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Companion } from '@rezics/account-sync/companion';
import { AccountEditor, AccountShelf, type OpenCopy } from './account-library';
import { AccountDestination } from './account-transfer';
import type { CaptureMode } from '@rezics/web-clipper';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowRight, BookOpen, Highlighter, Link2, PanelsTopLeft, Quote } from 'lucide-react';
import type { Intent } from '../connect';
import { useCapture } from './services';
import type { FicTab } from './browser';
import { readingLocale } from './reading-locale';
import { FicTransfer } from './fic-transfer';
import { ficLabels } from './fic-labels';
import { Editor } from './editor';
import { draft, type SavedClip } from './saved';
import { Saved } from './list';
import { readingChange, type ReadingChange } from './inbox';
import { Subjects } from './subjects';
import { Templates } from './templates';
import './styles.css';

type View = 'new' | 'saved' | 'subjects';
type Props = {
  account?: Companion;
  active?: boolean;
  webOrigin: string;
  libraryOnly?: boolean;
  initialAction?: CaptureMode | 'saved' | 'subjects';
  initialClip?: SavedClip;
  request?: Intent;
  onHandled?: () => void;
};

const choices = [
  { mode: 'selection', icon: Highlighter, label: 'Selected passage', hint: 'Highlight text on the page first.' },
  { mode: 'article', icon: BookOpen, label: 'Article', hint: 'Keep the text for offline reading.' },
  { mode: 'citation', icon: Quote, label: 'Citation only', hint: 'Keep the source details without the text.' },
  { mode: 'template', icon: PanelsTopLeft, label: 'Site template', hint: 'Choose which parts of a site to capture.' },
  { mode: 'fic', icon: Link2, label: ficLabels.title, hint: ficLabels.hint },
  { mode: 'template', icon: PanelsTopLeft, label: 'Site template', hint: 'Choose which parts of a site to capture.' },
] as const;

export function Capture({
  active = true,
  account,
  webOrigin,
  libraryOnly,
  initialAction,
  initialClip,
  request,
  onHandled,
}: Props) {
  const { readPage, readFicTab } = useCapture();
  const [fic, reviewFic] = useState<Promise<FicTab>>();
  const linkButton = useRef<HTMLButtonElement>(null);
  const [view, show] = useState<View>(
    libraryOnly ? 'saved' : initialAction === 'saved' || initialAction === 'subjects' ? initialAction : 'new',
  );
  const [preferred, prefer] = useState(initialAction);
  const [tabId, target] = useState<number>();
  const [current, open] = useState(initialClip);
  const [defaultOwner, preferAccount] = useState<string>();
  const [shelf, setShelf] = useState<string>();
  const [selected, select] = useState<OpenCopy>();
  const owner = account?.ready ? account.owner : null;
  const activeOwner = useRef(owner);
  const personal = !!owner && (shelf === undefined || shelf === owner);
  const own = selected?.copy.owner === owner ? selected : undefined;
  useLayoutEffect(() => {
    if (!active || activeOwner.current !== owner) reviewFic(undefined);
    if (activeOwner.current !== owner) setShelf(undefined);
    activeOwner.current = owner;
    if (selected && !own) select(undefined);
    if (owner !== defaultOwner && defaultOwner) preferAccount(undefined);
  }, [active, owner, selected, own, defaultOwner]);
  function openAccount(next: OpenCopy) {
    if (next.copy.owner !== activeOwner.current) return;
    open(undefined);
    preferAccount(undefined);
    setFromQueue(false);
    setFromReview(false);
    setShelf(next.copy.owner);
    jump(undefined);
    show('saved');
    select(next);
    window.scrollTo(0, 0);
  }
  const [highlight, jump] = useState<number>();
  const [fromQueue, setFromQueue] = useState(false);
  const [fromReview, setFromReview] = useState(false);
  const [receipt, setReceipt] = useState<ReadingChange>();
  const [returnId, setReturnId] = useState(initialClip?.id);
  const opener = useRef<HTMLButtonElement | null>(null);
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  const [template, configure] = useState<boolean | undefined>(initialAction === 'template' || undefined);
  const templateHeading = useRef<HTMLHeadingElement>(null);
  const warning = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) warning.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  // A context-menu request chooses the next action. It cannot replace an open draft or read the page.
  useEffect(() => {
    if (!request || current || own || busy) return;
    reviewFic(undefined);
    show(request.action === 'saved' ? 'saved' : 'new');
    setReturnId(undefined);
    target(request.action === 'saved' ? undefined : request.tabId);
    prefer(request.action);
    if (request.action === 'template') configure(true);
    else if (template) configure(false);
    fail('');
    onHandled?.();
    window.scrollTo({ top: 0 });
  }, [busy, current, own, request, template, onHandled]);

  async function preview(command: Parameters<typeof readPage>[0]) {
    opener.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
    setBusy(true);
    fail('');
    try {
      const reading = await readPage(command, tabId);
      preferAccount(owner && account?.enabled && owner === activeOwner.current ? owner : undefined);
      open(draft(reading));
      target(undefined);
      window.scrollTo({ top: 0 });
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Could not read this page.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccountDestination.Provider value={owner && account ? { account, owner, openAccount } : null}>
      <div className="clipper">
        {(current || own) && request && (
          <div className="notice stack mb-4" role="status">
            <p>Close this clip to continue with the new menu request.</p>
            <Button className="ui-control-sm" variant="outline" size="sm" onClick={onHandled}>
              Dismiss request
            </Button>
          </div>
        )}
        <div hidden={!!current || !!own} className="stack">
          {!libraryOnly && (
            <>
              <nav className="row justify-between" aria-label="Clipper tools">
                {(['new', 'saved', 'subjects'] as const).map((id) => (
                  <Button
                    className="ui-control-sm"
                    key={id}
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    aria-pressed={view === id}
                    onClick={() => {
                      reviewFic(undefined);
                      show(id);
                      setReturnId(undefined);
                      target(undefined);
                      prefer(undefined);
                      if (template) configure(false);
                      fail('');
                    }}
                  >
                    {id === 'new' ? 'New clip' : id === 'saved' ? 'Saved' : 'Subjects'}
                  </Button>
                ))}
              </nav>

              <section className="stack" hidden={view !== 'new'}>
                {template !== undefined && (
                  <div className="stack" hidden={!template}>
                    <div className="row justify-between">
                      <h1 ref={templateHeading} tabIndex={-1}>
                        Site template
                      </h1>
                      <Button
                        className="ui-control-sm"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          configure(false);
                          fail('');
                        }}
                      >
                        All options
                      </Button>
                    </div>
                    <Templates tabId={tabId} preview={(value) => preview({ kind: 'template', template: value })} />
                    {template && error && (
                      <div ref={warning} role="alert">
                        {error}
                      </div>
                    )}
                  </div>
                )}
                {active && fic && (
                  <FicTransfer
                    initial={fic}
                    webOrigin={webOrigin}
                    close={() => {
                      reviewFic(undefined);
                      target(undefined);
                      requestAnimationFrame(() => linkButton.current?.focus());
                    }}
                  />
                )}
                {!template && !fic && (
                  <>
                    <div>
                      <h1>Preview a clip</h1>
                      <p>
                        {owner && account?.enabled
                          ? 'Review the text, then save to your account or this device.'
                          : 'Review the source before saving on this device.'}
                      </p>
                    </div>
                    <div>
                      {choices.map(({ mode, icon: Icon, label, hint }) => (
                        <div key={mode}>
                          <div className="listing">
                            <Button
                              ref={mode === 'fic' ? linkButton : undefined}
                              lang={mode === 'fic' ? readingLocale : undefined}
                              className="entry clip-action"
                              variant="ghost"
                              disabled={busy}
                              data-preferred={preferred === mode}
                              onClick={() => {
                                if (mode === 'fic') {
                                  prefer(undefined);
                                  fail('');
                                  reviewFic(readFicTab(tabId));
                                  return;
                                }
                                prefer(mode);
                                if (mode === 'template') {
                                  configure(true);
                                  requestAnimationFrame(() => templateHeading.current?.focus());
                                  fail('');
                                } else void preview({ kind: mode });
                              }}
                            >
                              <Icon aria-hidden />
                              <span className="flex-1">
                                <strong>{label}</strong>
                                <small>{hint}</small>
                              </span>
                              <ArrowRight aria-hidden />
                            </Button>
                          </div>
                          {preferred === mode && error && (
                            <div ref={warning} role="alert">
                              {error}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                    {busy && <p role="status">Reading page…</p>}
                  </>
                )}
                {!fic && <small>Connect reads the active page only when you request it.</small>}
              </section>

              <section className="stack" hidden={view !== 'subjects'}>
                <h1>Find a Subject</h1>
                <Subjects webOrigin={webOrigin} />
              </section>
            </>
          )}
          {view === 'saved' && owner && account && (
            <>
              <nav className="row" aria-label="Saved in">
                <Button
                  className="ui-control-sm"
                  size="sm"
                  variant="outline"
                  aria-pressed={personal}
                  onClick={() => setShelf(owner)}
                >
                  My account
                </Button>
                <Button
                  className="ui-control-sm"
                  size="sm"
                  variant="outline"
                  aria-pressed={!personal}
                  onClick={() => setShelf('device')}
                >
                  On this device
                </Button>
              </nav>
              {personal && (
                <AccountShelf
                  key={owner}
                  account={account}
                  owner={owner}
                  open={openAccount}
                  activeId={own?.copy.id}
                  libraryOnly={libraryOnly}
                />
              )}
            </>
          )}
          <Saved
            active={view === 'saved' && !personal}
            editing={!!current}
            returnId={returnId}
            receipt={receipt}
            setReceipt={setReceipt}
            open={(item, later, start) => {
              preferAccount(undefined);
              jump(start);
              setFromQueue(later);
              open(item);
            }}
            openReviewClip={(clip) => {
              preferAccount(undefined);
              setFromReview(true);
              open(clip);
            }}
            webOrigin={webOrigin}
            libraryOnly={libraryOnly}
          />
        </div>
        {own && account && (
          <AccountEditor
            key={own.copy.id}
            account={account}
            initial={own}
            close={() => select(undefined)}
            webOrigin={webOrigin}
          />
        )}
        {current && (
          <Editor
            key={current.id}
            initial={current}
            defaultOwner={defaultOwner}
            fromReview={fromReview}
            highlight={highlight}
            fromQueue={fromQueue}
            libraryOnly={libraryOnly}
            openSaved={open}
            webOrigin={webOrigin}
            close={(saved, deleted, finishedFrom) => {
              setReceipt(saved && finishedFrom ? readingChange(saved, finishedFrom) : undefined);
              open(undefined);
              preferAccount(undefined);
              setFromReview(false);
              setFromQueue(false);
              jump(undefined);
              if (saved) {
                setShelf('device');
                setReturnId(deleted || (fromQueue && !saved.reading) ? undefined : saved.id);
                show('saved');
              } else if (!request) {
                requestAnimationFrame(() => opener.current?.focus());
              }
            }}
          />
        )}
      </div>
    </AccountDestination.Provider>
  );
}
