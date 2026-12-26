import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { websiteSignInHref } from '../session/return-target';
import { narrataPlayHref } from './book';
import { useReading } from './browser-session';
import { storyAccountCopy } from './account-copy';
import { narrataReaderCopy } from './reader-copy';
import type { GamebookSession } from './session';

export function StoryAccountActions({ session, onClose }: { session: GamebookSession; onClose: () => void }) {
  const [discard, setDiscard] = useState(false);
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
  const { catalogueId, release, locale } = session.scope;
  const copy = storyAccountCopy(locale);
  const reader = narrataReaderCopy(locale);
  const page = reading.timeline.page;
  const disabled = !!busy || !!refresh;
  if (trial) {
    const language = reading.chapter.language;
    const href = narrataPlayHref(catalogueId, release, locale, language ? { language } : {});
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
      <p>{offer.pending ? reader.uncertain : discard ? copy.confirmDiscard : copy.transfer}</p>
      {!offer.pending && !discard && differentNames && <p>{copy.keepOpening}</p>}
      <div className="flex flex-wrap gap-2">
        {!discard && (
          <Button
            className="ui-control h-auto whitespace-normal"
            disabled={disabled || !page.writable}
            onClick={() => void session.importTrial(offer.route)}
          >
            {offer.pending ? reader.verify : copy.add}
          </Button>
        )}
        {!offer.pending && (
          <Button
            className="ui-control h-auto whitespace-normal"
            variant={discard ? 'destructive' : 'ghost'}
            disabled={disabled}
            onClick={() => {
              if (!discard) return setDiscard(true);
              offer.dismiss();
              setDiscard(false);
            }}
          >
            {copy.discard}
          </Button>
        )}
        {discard && (
          <Button variant="outline" className="ui-control" onClick={() => setDiscard(false)}>
            {copy.cancel}
          </Button>
        )}
      </div>
    </aside>
  );
}
