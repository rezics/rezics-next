import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { websiteSignInHref } from '../session/return-target';
import { trialReturnHref } from './reading-address';
import { useReading } from './browser-session';
import { storyAccountCopy } from './account-copy';
import { narrataReaderCopy } from './reader-copy';
import type { GamebookSession } from './session';

export function StoryAccountActions({ session, onClose }: { session: GamebookSession; onClose: () => void }) {
  const [discardFailed, setDiscardFailed] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const { reading, busy, problem, refresh } = useReading(session);
  const { trial, offer } = session.source;
  const panel = useRef<HTMLElement>(null);
  const [title, setTitle] = useState<{ id: string; title: string }>();
  const trialTitle = title && offer?.id === title.id ? title.title : undefined;
  const presented = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!panel.current || !offer || presented.current === offer.id) return;
    presented.current = offer.id;
    panel.current.focus({ preventScroll: true });
    panel.current.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [reading, offer]);
  useEffect(() => {
    if (offer || !presented.current || busy) return;
    presented.current = null;
    // A new passage manages its own focus. Saving an opening bookmark or
    // closing the offer in Contents can remove the only focused control.
    if (reading && !problem && document.activeElement === document.body) onClose();
  }, [offer, busy, reading, problem, onClose]);
  useEffect(() => {
    if (!offer) return;
    let active = true;
    const { cursor, visits, language } = offer.route;
    const chapter = cursor ? visits[cursor - 1]!.position.occurrenceId : session.scope.gamebookEntryId;
    void session.source.program(chapter, language ? { language, preferredLanguages: [] } : undefined).then(
      (item) => {
        if (active) setTitle({ id: offer.id, title: item.title });
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [session, offer]);
  if (!reading || (!trial && !offer)) return null;
  const { locale } = session.scope;
  const copy = storyAccountCopy(locale);
  const reader = narrataReaderCopy(locale);
  const page = reading.timeline.page;
  const disabled = !!busy || !!refresh;
  if (trial) {
    const language = reading.chapter.language;
    const href = trialReturnHref(session.scope, language);
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
        <span>{trial === 'page' ? copy.page : problem === 'limit' ? copy.exhausted : copy.trial}</span>
        {trial === 'tab' && (
          <a
            data-session-sign-in=""
            href={websiteSignInHref(href)}
            className={cn(buttonVariants({ variant: 'link' }), 'ui-control h-auto whitespace-normal px-0')}
          >
            {copy.signIn}
          </a>
        )}
      </div>
    );
  }
  if (!offer || problem === 'uncertain') return null;
  const trialOpening = offer.route.markers?.find((item) => !item.step);
  const savedOpening = page.markers?.find((item) => !item.step);
  const differentNames = trialOpening && savedOpening && trialOpening.name !== savedOpening.name;
  return (
    <aside
      ref={panel}
      tabIndex={-1}
      aria-label={copy.trialPosition}
      className="grid min-w-0 gap-2 border-s-2 border-primary ps-3 text-sm wrap-anywhere outline-none"
    >
      <div className="grid gap-1 text-muted-foreground tabular-nums">
        <span>
          {copy.trialPosition} · {reader.visit} {offer.route.cursor + 1}
          {trialTitle && (
            <>
              {' '}
              · <bdi>{(!offer.route.cursor && trialOpening?.name) || trialTitle}</bdi>
            </>
          )}
        </span>
        {(page.count > 0 || !!page.markers?.length) && (
          <span>
            {copy.account} · {reader.visit} {page.cursor + 1} ·{' '}
            <bdi>{(!page.cursor && savedOpening?.name) || reading.chapter.title}</bdi>
          </span>
        )}
      </div>
      <p>{offer.pending ? reader.uncertain : copy.transfer}</p>
      {!offer.pending && differentNames && <p>{copy.keepOpening}</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          className="ui-control h-auto whitespace-normal"
          disabled={disabled || !page.writable}
          onClick={() => void session.importTrial(offer.id)}
        >
          {offer.pending ? reader.verify : copy.add}
        </Button>
        {!offer.pending && (
          <AlertDialog key={offer.id} onOpenChange={() => setDiscardFailed(false)}>
            <AlertDialogTrigger
              render={<Button variant="ghost" className="ui-control h-auto whitespace-normal" disabled={disabled} />}
            >
              {copy.discard}
            </AlertDialogTrigger>
            <AlertDialogContent className="max-h-[85dvh] overflow-y-auto" initialFocus={cancel}>
              <AlertDialogTitle>{copy.discard}</AlertDialogTitle>
              <AlertDialogDescription>{copy.confirmDiscard}</AlertDialogDescription>
              {discardFailed && <p role="alert">{reader.unavailable}</p>}
              <AlertDialogFooter>
                <AlertDialogCancel ref={cancel} className="ui-control">
                  {copy.cancel}
                </AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  className="ui-control"
                  disabled={disabled}
                  onClick={() => {
                    if (!session.discardTrial(offer.id)) setDiscardFailed(true);
                  }}
                >
                  {copy.discard}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
    </aside>
  );
}
