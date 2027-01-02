import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useId } from 'react';
import { ReadingLink } from '../books/reader/reading-link';
import { narrataPlayHref, storySavesHref } from './book';
import { storyAccountCopy } from './account-copy';
import { useReading } from './browser-session';
import { narrataReaderCopy } from './reader-copy';
import { discoveryReturn } from './reading-address';
import { savesCopy } from './save-copy';
import type { GamebookSession } from './session';

export function OtherEdition({ session }: { session: GamebookSession }) {
  const { catalogueId, locale, release } = session.scope;
  const { reading } = useReading(session);
  const last = reading?.timeline.page.lastRelease;
  if (!last || last === release) return null;
  const preference = reading?.preference;
  const href = narrataPlayHref(catalogueId, last, locale, {
    ...discoveryReturn(session.scope.readerOrigin),
    ...(preference && {
      language: preference.language ?? 'automatic',
      ...(preference.preferredLanguages.length && { preferred: preference.preferredLanguages.join(',') }),
    }),
  });
  return (
    <ReadingLink className={cn(buttonVariants({ variant: 'link' }), 'ui-control h-auto whitespace-normal')} href={href}>
      {narrataReaderCopy(locale).previousEdition}
    </ReadingLink>
  );
}

export function Recovery({
  session,
  onSaved,
  onMarkerVerified,
}: {
  session: GamebookSession;
  onSaved?: () => void;
  onMarkerVerified?: () => void;
}) {
  const { problem, progress, busy, refresh, reading, unavailableStep, conflict, retrySelection } = useReading(session);
  const retryId = useId();
  const copy = narrataReaderCopy(session.scope.locale);
  const account = storyAccountCopy(session.scope.locale);
  if (busy)
    return (
      <span className="text-sm text-muted-foreground" role="status">
        {busy === 'saving' ? copy.saving : copy.loading}
      </span>
    );
  if (!problem) return null;
  if (problem === 'conflict' && !refresh) return <p role="status">{account.changed}</p>;
  const retryLabel =
    retrySelection &&
    reading &&
    (reading.passage.status === 'return'
      ? copy.detour
      : reading.passage.options
          .filter((option) => retrySelection.includes(option.id))
          .map((option) => option.label)
          .join(' · '));
  async function rewind(step: number) {
    if (await session.revisit(step)) onSaved?.();
  }
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      {unavailableStep && problem === 'unavailable' ? (
        <div className="grid basis-full gap-1">
          <span className="text-muted-foreground tabular-nums">
            {copy.visit} {String(unavailableStep.timeline.page.cursor + 1).padStart(2, '0')}
          </span>
          <h2 className="font-work-title text-xl font-semibold">{copy.unavailableChapter}</h2>
        </div>
      ) : (
        !(problem === 'limit' && session.source.trial === 'tab') && (
          <p className="flex min-w-0 basis-full flex-wrap items-baseline gap-x-2 wrap-anywhere">
            <span className="text-destructive">
              {problem === 'denied' && reading && !refresh ? copy.blockedDestination : copy[problem]}
            </span>
            {retryLabel && (
              <bdi
                id={retryId}
                className="min-w-0 font-medium text-foreground"
                lang={reading?.passage.status === 'return' ? undefined : (reading?.chapter.language ?? undefined)}
              >
                {retryLabel}
              </bdi>
            )}
          </p>
        )
      )}
      {problem === 'limit' && !session.source.trial && (
        <a href={storySavesHref(session.scope.locale)} className="ui-control text-destination hover:underline">
          {account.manage}
        </a>
      )}
      {conflict && reading && (
        <>
          <p className="flex basis-full flex-wrap gap-x-4 gap-y-1 text-muted-foreground tabular-nums">
            <span>
              {account.device} · {copy.visit} {conflict.local + 1}
            </span>
            <span>
              {account.account} · {copy.visit} {conflict.server.cursor + 1}
            </span>
          </p>
          {conflict.server.writable && conflict.server.cursor !== conflict.local && (
            <Button
              type="button"
              className="ui-control h-auto whitespace-normal"
              onClick={async () => {
                if (await session.restoreLocal()) onSaved?.();
              }}
            >
              {account.returnHere}
            </Button>
          )}
        </>
      )}
      {unavailableStep && !refresh && (
        <>
          <span className="mb-2 basis-full text-muted-foreground">{copy.keep}</span>
          {unavailableStep.parent > 0 && (
            <Button type="button" className="ui-control" onClick={() => void rewind(unavailableStep.parent)}>
              {copy.previous}
            </Button>
          )}
          <Button type="button" className="ui-control" variant="secondary" onClick={() => void rewind(0)}>
            {copy.restart}
          </Button>
        </>
      )}
      {retrySelection && (
        <Button
          type="button"
          className="ui-control h-auto whitespace-normal"
          aria-describedby={retryLabel ? retryId : undefined}
          onClick={async () => {
            if (await session.choose(retrySelection)) onSaved?.();
          }}
        >
          {copy.retryChoice}
        </Button>
      )}
      {progress && (
        <p role="status" className="basis-full text-muted-foreground">
          {progress === 'checking'
            ? copy.loading
            : progress === 'readOnly'
              ? copy.readOnly
              : progress === 'unavailable'
                ? savesCopy(session.scope.locale).unavailable
                : account[progress]}
        </p>
      )}
      {problem === 'uncertain' && progress !== 'readOnly' && (
        <Button
          type="button"
          className="ui-control"
          onClick={async () => {
            const kind = session.pendingKind;
            if (await session.retry()) {
              if (kind === 'marker') onMarkerVerified?.();
              else onSaved?.();
            }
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
