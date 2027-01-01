import { useDeviceVersion } from '../device-changes';
import { clipTime } from './clip-time';
import { Open, Reference } from './choice';
import { useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { AccountDestination, AccountTransfer } from './account-transfer';
import { prepareAccountClip, writeAccountClip } from './account-clip';
import { defaultInclusion } from './clip-export';
import { ClipOptions, ExportPreview } from './export';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ActionBar } from '@rezics/ui/toolbar';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ArrowLeft, Bookmark, BookOpen, Check as Saved, LocateFixed, Save, Trash2 } from 'lucide-react';
import { useCapture } from './services';
import type { SavedClip } from './saved';
import { CompareCopies } from './compare-copies';
import { ClipSource, Reader } from './reader';
import { queuePlace } from './reading';
import { Check } from '../controls';
import { Subjects } from './subjects';

export function Editor({
  initial,
  defaultOwner,
  webOrigin,
  close,
  libraryOnly,
  fromReview,
  fromQueue,
  highlight,
  openSaved,
}: {
  initial: SavedClip;
  defaultOwner?: string;
  libraryOnly?: boolean;
  fromReview: boolean;
  fromQueue: boolean;
  highlight?: number;
  openSaved: (clip: SavedClip) => void;
  webOrigin: string;
  close: (saved?: SavedClip, deleted?: boolean, finishedFrom?: SavedClip['reading']) => void;
}) {
  const { updateClip, locate, getClip, readSelection } = useCapture();
  const [comparing, compare] = useState(false);
  const comparison = useRef<HTMLButtonElement>(null);
  const [saved, remember] = useState(initial);
  const [value, set] = useState(initial);
  const destination = useContext(AccountDestination);
  const available = destination?.account.enabled && initial.mode !== 'citation' ? destination : null;
  const [owner, send] = useState(defaultOwner);
  const toAccount = !value.revision && !!available && owner === available.owner;
  useLayoutEffect(() => {
    if (owner !== available?.owner) send(undefined);
  }, [available?.owner, owner]);
  const [reading, read] = useState(highlight !== undefined || !!(fromQueue && initial.revision && initial.reading));
  const [start, setStart] = useState(highlight);
  const dirty = !value.revision || value !== saved;
  const backButton = useRef<HTMLButtonElement>(null);
  const [include, setInclude] = useState(() => defaultInclusion(initial));
  const [duplicate, setDuplicate] = useState<SavedClip>();
  const [confirm, ask] = useState<'discard' | 'delete'>();
  const [busy, setBusy] = useState(false);
  const [status, report] = useState('');
  const [error, fail] = useState('');
  const [missing, showRecovery] = useState(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const changes = useDeviceVersion('clips');
  const checked = useRef(0);
  const [conflict, setConflict] = useState<SavedClip | null>();
  const [unavailable, setUnavailable] = useState(false);
  const [retry, tryAgain] = useState(0);
  const [linking, setLinking] = useState(false);
  const tracked = saved.revision ? saved.id : duplicate?.id;

  function accept(next: SavedClip) {
    ask(undefined);
    setUnavailable(false);
    setConflict(undefined);
    set(next);
    remember(next);
    setInclude(defaultInclusion(next));
    report('');
    fail('');
  }

  const reconcile = useEffectEvent((current?: SavedClip) => {
    setUnavailable(false);
    if (duplicate) {
      setDuplicate(current);
      return;
    }
    if (current && current.revision <= saved.revision) return;
    ask(undefined);
    if (!current || dirty || reading) setConflict(current ?? null);
    else accept(current);
  });

  useEffect(() => {
    if (!tracked || busy || comparing || checked.current === changes) return;
    let active = true;
    void readSelection([tracked]).then(
      (copies) => {
        if (!active) return;
        checked.current = changes;
        reconcile(copies.get(tracked));
      },
      () => {
        if (active) setUnavailable(true);
      },
    );
    return () => {
      active = false;
    };
  }, [tracked, changes, busy, comparing, readSelection, retry]);

  const problem =
    conflict === null
      ? 'This clip was deleted in another window. Copy any edits before leaving.'
      : conflict && dirty
        ? 'This clip changed in another window. Your edits are still here.'
        : unavailable
          ? 'Could not check this saved clip.'
          : '';

  function cancel() {
    ask(undefined);
    trigger.current?.focus();
  }
  function change(fields: Partial<SavedClip>) {
    ask(undefined);
    setDuplicate(undefined);
    if (fields.note !== undefined && !fields.note.trim()) setInclude({ ...include, note: false });
    set({ ...value, ...fields });
    report('');
  }
  async function run(task: () => Promise<string>) {
    ask(undefined);
    setBusy(true);
    fail('');
    report('');
    try {
      report(await task());
      return true;
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Try again.');
      if (toAccount) window.scrollTo(0, 0);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (toAccount && available) {
      const copy = await writeAccountClip(available.account, prepareAccountClip(value, true));
      available.openAccount({ copy });
      return '';
    }
    const next = await updateClip(value, duplicate ? 'duplicate' : 'save');
    if ('duplicate' in next) {
      setDuplicate(next.duplicate);
      requestAnimationFrame(() => backButton.current?.focus());
      return '';
    }
    setDuplicate(undefined);
    setUnavailable(false);
    setConflict(undefined);
    set(next);
    remember(next);
    requestAnimationFrame(() => backButton.current?.focus({ preventScroll: true }));
    return '';
  }

  async function updateReading(change: Pick<SavedClip, 'reading' | 'highlights' | 'highlightDraft'>) {
    const next = await updateClip({ ...saved, ...change });
    if ('duplicate' in next) throw Error('Reopen the saved clip.');
    set(next);
    remember(next);
    return next;
  }

  function move(reading: SavedClip['reading']) {
    return run(async () => {
      await updateReading({ reading });
      if (!reading) {
        read(false);
        window.scrollTo(0, 0);
        return 'Removed from Read later. Your clip is still in All clips.';
      }
      return saved.reading ? '' : 'Added to Read later on this device.';
    });
  }

  function openReader() {
    fail('');
    showRecovery(false);
    report('');
    setStart(undefined);
    read(true);
  }

  function back() {
    close(saved.revision ? saved : undefined);
  }

  const backLabel =
    highlight !== undefined
      ? 'Highlights'
      : fromReview
        ? 'Back to review'
        : fromQueue
          ? 'Read later'
          : value.revision
            ? 'Saved clips'
            : 'Back';

  if (comparing)
    return (
      <CompareCopies
        target={saved}
        close={() => {
          compare(false);
          requestAnimationFrame(() => comparison.current?.focus());
        }}
        done={(next, at) => {
          set(next);
          remember(next);
          compare(false);
          setInclude(defaultInclusion(next));
          if (at !== undefined) {
            setStart(at);
            read(true);
          } else {
            report('Private annotation copied. Both clips are saved.');
            window.scrollTo(0, 0);
          }
        }}
      />
    );

  if (reading)
    return (
      <Reader
        item={saved}
        busy={busy}
        changed={conflict ?? undefined}
        error={problem || error}
        back={back}
        backLabel={backLabel}
        edit={() => {
          fail('');
          if (conflict) accept(conflict);
          read(false);
          window.scrollTo(0, 0);
        }}
        webOrigin={webOrigin}
        initialStart={start}
        refresh={accept}
        saveDraft={async (highlightDraft) => {
          await updateReading({ highlightDraft });
        }}
        saveMarks={(highlights) =>
          run(async () => {
            await updateReading({ highlights, highlightDraft: undefined });
            return '';
          })
        }
        move={move}
        finish={
          fromQueue && saved.reading && !saved.reading.finished
            ? () => {
                const reading = saved.reading!;
                void run(async () => {
                  const next = await updateReading({ reading: { ...reading, finished: true } });
                  close(next, false, reading);
                  return '';
                });
              }
            : undefined
        }
      />
    );

  const subject = value.subjectId && (
    <>
      {value.subjectHint || 'Subject'}{' '}
      {(!value.subjectHint || value.subjectTie) && <Reference id={value.subjectId} label="Subject" />}
    </>
  );

  return (
    <div className="stack clip-editor">
      <header className="clip-status">
        <ActionBar label={value.title.trim() || 'Untitled clip'} className="justify-between">
          <Button
            className="ui-control-sm"
            ref={backButton}
            autoFocus
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={(event) => {
              if (!dirty) return back();
              trigger.current = event.currentTarget;
              ask('discard');
            }}
          >
            <ArrowLeft aria-hidden />
            {backLabel}
          </Button>
          {dirty ? (
            <Button
              size="sm"
              className="ui-control-sm"
              disabled={busy || conflict !== undefined || !value.title.trim()}
              onClick={() => void run(save)}
            >
              <Save aria-hidden />
              {toAccount
                ? 'Save to account'
                : value.revision
                  ? 'Save changes'
                  : duplicate
                    ? 'Save another copy'
                    : 'Save on device'}
            </Button>
          ) : (
            !problem && (
              <span className="clip-saved" role="status">
                <Saved size={16} aria-hidden />
                Saved on device
              </span>
            )
          )}
        </ActionBar>
        {duplicate && !confirm && (
          <div className="notice" role="status">
            <strong>Already saved</strong>
            <p>
              The same content from this address is in “{duplicate.title}” from{' '}
              {new Date(duplicate.captured).toLocaleDateString()}. Saving another copy keeps both.
            </p>
            <Button
              className="ui-control-sm"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  openSaved(await getClip(duplicate.id));
                  return '';
                })
              }
            >
              Discard draft and open saved clip
            </Button>
          </div>
        )}
        {confirm && (
          <div
            className="notice stack"
            onKeyDown={(event) => {
              if (event.key === 'Escape') cancel();
            }}
          >
            <strong className="truncate" dir="auto">
              {value.title.trim() || 'Untitled clip'}
            </strong>
            {confirm === 'delete' && (
              <small dir="ltr" className="clip-delete-source">
                {saved.url} · {new Date(saved.captured).toLocaleString()}
              </small>
            )}
            <p>
              {confirm === 'delete'
                ? 'Delete the clip, highlights, drafts, notes and reading place from this profile? Sets will lose this clip. Other copies and files stay intact.'
                : 'Leave and discard unsaved changes?'}
            </p>
            <div className="row">
              <Button className="ui-control-sm" autoFocus variant="outline" size="sm" onClick={cancel}>
                Cancel
              </Button>
              <Button
                className="ui-control-sm"
                variant="destructive"
                size="sm"
                onClick={() =>
                  confirm === 'delete'
                    ? void run(async () => {
                        await updateClip(value, 'delete');
                        close(value, true);
                        return '';
                      })
                    : back()
                }
              >
                {confirm === 'delete' ? 'Delete' : 'Discard'}
              </Button>
            </div>
          </div>
        )}
        {!value.title.trim() && !confirm && <p role="alert">Enter a title in Edit citation to save this clip.</p>}
        {problem && !confirm && (
          <div className="notice stack" role="alert">
            {problem}
            {conflict && (
              <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => accept(conflict)}>
                Discard edits and open current clip
              </Button>
            )}
            {unavailable && (
              <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => tryAgain(retry + 1)}>
                Retry reading clip
              </Button>
            )}
          </div>
        )}
        {error && !confirm && !problem && <div role="alert">{error}</div>}
        {status && !confirm && <p role="status">{status}</p>}
      </header>
      <fieldset disabled={busy} className="stack">
        {!value.revision && available && (
          <div className="stack">
            <div className="row" role="group" aria-label="Save destination">
              <Button
                size="sm"
                variant="outline"
                className="ui-control-sm"
                aria-pressed={toAccount}
                onClick={() => {
                  send(available.owner);
                  setDuplicate(undefined);
                  fail('');
                }}
              >
                My account
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="ui-control-sm"
                aria-pressed={!toAccount}
                onClick={() => {
                  send(undefined);
                  fail('');
                }}
              >
                On this device
              </Button>
            </div>
            <small>
              {toAccount
                ? 'Check the title, words, annotation and tags before syncing. Addresses, source details, surrounding text and Subject links stay out. Choose this device to keep the complete source.'
                : 'Keep this clip and its source in this browser profile.'}
            </small>
          </div>
        )}
        <ClipSource item={value} />
        {!!value.revision && !dirty && !problem && available && <AccountTransfer item={value} />}
        {value.markdown && (
          <div className="row">
            {!value.revision ? (
              <Check checked={!!value.reading} set={(add) => change({ reading: add ? queuePlace() : undefined })}>
                Add to Read later
              </Check>
            ) : (
              <Button
                className="ui-control-sm"
                size="sm"
                variant="outline"
                disabled={dirty || !!problem}
                onClick={openReader}
              >
                <BookOpen aria-hidden />
                {missing
                  ? 'Open offline copy'
                  : value.reading?.start !== undefined
                    ? 'Resume saved place'
                    : value.reading?.part
                      ? 'Resume part ' + (value.reading.part + 1)
                      : 'Read saved copy'}
              </Button>
            )}
            {!!value.revision && !value.reading && (
              <Button
                className="ui-control-sm"
                size="sm"
                variant="outline"
                disabled={dirty || !!problem}
                onClick={() => void move(queuePlace())}
              >
                <Bookmark aria-hidden /> Add to Read later
              </Button>
            )}
            {!!value.revision && (
              <Button
                ref={comparison}
                className="ui-control-sm"
                size="sm"
                variant="outline"
                disabled={dirty || !!problem}
                onClick={() => {
                  fail('');
                  report('');
                  ask(undefined);
                  compare(true);
                }}
              >
                Compare copies
              </Button>
            )}
            {value.revision > 0 && value.reading && <small>In Read later</small>}
            {value.highlightDraft && <small>Open the saved copy to finish your highlight draft.</small>}
            {!value.revision && fromQueue && (
              <small>
                From a file. Check the source and passage before saving in this profile.
                {value.reading && value.reading.part > 0 && ' Resume at part ' + (value.reading.part + 1) + '.'}
              </small>
            )}
          </div>
        )}
        {!value.markdown && <small>Citation only. Capture a passage or article to read offline.</small>}
        {value.quote && (
          <div>
            <blockquote className="clip-passage rounded-e-xl" dir="auto" tabIndex={0}>
              {value.quote.exact}
            </blockquote>
            <div className="row clip-find">
              {libraryOnly ? (
                <small>To find this passage, open its source and use Connect in the side panel.</small>
              ) : (
                <Button
                  className="ui-control-sm"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void run(async () => {
                      showRecovery(false);
                      try {
                        const quote = value.quote!;
                        const match = await locate(value.url, quote);
                        if (!quote.prefix && !quote.suffix)
                          return 'One match selected. No surrounding text was saved for comparison.';
                        return match.contextDiffers
                          ? 'One match selected. The surrounding text differs. Check the section.'
                          : 'Passage selected in the current page.';
                      } catch (problem) {
                        showRecovery(true);
                        throw problem;
                      }
                    })
                  }
                >
                  <LocateFixed aria-hidden />
                  Find passage
                </Button>
              )}
              {missing && value.revision > 0 && (
                <div className="stack">
                  <p>Keep reading the saved copy offline. To keep a changed version too, use New clip on that page.</p>
                  {dirty && <small>Save your edits first.</small>}
                </div>
              )}
            </div>
            {(value.quote.prefix || value.quote.suffix) && (
              <NativeDisclosure label="Surrounding text">
                <p>
                  {value.quote.prefix}{' '}
                  <mark>
                    {value.quote.exact.slice(0, 120)}
                    {value.quote.exact.length > 120 ? '…' : ''}
                  </mark>{' '}
                  {value.quote.suffix}
                </p>
                <small>Open Connect on the source tab to find the passage. Only matching text is selected.</small>
              </NativeDisclosure>
            )}
          </div>
        )}
        {value.markdown && !value.quote && (
          <pre className="raw box" tabIndex={0}>
            {value.markdown}
          </pre>
        )}
        <div className="clip-sections">
          <NativeDisclosure label="Edit citation" open={!initial.title.trim() || undefined}>
            <div className="stack">
              <small>Clipped {clipTime(value.captured)}</small>
              {(['title', 'author', 'site', 'published'] as const).map((field) => (
                <label className="field" key={field}>
                  {{ title: 'Title', author: 'Author', site: 'Publication', published: 'Published' }[field]}
                  <Input
                    required={field === 'title'}
                    value={value[field]}
                    maxLength={512}
                    onChange={(e) => change({ [field]: e.currentTarget.value })}
                  />
                </label>
              ))}

              {value.title.trim() && (
                <Open href={'https://www.google.com/search?q=' + encodeURIComponent(value.title.trim().toWellFormed())}>
                  Google title
                </Open>
              )}
            </div>
          </NativeDisclosure>
          <NativeDisclosure
            label={value.subjectId ? 'Linked Subject' : 'Link a Subject'}
            onToggle={(event) => {
              setLinking(event.currentTarget.open);
              if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: 'nearest' });
            }}
          >
            <Subjects
              webOrigin={webOrigin}
              clip={value}
              active={linking}
              pendingLink={saved.subjectId !== value.subjectId}
              setId={(subjectId, subjectHint, subjectTie) => change({ subjectId, subjectHint, subjectTie })}
            />
          </NativeDisclosure>
          {subject && <small dir="auto">{subject}</small>}
          <NativeDisclosure
            label="Copy for Notes, share or download"
            onToggle={(event) => {
              if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: 'nearest' });
            }}
          >
            <div className="stack">
              <ClipOptions clip={value} include={include} change={setInclude} />
              <small>Exports omit tags and surrounding text.</small>
              <ExportPreview sources={[{ clip: value, include }]} webOrigin={webOrigin} />
            </div>
          </NativeDisclosure>
        </div>
        <label className="field">
          Private annotation
          <Textarea
            rows={3}
            maxLength={32_768}
            value={value.note}
            placeholder="Add a thought or question…"
            onChange={(e) => change({ note: e.currentTarget.value })}
          />
        </label>
        <label className="field">
          Tags
          <Input
            maxLength={256}
            value={value.tags}
            placeholder="Research, books"
            onChange={(e) => change({ tags: e.currentTarget.value })}
          />
        </label>

        <small>
          {toAccount
            ? 'Keep private links, sign-in details and conversations out of this clip.'
            : 'Anyone using this browser profile can read saved device clips, annotations and surrounding text.'}
        </small>
        {!!value.revision && !problem && (
          <Button
            className="ui-control-sm"
            variant="destructive"
            size="sm"
            onClick={(event) => {
              trigger.current = event.currentTarget;
              ask('delete');
            }}
          >
            <Trash2 aria-hidden />
            Delete local clip
          </Button>
        )}
      </fieldset>
    </div>
  );
}
