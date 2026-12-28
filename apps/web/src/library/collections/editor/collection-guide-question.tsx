import { readingStop, sameReadingStop, sameResource } from '@rezics/operations/resource';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { memberTarget } from '../collection-resource';
import { shelfEvent } from '../reader/collection-public-reading/reading-shelf';
import { shelfLabels } from '../reader/collection-public-reading/reading-shelf-labels';
import { savedSessions } from '../reader/collection-public-reading/session-notes';
import { readingTarget } from '../reading-schedule';
import type { GuideReview } from './collection-guide-review';
import { questionLabels } from './collection-guide-question-labels';
import { collectionTextIssue, collectionTextLimits } from './collection-text-input';
import { copyPlacement, type CollectionCopySelection } from './collection-private-copy';

// A local save belongs to the public occurrence. Only offer it at the intersection
// of the owner's surviving pairs and the checked, natively ordered selection.
export function guideQuestions(guide: GuideReview, selection: CollectionCopySelection, shelf: string | null) {
  const questions = new Map<string, string>();
  const sessions = savedSessions(shelf);
  if (!sessions?.length) return questions;
  for (const { id, target } of selection.members) {
    const pair = guide.readings.find((entry) => entry.current?.id === id);
    if (!pair?.inPlan || pair.destinationChanged || !pair.current) continue;
    const destination = pair.current.destination;
    if (destination && (destination.state !== 'available' || destination.originUnavailable)) continue;
    const assignment = readingTarget(pair.current.note);
    if (!assignment) continue;
    const stop = readingStop(selection.sourceCollectionId, { ...pair.current, target }, assignment);
    const saved = sessions.find((row) => row.collectionId === selection.sourceCollectionId && row.id === id);
    if (
      stop &&
      saved &&
      sameReadingStop(stop, saved) &&
      saved.day === assignment.day &&
      saved.question.trim() &&
      !saved.question.includes('\0')
    )
      questions.set(id, saved.question);
  }
  return questions;
}

export function sameGuidePair(previous: GuideReview, fresh: GuideReview, id: string) {
  if (
    previous.sourceTitle !== fresh.sourceTitle ||
    previous.planRevision !== fresh.planRevision ||
    previous.currentRevision !== fresh.currentRevision
  )
    return false;
  const before = previous.readings.find((row) => row.current?.id === id);
  const after = fresh.readings.find((row) => row.current?.id === id);
  if (!before?.current || !after?.current || !after.inPlan || after.destinationChanged) return false;
  const target = memberTarget(before.current);
  const current = memberTarget(after.current);
  return (
    before.position === after.position &&
    before.personalNote === after.personalNote &&
    !!target &&
    !!current &&
    sameResource(target, current) &&
    before.current.note === after.current.note &&
    copyPlacement(before.current.destination) === copyPlacement(after.current.destination)
  );
}

export function GuideQuestion({
  account,
  question,
  occurrence,
  note,
  change,
  checkPair,
  currentQuestion,
}: {
  account: boolean;
  question: string;
  occurrence: string;
  note: string;
  change: (note: string) => void;
  checkPair: () => Promise<boolean>;
  currentQuestion: () => string | undefined;
}) {
  const labels = questionLabels[getLocale()];
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [changed, setChanged] = useState(false);
  const [added, setAdded] = useState<{ before: string; after: string }>();
  const latest = useRef(note);
  latest.current = note;
  const trigger = useRef<HTMLButtonElement>(null);
  const combined = note ? note + '\n' + question : question;
  const duplicate = ('\n' + note + '\n').includes('\n' + question + '\n');
  const issue = collectionTextIssue('note', combined);

  const notice = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (changed && document.activeElement === document.body) notice.current?.focus();
  }, [changed]);
  useEffect(() => {
    if (!open || changed) return;
    const check = () => {
      if (currentQuestion() !== question) setChanged(true);
    };
    window.addEventListener('storage', check);
    window.addEventListener(shelfEvent, check);
    return () => {
      window.removeEventListener('storage', check);
      window.removeEventListener(shelfEvent, check);
    };
  }, [open, changed, question, currentQuestion]);

  async function review(button: HTMLButtonElement, append: boolean) {
    if (checking) return;
    setChecking(true);
    const valid = await checkPair();
    setChecking(false);
    if (!valid || !button.isConnected) return;
    if (currentQuestion() !== question) {
      setChanged(true);
      return;
    }
    if (!append) setOpen(true);
    else if (latest.current === note && !issue) {
      setAdded({ before: note, after: combined });
      change(combined);
      setOpen(false);
      trigger.current?.focus();
    }
  }

  const undo = added && note === added.after ? added : undefined;
  if (!undo) {
    // A browser answer must never create a schedule or become part of a prompt.
    if (duplicate || readingTarget(combined) || readingTarget(note)) return null;
    if (changed)
      return (
        <p ref={notice} tabIndex={-1} role="alert">
          {account ? m.collection_transfer_changed() : labels.changed}
        </p>
      );
  }
  return (
    <div className="mt-1 space-y-1" aria-busy={checking}>
      {undo && (
        <span className="me-2" role="status">
          {labels.added}
        </span>
      )}
      <Button
        ref={trigger}
        type="button"
        variant="link"
        className="ui-control h-auto max-w-full justify-start px-0 text-start whitespace-normal"
        aria-expanded={undo ? undefined : open}
        aria-disabled={checking}
        onClick={(event) => {
          if (checking) return;
          if (undo) {
            change(undo.before);
            setAdded(undefined);
          } else if (open) setOpen(false);
          else void review(event.currentTarget, false);
        }}
      >
        {undo ? m.editor_undo() : account ? shelfLabels().question : labels.review}
        {!undo && <ChevronDown aria-hidden className={open ? 'rotate-180' : ''} />}
        <span className="sr-only"> · {occurrence}</span>
      </Button>
      {open && !undo && (
        <>
          <p className="border-s-2 ps-3 whitespace-pre-wrap">
            <bdi>{question}</bdi>
          </p>
          <p className="text-sm text-muted-foreground">{labels.scope}</p>
          {issue ? (
            <p role="alert" className="text-sm text-destructive">
              {issue === 'nul'
                ? m.library_collection_text_input_nul()
                : m.library_collection_text_input_limit({ limit: collectionTextLimits.note })}
            </p>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              aria-disabled={checking}
              onClick={(event) => void review(event.currentTarget, true)}
            >
              {labels.append}
              <span className="sr-only"> · {occurrence}</span>
            </Button>
          )}
        </>
      )}
    </div>
  );
}
