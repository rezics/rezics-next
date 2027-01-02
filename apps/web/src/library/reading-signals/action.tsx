import type { OwnReadingFeedback, ReadingFeedbackChange } from '@rezics/operations/reading-signals';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { useEffect, useRef, useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { websiteSignInHref } from '../../session/return-target';
import {
  useCollectionCurrentAdmission,
  type CollectionAdmission,
} from '../collections/reader/collection-current-admission';
import { readingFeedbackCommand, type FeedbackFailure } from './commands';
import { signalCopy } from './copy';
import { FeedbackEditor, type AuthorCredit } from './editor';

type Props = {
  subjectId: string;
  title?: string;
  credits?: AuthorCredit[];
  compact?: boolean;
  returnTo?: string;
};

export const readingSignalsChanged = (subjectId: string) => 'reading-feedback-saved-' + subjectId;

export function ReadingFeedbackAction(props: Props) {
  const session = useSession();
  const admission = useCollectionCurrentAdmission('reading-feedback/' + props.subjectId);
  if (session.state === 'signed-out' && props.returnTo)
    return (
      <a
        className={buttonVariants({ variant: 'outline' }) + ' h-auto min-h-11 whitespace-normal wrap-anywhere'}
        href={websiteSignInHref(props.returnTo)}
      >
        {signalCopy[getLocale()].signIn}
      </a>
    );
  if (session.state !== 'signed-in' || !session.subject || !admission.current('reading_feedback.get')) return null;
  return (
    <FeedbackAction
      key={JSON.stringify([session.subject, props.subjectId, admission.episode])}
      {...props}
      viewer={session.subject}
      admission={admission}
    />
  );
}

function FeedbackAction({
  subjectId,
  title,
  credits = [],
  compact,
  viewer,
  admission,
}: Props & { viewer: string; admission: CollectionAdmission }) {
  const copy = signalCopy[getLocale()];
  const [open, show] = useState(false);
  const [item, record] = useState<OwnReadingFeedback | null>();
  const [failure, fail] = useState<FeedbackFailure>();
  const [busy, lock] = useState(false);
  const [notice, notify] = useState('');
  const [load, reload] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const pending = useRef(false);
  const close = () => {
    if (!pending.current) show(false);
  };
  // A dropped-book receipt and the overview can both retain this action.
  useEffect(() => {
    const event = readingSignalsChanged(subjectId);
    const clear = () => notify('');
    window.addEventListener(event, clear);
    return () => window.removeEventListener(event, clear);
  }, [subjectId]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    record(undefined);
    fail(undefined);
    const operation = 'reading_feedback.get';
    const token = admission.csrf(operation);
    if (!token) {
      fail('blocked');
      return;
    }
    void readingFeedbackCommand({
      headers: { 'x-csrf-token': token },
      data: { viewer, subjectId, edit: { kind: 'get' } },
    })
      .then((result) => {
        if (!active || !admission.current(operation)) return;
        if (result.ok) record(result.value);
        else fail(result.code);
      })
      .catch(() => {
        if (active && admission.current(operation)) fail('failed');
      });
    return () => {
      active = false;
    };
  }, [open, load]);
  async function submit(input: ReadingFeedbackChange | null) {
    if (pending.current || item === undefined || (!input && !item)) return;
    const operation = input ? 'reading_feedback.put' : 'reading_feedback.delete';
    const token = admission.csrf(operation);
    if (!token) {
      fail('blocked');
      return;
    }
    pending.current = true;
    lock(true);
    fail(undefined);
    const key = crypto.randomUUID();
    const edit = input
      ? { kind: 'put' as const, input, key }
      : { kind: 'delete' as const, revision: item!.revision, key };
    try {
      const result = await readingFeedbackCommand({
        headers: { 'x-csrf-token': token },
        data: { viewer, subjectId, edit },
      });
      if (!admission.current(operation)) return;
      if (!result.ok) {
        fail(result.code);
        return;
      }
      window.dispatchEvent(new Event(readingSignalsChanged(subjectId)));
      record(result.value);
      notify(
        result.value
          ? copy.saved +
              ' · ' +
              (result.value.creatorCreditId ? copy.creator : result.value.shared ? copy.shared : copy.private)
          : copy.removed,
      );
      show(false);
    } catch {
      if (admission.current(operation)) fail('uncertain');
    } finally {
      pending.current = false;
      lock(false);
    }
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Button
        ref={trigger}
        type="button"
        variant={compact ? 'ghost' : 'outline'}
        className={
          compact
            ? 'ui-control h-auto min-h-11 max-w-full px-1 py-2 whitespace-normal text-muted-foreground wrap-anywhere'
            : 'ui-control h-auto min-h-11 max-w-full py-2 whitespace-normal wrap-anywhere'
        }
        onClick={() => {
          record(undefined);
          fail(undefined);
          notify('');
          show(true);
        }}
      >
        {copy.add}
      </Button>
      {notice && (
        <span role="status" className="text-sm text-muted-foreground">
          {notice}
        </span>
      )}
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!value) close();
        }}
      >
        <DialogContent
          className="flex max-h-[92dvh] min-w-0 flex-col gap-4 rounded-3xl p-4 sm:max-w-xl sm:p-6"
          initialFocus={heading}
          finalFocus={trigger}
          showCloseButton={!busy}
        >
          <div className="min-w-0 pe-8 wrap-anywhere">
            <DialogTitle ref={heading} tabIndex={-1} className="text-lg leading-snug">
              {item ? copy.edit : copy.add}
            </DialogTitle>
            <DialogDescription className="mt-1 line-clamp-2">{title ?? copy.work}</DialogDescription>
          </div>
          {item === undefined ? (
            failure ? (
              <div role="alert" className="flex flex-wrap items-center gap-3">
                {copy[failure]}
                <Button type="button" variant="outline" onClick={() => reload((n) => n + 1)}>
                  {copy.retry}
                </Button>
              </div>
            ) : (
              <p role="status">{copy.loading}</p>
            )
          ) : (
            <FeedbackEditor
              item={item}
              credits={credits}
              busy={busy}
              failure={failure}
              close={close}
              reload={() => reload((n) => n + 1)}
              submit={submit}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
