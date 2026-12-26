import { cn } from '@rezics/ui/utils';
import { BookOpen, Check } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { bookDisplayAttributes, BookDisplaySettings, useBookDisplay } from '../books/reader/display-settings';
import { dismissReadingDisclosure } from '../books/reader/reader-workspace';
import { confirmedChoices } from './atlas-choices';
import { useReading } from './browser-session';
import { OtherEdition, Recovery } from './feedback';
import { ReadingLanguage } from './language';
import { PreviousStep, ReadingHistory } from './reading-history';
import { narrataReaderCopy } from './reader-copy';
import type { GamebookSession, Reading } from './session';

import { GamebookPassage } from './passage';

type Props = { session: GamebookSession; reading: Reading; disabled: boolean };

function StoryPassage({ session, reading, disabled }: Props) {
  const { chapter, selection, timeline, passage } = reading;
  const disclosure = useMemo(() => confirmedChoices(timeline), [timeline]);
  if (!chapter.document) return null;
  return (
    <GamebookPassage
      locale={session.scope.locale}
      language={chapter.language}
      document={chapter.document}
      selection={selection}
      passage={passage}
      disabled={disabled || !timeline.page.writable}
      visitKey={JSON.stringify([
        session.scope.release,
        timeline.page.generation,
        chapter.occurrenceId,
        reading.step,
        chapter.language,
      ])}
      disclosure={disclosure}
      onChoose={(selected) => void session.choose(selected)}
      showReturnHint={!!reading.step}
    />
  );
}

export function NarrataReaderView({ session, preview = false }: { session: GamebookSession; preview?: boolean }) {
  const state = useReading(session);
  const { reading, busy, problem, refresh } = state;
  const { locale } = session.scope;
  const copy = narrataReaderCopy(locale);
  const display = useBookDisplay();
  const heading = useRef<HTMLHeadingElement>(null);
  const recovery = useRef<HTMLDivElement>(null);
  const lastStep = useRef<number>(undefined);
  const disabled = !!busy || !!refresh;
  useEffect(() => {
    if (problem && recovery.current) {
      recovery.current.focus({ preventScroll: true });
      recovery.current.scrollIntoView({ block: 'nearest' });
    }
  }, [problem]);
  useEffect(() => {
    if (reading && lastStep.current !== undefined && lastStep.current !== reading.step) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
    lastStep.current = reading?.step ?? state.unavailableStep?.timeline.page.cursor;
  }, [reading, state.unavailableStep]);
  if (!reading)
    return (
      <div ref={recovery} tabIndex={-1} className="mx-auto w-full max-w-3xl py-6 outline-none sm:py-8">
        <Recovery session={session} />
      </div>
    );
  const { chapter, timeline } = reading;
  const key = reading.step + '/' + (chapter.language ?? '');
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-3xl grid-cols-1 gap-6 sm:gap-8">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2" onKeyDown={dismissReadingDisclosure}>
        <ReadingLanguage key={key} session={session} reading={reading} disabled={disabled} />
        <BookDisplaySettings {...display} locale={locale} />
      </div>
      <div
        className={cn(
          'book-reading-display mx-auto grid w-full min-w-0 grid-cols-1 gap-6 wrap-anywhere sm:gap-8',
          display.display.width === 'narrow'
            ? 'max-w-[30rem]'
            : display.display.width === 'standard'
              ? 'max-w-[37rem]'
              : 'max-w-full',
        )}
        {...bookDisplayAttributes(display.display)}
      >
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm text-muted-foreground">
            <span className="tabular-nums">
              {copy.visit} {String(reading.step + 1).padStart(2, '0')}
            </span>
            <a
              href={chapter.href}
              className="ui-control inline-flex items-center gap-1.5 font-medium hover:text-foreground hover:underline"
              title={copy.preview}
            >
              <BookOpen aria-hidden className="size-4" />
              {copy.free}
            </a>
          </div>
          <h1
            ref={heading}
            tabIndex={-1}
            lang={chapter.language ?? undefined}
            className="scroll-mt-[calc(var(--shell-header-height,0px)+1rem)] font-work-title text-[1.75rem] leading-tight font-semibold text-balance tracking-tight outline-none sm:text-4xl"
          >
            {chapter.title}
          </h1>
        </div>
        <StoryPassage session={session} reading={reading} disabled={disabled} />
        <footer className="grid gap-3 border-t pt-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <PreviousStep session={session} reading={reading} disabled={disabled} />
            <div className="ms-auto flex min-w-0 flex-wrap items-center gap-x-1">
              <ReadingHistory session={session} reading={reading} disabled={disabled} />
            </div>
          </div>
          <div ref={recovery} tabIndex={-1} className="text-sm text-muted-foreground outline-none empty:hidden">
            {busy || problem ? (
              <Recovery session={session} />
            ) : !timeline.page.writable ? (
              <p role="status">{copy.readOnly}</p>
            ) : preview ? (
              <p>{copy.previewOnly}</p>
            ) : timeline.page.count > 0 ? (
              <p role="status" className="flex items-center gap-1.5">
                <Check aria-hidden className="size-4" />
                {copy.saved}
              </p>
            ) : null}
          </div>
          <OtherEdition session={session} />
        </footer>
      </div>
    </div>
  );
}
