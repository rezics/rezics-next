import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { narrataPlayHref } from './book';
import { useReading } from './browser-session';
import { narrataReaderCopy } from './reader-copy';
import type { GamebookSession } from './session';

export function OtherEdition({ session }: { session: GamebookSession }) {
  const { catalogueId, locale, release } = session.scope;
  const { reading } = useReading(session);
  const last = reading?.timeline.page.lastRelease;
  if (!last || last === release) return null;
  const preference = reading?.preference;
  const href = narrataPlayHref(catalogueId, last, locale, {
    ...(preference && {
      language: preference.language ?? 'automatic',
      ...(preference.preferredLanguages.length && { preferred: preference.preferredLanguages.join(',') }),
    }),
  });
  return (
    <a className={cn(buttonVariants({ variant: 'link' }), 'ui-control h-auto whitespace-normal')} href={href}>
      {narrataReaderCopy(locale).previousEdition}
    </a>
  );
}

export function Recovery({ session, onSaved }: { session: GamebookSession; onSaved?: () => void }) {
  const { problem, busy, refresh, reading } = useReading(session);
  const copy = narrataReaderCopy(session.scope.locale);
  if (busy)
    return (
      <span className="text-sm text-muted-foreground" role="status">
        {busy === 'saving' ? copy.saving : copy.loading}
      </span>
    );
  if (!problem) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="basis-full text-destructive">{copy[problem]}</span>
      {problem === 'uncertain' && (
        <Button
          type="button"
          className="ui-control"
          onClick={async () => {
            if (await session.retry()) onSaved?.();
          }}
        >
          {copy.verify}
        </Button>
      )}
      <Button type="button" variant="outline" className="ui-control" onClick={() => void session.open()}>
        {reading || refresh ? copy.reload : copy.retry}
      </Button>
    </div>
  );
}
