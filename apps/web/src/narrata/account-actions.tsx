import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useState } from 'react';
import { websiteSignInHref } from '../session/return-target';
import { narrataPlayHref } from './book';
import { useReading } from './browser-session';
import { storyAccountCopy } from './account-copy';
import { narrataReaderCopy } from './reader-copy';
import type { GamebookSession } from './session';

export function StoryAccountActions({ session }: { session: GamebookSession }) {
  const [discard, setDiscard] = useState(false);
  const { reading, busy, problem, refresh } = useReading(session);
  const { trial, offer } = session.source;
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
  return (
    <aside className="grid min-w-0 gap-2 border-s-2 border-primary ps-3 text-sm">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground tabular-nums">
        <span>
          {copy.trialPosition} · {reader.visit} {offer.route.cursor + 1}
        </span>
        {page.count > 0 && (
          <span>
            {copy.account} · {reader.visit} {page.cursor + 1}
          </span>
        )}
      </div>
      <p>{offer.pending ? reader.uncertain : copy.transfer}</p>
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
