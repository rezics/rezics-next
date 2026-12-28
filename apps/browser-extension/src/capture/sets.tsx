import { LocalPopoverContent } from '@rezics/ui/local-popover-content';
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogFooter } from '@rezics/ui/shadcn/alert-dialog';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, FolderOpen, RefreshCw, Trash2, X } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { ActionBar } from '@rezics/ui/toolbar';
import { Input } from '@rezics/ui/shadcn/input';
import { useCapture } from './services';
import { createSetBackup } from './backup';
import { Backups } from './backups';
import { SetReader } from './set-reader';
import { researchSet, sameCapture, SetChanged, type ResearchSet, type SavedClip } from './saved';
import { defaultInclusion, type ClipExportSource, type Inclusion } from './clip-export';
import { ClipOptions, ExportPreview } from './export';
import { compareSetExport } from './set-export';

export function SetList({
  picking,
  popup,
  replace,
  select,
  removed,
}: {
  picking?: boolean;
  popup?: RefObject<HTMLDivElement | null> | undefined;
  replace: boolean;
  select: (set: ResearchSet) => void;
  removed?: (set: ResearchSet) => void;
}) {
  const { listSets, writeSet } = useCapture();
  const [history, page] = useState<string[]>([]);
  const [result, show] = useState<Awaited<ReturnType<typeof listSets>>>();
  const [version, refresh] = useState(0);
  const [confirm, ask] = useState<{ set: ResearchSet; action: 'replace' | 'remove' }>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let active = true;
    fail('');
    show(undefined);
    ask(undefined);
    void listSets(history.at(-1)).then(
      (page) => {
        if (active) show(page);
      },
      () => {
        if (active) fail('Could not load sets. Refresh to try again.');
      },
    );
    return () => {
      active = false;
    };
  }, [history, listSets, version]);

  async function remove(set: ResearchSet) {
    wait(true);
    fail('');
    try {
      await writeSet({ remove: set });
      removed?.(set);
      page([]);
      heading.current?.focus();
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Could not delete the set. Refresh to try again.');
    } finally {
      wait(false);
      ask(undefined);
    }
  }

  function cancel() {
    ask(undefined);
    trigger.current?.focus();
  }

  const content = (
    <aside className="clip-sets rounded-2xl">
      <div className="row justify-between">
        <h2 tabIndex={-1} ref={heading}>
          Research sets
        </h2>
        <Button
          className="ui-touch-target"
          variant="ghost"
          size="icon-sm"
          disabled={busy}
          aria-label="Refresh research sets"
          onClick={() => refresh(version + 1)}
        >
          <RefreshCw />
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!result && !error && <p role="status">Loading sets…</p>}
      {result && !result.sets.length && (
        <p>{history.length ? 'No more sets.' : 'Select clips and choose Review to save an ordered set here.'}</p>
      )}
      {result?.sets.map((set) => (
        <div key={set.revision}>
          <div className="listing">
            <Button
              variant="ghost"
              className="entry"
              disabled={busy}
              onClick={(event) => {
                if (!replace) return select(set);
                trigger.current = event.currentTarget;
                ask({ set, action: 'replace' });
              }}
            >
              <span dir="auto">
                {set.name}
                <small>
                  {set.ids.length} {set.ids.length === 1 ? 'clip' : 'clips'}
                  {!picking && set.place && ' · Place saved'}
                </small>
              </span>
              <FolderOpen aria-hidden />
            </Button>
            {!picking && (
              <Button
                className="ui-touch-target"
                variant="ghost"
                size="icon-sm"
                disabled={busy}
                aria-label={'Delete set ' + set.name}
                onClick={(event) => {
                  trigger.current = event.currentTarget;
                  ask({ set, action: 'remove' });
                }}
              >
                <Trash2 />
              </Button>
            )}
          </div>
          {confirm?.set === set && (
            <AlertDialog
              open
              onOpenChange={(open) => {
                if (!open && !busy) cancel();
              }}
            >
              <AlertDialogContent size="sm" finalFocus={trigger}>
                <AlertDialogTitle>
                  {confirm.action === 'remove'
                    ? 'Delete this set? The clips will stay on this device.'
                    : 'Replace your current selection? Unsaved changes will be lost.'}
                </AlertDialogTitle>
                <AlertDialogFooter>
                  <Button
                    className="ui-control-sm"
                    autoFocus
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={cancel}
                  >
                    Cancel
                  </Button>
                  {confirm.action === 'remove' ? (
                    <Button
                      className="ui-control-sm"
                      variant="destructive"
                      size="sm"
                      disabled={busy}
                      onClick={() => void remove(set)}
                    >
                      Delete set
                    </Button>
                  ) : (
                    <Button
                      className="ui-control-sm"
                      size="sm"
                      onClick={() => {
                        ask(undefined);
                        select(set);
                      }}
                    >
                      Replace selection
                    </Button>
                  )}
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      ))}
      {(!!history.length || result?.more) && (
        <div className="row justify-between">
          <Button
            className="ui-control-sm"
            variant="outline"
            size="sm"
            disabled={busy || !history.length}
            onClick={() => page(history.slice(0, -1))}
          >
            Previous sets
          </Button>
          <Button
            className="ui-control-sm"
            variant="outline"
            size="sm"
            disabled={busy || !result?.more}
            onClick={() => page([...history, result!.sets.at(-1)!.key])}
          >
            More sets
          </Button>
        </div>
      )}
    </aside>
  );
  return popup ? (
    <LocalPopoverContent container={popup} keepMounted className="w-80" align="end" aria-label="Research sets">
      {content}
    </LocalPopoverContent>
  ) : (
    content
  );
}

export type Selection = { ids: string[]; set?: ResearchSet };

export function unchanged({ ids, set }: Selection) {
  return set && set.ids.length === ids.length && ids.every((id, index) => id === set.ids[index]);
}

type Interrupted = { message: string; action?: 'Review current clips' | 'Retry' };

export function SetReview({
  selection,
  change,
  back,
  open,
  webOrigin,
  returnId,
}: {
  selection: Selection;
  returnId?: string;
  change: (selection: Selection) => void;
  back: () => void;
  open: (value: SavedClip) => void;
  webOrigin: string;
}) {
  const { readSelection, writeSet } = useCapture();
  const { ids, set } = selection;
  const [snapshot, load] = useState<string[] | ResearchSet>(set && unchanged(selection) ? set : ids);
  const [changed, conflict] = useState(false);
  const [revisedNotes, noteChanges] = useState(new Set<string>());
  const [interrupted, stop] = useState<Interrupted>();
  const interruption = useRef<HTMLParagraphElement>(null);
  const [reading, read] = useState<{ index: number; part: number }>();
  const [clips, show] = useState<Map<string, SavedClip>>();
  const [options, update] = useState(new Map<string, Inclusion>());
  const [error, fail] = useState('');
  const [editing, edit] = useState(false);
  const [name, rename] = useState('');
  const [busy, wait] = useState(false);
  const [notice, report] = useState('');
  const [backup, preview] = useState<ReturnType<typeof createSetBackup>>();
  const backupButton = useRef<HTMLButtonElement>(null);
  const previous = useRef<HTMLButtonElement>(null);
  const create = useRef<HTMLButtonElement>(null);
  const rows = useRef<HTMLOListElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const focus = useRef<number | undefined>(returnId ? ids.indexOf(returnId) : undefined);

  useEffect(() => {
    let active = true;
    fail('');
    report('');
    conflict(false);
    noteChanges(new Set());
    show(undefined);
    update(new Map());
    void readSelection(snapshot).then(
      (result) => {
        if (active) show(result);
      },
      (error) => {
        if (!active) return;
        conflict(error instanceof SetChanged);
        fail(
          error instanceof SetChanged ? error.message : 'Could not read the selected clips. Your selection is intact.',
        );
      },
    );
    return () => {
      active = false;
    };
  }, [readSelection, snapshot]);

  useLayoutEffect(() => {
    if (focus.current === undefined || !clips) return;
    const item = rows.current?.children[focus.current];
    if (item instanceof HTMLElement) {
      item.focus();
      item.scrollIntoView({ block: 'nearest' });
    }
    focus.current = undefined;
  }, [ids, clips]);

  useLayoutEffect(() => {
    if (interrupted && !interruption.current?.closest('[hidden]')) {
      interruption.current?.focus();
      window.scrollTo(0, 0);
    }
  }, [interrupted]);

  const sources: ClipExportSource[] = [];
  for (const id of ids) {
    const clip = clips?.get(id);
    if (clip) sources.push({ clip, include: options.get(id) ?? defaultInclusion(clip) });
  }
  const complete = sources.length === ids.length;

  async function checkClips(signal?: AbortSignal) {
    if (busy || !clips) return false;
    const reviewing = !signal;
    if (reviewing) wait(true);
    try {
      const current = await readSelection(set && unchanged(selection) ? set : ids);
      if (signal?.aborted) return false;
      const result = compareSetExport(ids, clips, current, options);
      if (result.replaced !== undefined) {
        stop({
          message: 'Clip ' + result.replaced + ' no longer matches this capture. Choose it again in the library.',
        });
        return false;
      }
      const { choices, notes, summary, first, incomplete } = result;
      if (!reviewing) {
        if (!summary) return true;
        update(choices);
        stop({ message: summary, action: 'Review current clips' });
        return false;
      }

      fail('');
      report(
        incomplete
          ? ''
          : first === undefined
            ? 'Clips checked. Review the preview before exporting.'
            : 'Review the current copies before exporting.',
      );
      noteChanges(notes);
      update(choices);
      if (first !== undefined) focus.current = first;
      else requestAnimationFrame(() => output.current?.querySelector('textarea')?.focus());
      show(current);
      stop(undefined);
    } catch (error) {
      if (!signal?.aborted)
        stop(
          error instanceof SetChanged
            ? { message: error.message }
            : { message: 'Could not check these clips. Check storage access and retry.', action: 'Retry' },
        );
    } finally {
      if (reviewing) wait(false);
    }
    return false;
  }

  async function save(previousSet?: ResearchSet) {
    wait(true);
    fail('');
    report('');
    try {
      const next = researchSet(previousSet?.name ?? name, ids);
      if (previousSet?.place && ids.includes(previousSet.place.id)) next.place = previousSet.place;
      await writeSet({ save: next, previous: previousSet });
      change({ ids, set: next });
      edit(false);
      rename('');
      report('Set saved on this device.');
      requestAnimationFrame(() => previous.current?.focus());
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Could not save this set. Try again.');
    } finally {
      wait(false);
    }
  }

  async function prepareBackup() {
    if (!set || !unchanged(selection) || !complete || busy) return;
    wait(true);
    fail('');
    report('');
    try {
      const current = await readSelection(set);
      if (set.ids.some((id) => current.get(id)?.revision !== clips?.get(id)?.revision)) {
        show(current);
        update(new Map());
        if (current.size === ids.length) fail('A clip changed. Review the latest copies before backing up.');
        return;
      }
      preview(createSetBackup(set, current));
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Could not read the saved set. Try again.');
    } finally {
      wait(false);
    }
  }

  function arrange(index: number, move: -1 | 0 | 1) {
    const next = ids.slice();
    const [id] = next.splice(index, 1);
    if (move) next.splice(index + move, 0, id!);
    report('');
    focus.current = Math.min(index + move, next.length - 1);
    change({ ids: next, set: next.length ? set : undefined });
    if (!next.length) back();
  }

  function cancel() {
    edit(false);
    fail('');
    requestAnimationFrame(() => create.current?.focus());
  }

  if (interrupted)
    return (
      <section className="stack clip-review">
        <h1>Markdown export paused</h1>
        <strong dir="auto">{set?.name ?? 'Review selection'}</strong>
        <p role="alert" tabIndex={-1} ref={interruption}>
          {interrupted.message}
        </p>
        <div className="row">
          {interrupted.action && (
            <Button size="sm" className="ui-control-sm" disabled={busy} onClick={() => void checkClips()}>
              {interrupted.action}
            </Button>
          )}
          <Button size="sm" variant="outline" className="ui-control-sm" disabled={busy} onClick={back}>
            Back to clips
          </Button>
        </div>
      </section>
    );

  const readable = unchanged(selection) && !editing && !!clips;
  const resume = set?.place ? ids.indexOf(set.place.id) : -1;
  if (reading && set)
    return (
      <SetReader
        initial={reading}
        leave={back}
        set={set}
        saved={(set) => change({ ids, set })}
        back={(index) => {
          focus.current = index;
          read(undefined);
          show(undefined);
          load({ ...set });
        }}
      />
    );

  if (backup)
    return (
      <Backups
        setBackup={backup}
        back={() => {
          preview(undefined);
          requestAnimationFrame(() => backupButton.current?.focus());
        }}
      />
    );

  return (
    <section className="stack clip-review">
      <ActionBar label={set?.name ?? 'Review selection'} className="justify-between clip-status">
        <Button
          ref={previous}
          className="ui-control-sm"
          autoFocus
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={back}
        >
          <ArrowLeft aria-hidden /> Back to clips
        </Button>
        {!editing && complete && (
          <div className="row">
            {set && !unchanged(selection) && (
              <Button size="sm" className="ui-control-sm" disabled={busy} onClick={() => void save(set)}>
                Update set
              </Button>
            )}
            <Button
              ref={create}
              className="ui-control-sm"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                edit(true);
                report('');
                fail('');
              }}
            >
              {set ? 'Save as new' : 'Save set'}
            </Button>
          </div>
        )}
      </ActionBar>
      <div className="row justify-between">
        <div>
          <h1 dir="auto">{set?.name ?? 'Review selection'}</h1>
          <p>
            {ids.length} {ids.length === 1 ? 'clip' : 'clips'} in order
            {set && !unchanged(selection) && ' · Update the set before reading or backing up'}
          </p>
        </div>
        <div className="row">
          {set && readable && (
            <Button
              size="sm"
              className="ui-control-sm"
              disabled={busy}
              onClick={() =>
                read(resume >= 0 && set.place ? { index: resume, part: set.place.part } : { index: 0, part: 0 })
              }
            >
              {resume >= 0 && set.place
                ? 'Resume clip ' + (resume + 1) + ' · Part ' + (set.place.part + 1)
                : 'Read set'}
            </Button>
          )}
          {set && unchanged(selection) && complete && !editing && (
            <Button
              ref={backupButton}
              variant="outline"
              size="sm"
              className="ui-control-sm"
              disabled={busy}
              onClick={() => void prepareBackup()}
            >
              Back up set
            </Button>
          )}
          {complete && (
            <Button
              variant="outline"
              size="sm"
              className="ui-control-sm clip-jump"
              onClick={() => {
                output.current?.querySelector('textarea')?.focus({ preventScroll: true });
                output.current?.scrollIntoView({ block: 'start' });
              }}
            >
              Markdown <ArrowDown aria-hidden />
            </Button>
          )}
        </div>
      </div>
      {editing && complete && (
        <form
          className="stack"
          onKeyDown={(e) => {
            if (!busy && e.key === 'Escape') cancel();
          }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && name.trim()) void save();
          }}
        >
          <label className="field">
            Set name
            <Input
              autoFocus
              required
              disabled={busy}
              maxLength={80}
              value={name}
              onChange={(e) => rename(e.currentTarget.value)}
            />
          </label>
          <small>New sets start without a reading place. Anyone using this profile can read them.</small>
          <div className="row">
            <Button className="ui-control-sm" type="submit" size="sm" disabled={!name.trim() || busy}>
              Save on device
            </Button>
            <Button className="ui-control-sm" type="button" variant="ghost" size="sm" disabled={busy} onClick={cancel}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {!clips && !error && <p role="status">Reading selected clips…</p>}
      {!complete && !changed && (clips || error) && (
        <div className="row">
          {clips && <p role="alert">Some clips are missing. Retry or remove them before exporting.</p>}
          <Button
            className="ui-control-sm"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => (clips ? void checkClips() : load(set && unchanged(selection) ? { ...set } : [...ids]))}
          >
            Retry
          </Button>
        </div>
      )}
      {clips && (
        <div className="clip-composition">
          <ol ref={rows} className="clip-order">
            {ids.map((id, index) => {
              const clip = clips.get(id);
              const duplicate =
                clip &&
                ids.slice(0, index).findIndex((other) => {
                  const item = clips.get(other);
                  return item && sameCapture(item, clip);
                });
              return (
                <li key={id} tabIndex={-1}>
                  <div className="row justify-between">
                    <strong>
                      Clip {index + 1}
                      {readable && resume === index && ' · Saved place'}
                    </strong>
                    <div className="row">
                      <Button
                        className="ui-touch-target"
                        variant="ghost"
                        size="icon-sm"
                        title="Move up"
                        aria-label={'Move clip ' + (index + 1) + ' up'}
                        disabled={!index || busy}
                        onClick={() => arrange(index, -1)}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        className="ui-touch-target"
                        variant="ghost"
                        size="icon-sm"
                        title="Move down"
                        aria-label={'Move clip ' + (index + 1) + ' down'}
                        disabled={index === ids.length - 1 || busy}
                        onClick={() => arrange(index, 1)}
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        className="ui-touch-target"
                        variant="ghost"
                        size="icon-sm"
                        title="Remove from selection"
                        aria-label={'Remove clip ' + (index + 1) + ' from selection'}
                        disabled={busy}
                        onClick={() => arrange(index, 0)}
                      >
                        <X />
                      </Button>
                    </div>
                  </div>
                  {clip ? (
                    <>
                      <h3 dir="auto">{clip.title}</h3>
                      <small>
                        {clip.site} · {new Date(clip.captured).toLocaleString()}
                      </small>
                      <a href={clip.url} dir="ltr" target="_blank" rel="noreferrer noopener">
                        {clip.url}
                      </a>
                      {duplicate !== undefined && duplicate >= 0 && (
                        <p className="notice">Same source and content as clip {duplicate + 1}. Both will appear.</p>
                      )}
                      {clip.quote && (
                        <blockquote className="clip-passage rounded-e-xl" tabIndex={0} dir="auto">
                          {clip.quote.exact}
                        </blockquote>
                      )}
                      {readable && (
                        <Button
                          size="sm"
                          className="ui-control-sm my-2"
                          variant="outline"
                          disabled={busy}
                          onClick={() => read({ index, part: 0 })}
                        >
                          Read from here
                          <span className="sr-only">
                            {' '}
                            · Clip {index + 1} · {clip.title}
                          </span>
                        </Button>
                      )}
                      {revisedNotes.has(id) && !options.get(id)?.note && (
                        <p className="notice">
                          {clip.note.trim()
                            ? 'The annotation changed. Choose whether to include it again.'
                            : 'The annotation was removed.'}
                        </p>
                      )}
                      <div role="group" aria-label={'Clip ' + (index + 1) + ' · ' + clip.title}>
                        <ClipOptions
                          clip={clip}
                          include={options.get(id) ?? defaultInclusion(clip)}
                          change={(value) => update(new Map(options).set(id, value))}
                        />
                      </div>
                      <Button
                        className="ui-control-sm"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          window.scrollTo({ top: 0 });
                          open(clip);
                        }}
                      >
                        Open clip {index + 1}
                      </Button>
                    </>
                  ) : (
                    <p>Missing from this device</p>
                  )}
                </li>
              );
            })}
          </ol>
          {complete && (
            <div ref={output} className="stack clip-preview">
              <small>Markdown omits set names, tags and surrounding text. Choices reset when you leave review.</small>
              <ExportPreview sources={sources} webOrigin={webOrigin} verify={checkClips} guardSelection />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
