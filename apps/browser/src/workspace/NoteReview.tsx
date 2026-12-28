import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Check } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { errorText, type Workspace } from './library';
import type { Companion } from '@rezics/account-sync/companion';
import { accountNote, saveAccountNote } from './account-library';
import { hasNoteContent, NoteChanged, noteTitleLimit, saveNote, type ResearchNote } from './note-library';
import { ReferenceLabel } from './NoteReferences';
import { noteReferences, sameReference } from './note-references';
import { chosen, reviewParts, type Choice, type Review } from './note-review';

function Compare({ part, change }: { part: Choice; change: (value: Choice) => void }) {
  const title = part.field === 'title';
  const description = useId();
  return (
    <fieldset className="min-w-0 border-t pt-2">
      <legend className="pe-2 text-base font-semibold">{part.label}</legend>
      <div className="grid gap-3 md:grid-cols-2">
        {(['draft', 'saved'] as const).map((side) => (
          <div className="min-w-0" key={side}>
            <Button
              className="ui-control"
              variant={part.selected === side ? 'secondary' : 'outline'}
              aria-pressed={part.selected === side}
              aria-describedby={description + side}
              onClick={() => change({ ...part, selected: side })}
            >
              {part.selected === side && <Check />}
              {side === 'draft' ? 'Your draft' : 'Saved note'}
            </Button>
            <div id={description + side} dir="auto" className="mt-2 whitespace-pre-wrap wrap-anywhere">
              {part[side] || <small>{title ? 'No title' : 'No text'}</small>}
            </div>
          </div>
        ))}
      </div>
      {part.field && (
        <div className="mt-3 grid gap-2">
          <Button
            variant="outline"
            className="ui-control justify-self-start"
            aria-pressed={part.selected === 'custom'}
            onClick={() => change({ ...part, selected: 'custom', custom: part.custom ?? part.draft })}
          >
            {part.selected === 'custom' && <Check />} {title ? 'Write a title' : 'Combine text'}
          </Button>
          {part.selected === 'custom' && (
            <Textarea
              dir="auto"
              aria-label={'Combined ' + part.label.toLowerCase()}
              className="max-h-[55dvh] font-normal"
              maxLength={title ? noteTitleLimit : undefined}
              onFocus={(event) => event.target.scrollIntoView({ block: 'nearest' })}
              value={part.custom}
              onChange={(e) =>
                change({ ...part, custom: title ? e.target.value.replaceAll('\n', ' ') : e.target.value })
              }
            />
          )}
        </div>
      )}
      {!part.selected && <p className="mt-2">Both versions changed. Choose which text to use.</p>}
    </fieldset>
  );
}

export function NoteReview({
  original,
  draft,
  review,
  account,
  space,
  current,
  close,
}: {
  original: ResearchNote;
  draft: ResearchNote;
  review: Review;
  account?: Companion;
  space?: Workspace;
  current?: ResearchNote;
  close: (saved: boolean) => void;
}) {
  const { saved, links } = review;
  const [parts, setParts] = useState(() => reviewParts(original, draft, saved));
  const [preview, showResult] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, report] = useState<unknown>();
  const heading = useRef<HTMLHeadingElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const references = useMemo(() => {
    const base = new Set(original.references);
    const local = new Set(draft.references);
    const stored = new Set(saved.references);
    return links.map((link) => {
      const added = !base.has(link.id);
      const both = local.has(link.id) && stored.has(link.id);
      const missing = !link.item && !stored.has(link.id);
      const source = added
        ? local.has(link.id)
          ? 'Added in your draft'
          : 'Added in saved note'
        : local.has(link.id)
          ? 'Removed from saved note'
          : 'Removed from your draft';
      const detail = missing ? 'Link unavailable' : both ? 'In both versions' : source;
      return { link, detail, missing, keep: !missing && (both || added) };
    });
  }, [original, draft, saved, links]);
  const [selected, pick] = useState(() => new Set(references.filter((r) => r.keep).map((r) => r.link.id)));
  const kept = links.filter((link) => selected.has(link.id));
  const unresolved = parts.some((part) => chosen(part) === undefined);
  const name = chosen(parts[0])?.trim() ?? '';
  const body = parts.slice(1).map(chosen).join('');
  const empty = !hasNoteContent({ name, body });
  const blocked = useMemo(() => {
    if (!space) return 'This workspace was removed. Cancel to return to your draft.';
    if (!current) return 'This note was removed. Cancel to return to your draft.';
    if (account)
      return accountNote(current) === accountNote(saved)
        ? undefined
        : 'This note changed again. Cancel and review the latest version.';
    // The fresh read can be ahead of the last storage notification. Only compare later snapshots.
    if (space === review.observed) return;
    if (current.updated !== saved.updated) return 'This note changed again. Cancel and review the latest version.';
    const now = noteReferences(
      space,
      links.map((link) => link.id),
    );
    if (links.some((link) => !sameReference(link, now.get(link.id))))
      return 'A reference changed. Cancel and review the note again.';
  }, [space, current, review, saved, links, account]);
  const message = blocked || (failure ? errorText(failure) : undefined);
  const outdated = !!blocked || failure instanceof NoteChanged;
  useEffect(() => {
    heading.current?.focus();
    window.scrollTo(0, 0);
  }, [preview]);
  useEffect(() => {
    if (message) alert.current?.focus();
  }, [message]);

  async function save() {
    if (!space || outdated || pending || unresolved || empty) return;
    setPending(true);
    report(undefined);
    try {
      const value = { name, body, references: kept.map((link) => link.id) };
      if (account) await saveAccountNote(account, value, saved);
      else await saveNote(space.id, value, saved, { links: kept });
      close(true);
    } catch (e) {
      report(e);
      setPending(false);
    }
  }

  return (
    <main
      className="work"
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') event.preventDefault();
        if (event.key !== 'Escape' || pending || event.repeat) return;
        event.preventDefault();
        if (preview) showResult(false);
        else close(false);
      }}
    >
      <header className="section-head">
        <h1 tabIndex={-1} ref={heading}>
          {preview ? 'Check result' : 'Review changes'}
        </h1>
        <Button variant="ghost" className="ui-control" disabled={pending} onClick={() => close(false)}>
          Cancel
        </Button>
      </header>
      {!outdated && (
        <p>
          {preview ? 'Saving updates the original note in ' : 'Choose the text and references to keep in '}
          <bdi>{account || space === review.observed ? review.spaceName : space?.name}</bdi>.{' '}
          {preview
            ? account
              ? 'Other linked browsers receive the update when sync runs.'
              : 'Saved tabs will still open this note.'
            : 'Cancel returns to your draft.'}
        </p>
      )}
      {message && (
        <p className="mt-3" role="alert" tabIndex={-1} ref={alert}>
          {message}
        </p>
      )}
      {preview ? (
        <section className="grid min-w-0 gap-3 border-t pt-4" aria-label="Result">
          <h2 dir="auto">{name || <small>No title</small>}</h2>
          <div dir="auto" className="text-base leading-relaxed whitespace-pre-wrap wrap-anywhere">
            {body || <small>No text</small>}
          </div>
        </section>
      ) : (
        <section className="grid min-w-0 gap-5" aria-label="Compare text">
          {parts.every((part) => typeof part === 'string') && <p>Both versions have the same title and text.</p>}
          {parts.map(
            (part, index) =>
              typeof part !== 'string' && (
                <Compare key={index} part={part} change={(next) => setParts(parts.with(index, next))} />
              ),
          )}
        </section>
      )}
      {references.length > 0 && (
        <section className="min-w-0 border-t pt-4">
          <h2>References ({kept.length})</h2>
          {preview ? (
            <ul className="divide-y">
              {kept.map((link) => (
                <li key={link.id} className="py-2">
                  <ReferenceLabel link={link} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="divide-y">
              {references.map(({ link, detail, missing }) => (
                <Label key={link.id} className="min-w-0 py-3">
                  <Checkbox
                    checked={selected.has(link.id)}
                    onFocus={(event) => event.target.closest('label')?.scrollIntoView({ block: 'nearest' })}
                    disabled={missing}
                    onCheckedChange={(checked) => {
                      const next = new Set(selected);
                      if (checked) next.add(link.id);
                      else next.delete(link.id);
                      pick(next);
                    }}
                  />
                  <span className="min-w-0">
                    <ReferenceLabel link={link} />
                    <small className="leading-snug">{detail}</small>
                  </span>
                </Label>
              ))}
            </div>
          )}
        </section>
      )}
      <footer className="mt-4 border-t pt-3">
        {!unresolved && empty && <p role="alert">Write a note or enter a title.</p>}
        <div className="actions justify-end">
          {preview ? (
            <>
              <Button className="ui-control" variant="outline" disabled={pending} onClick={() => showResult(false)}>
                Back
              </Button>
              <Button className="ui-control" disabled={outdated || pending} onClick={save}>
                {pending ? 'Saving…' : 'Save to this note'}
              </Button>
            </>
          ) : (
            <Button className="ui-control" disabled={outdated || unresolved || empty} onClick={() => showResult(true)}>
              Review result
            </Button>
          )}
        </div>
      </footer>
    </main>
  );
}
