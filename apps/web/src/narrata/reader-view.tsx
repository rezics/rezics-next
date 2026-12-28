import { cn } from '@rezics/ui/utils';
import { BookOpen, Check } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { bookDisplayAttributes, BookDisplaySettings, useBookDisplay } from '../books/reader/display-settings';
import { dismissOtherReadingPanel, dismissReadingDisclosure } from '../books/reader/reader-workspace';
import { ReadingLink } from '../books/reader/reading-link';
import { StoryAccountActions } from './account-actions';
import { ReadingFlow } from './reading-flow';
import { VisitMarker } from './visit-marker';
import { useReading } from './browser-session';
import { OtherEdition, Recovery } from './feedback';
import { ReadingLanguage, type SelectLanguage } from './language';
import { PreviousStep, ReadingHistory } from './reading-history';
import { narrataReaderCopy } from './reader-copy';
import type { GamebookSession } from './session';

export function NarrataReaderView({
  session,
  preview = false,
  selectLanguage,
}: {
  session: GamebookSession;
  preview?: boolean;
  selectLanguage?: SelectLanguage;
}) {
  const state = useReading(session);
  const { reading, busy, problem, refresh } = state;
  const { locale } = session.scope;
  const copy = narrataReaderCopy(locale);
  const display = useBookDisplay();
  const groupName = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const recovery = useRef<HTMLDivElement>(null);
  const disabled = !!busy || !!refresh;
  useEffect(() => {
    if (problem && recovery.current) {
      recovery.current.focus({ preventScroll: true });
      recovery.current.scrollIntoView({ block: 'nearest' });
    }
  }, [problem]);
  if (!reading)
    return (
      <div ref={recovery} tabIndex={-1} className="mx-auto w-full max-w-3xl py-6 outline-none sm:py-8">
        <Recovery session={session} />
      </div>
    );
  const { chapter, timeline } = reading;
  const key = reading.step + '/' + (chapter.language ?? '');
  return (
    <div
      className="mx-auto grid w-full min-w-0 max-w-3xl grid-cols-1 gap-6 sm:gap-8"
      onClickCapture={dismissOtherReadingPanel}
      onFocusCapture={dismissOtherReadingPanel}
    >
      <div
        data-reading-bar=""
        className="relative z-10 flex min-w-0 flex-wrap items-center justify-between gap-x-2"
        onKeyDown={dismissReadingDisclosure}
      >
        <ReadingLanguage
          groupName={groupName}
          key={key}
          session={session}
          reading={reading}
          disabled={disabled}
          select={selectLanguage}
        />
        <BookDisplaySettings groupName={groupName} {...display} locale={locale} />
      </div>
      <StoryAccountActions session={session} onClose={() => heading.current?.focus()} />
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
            <div className="flex flex-wrap items-center gap-1">
              <span className="tabular-nums">
                {copy.visit} {String(reading.step + 1).padStart(2, '0')}
              </span>
              {reading.passage.status !== 'finished' && (
                <VisitMarker
                  key={key}
                  session={session}
                  reading={reading}
                  step={reading.step}
                  disabled={disabled}
                  ending={false}
                  compact
                />
              )}
            </div>
            <ReadingLink
              href={chapter.href}
              className="ui-control inline-flex items-center gap-1.5 font-medium hover:text-foreground hover:underline"
              title={copy.preview}
            >
              <BookOpen aria-hidden className="size-4" />
              {copy.free}
            </ReadingLink>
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
        <ReadingFlow
          session={session}
          reading={reading}
          disabled={disabled}
          heading={heading}
          display={display.display}
        />
        <footer className="grid gap-3 border-t pt-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <PreviousStep session={session} reading={reading} disabled={disabled} />
            {reading.passage.status === 'finished' && (
              <VisitMarker
                key={key}
                session={session}
                reading={reading}
                step={reading.step}
                disabled={disabled}
                ending
              />
            )}
            <div className="ms-auto flex min-w-0 flex-wrap items-center gap-x-1">
              <ReadingHistory session={session} reading={reading} disabled={disabled} />
            </div>
          </div>
          <div ref={recovery} tabIndex={-1} className="text-sm text-muted-foreground outline-none empty:hidden">
            {busy || problem ? (
              <Recovery session={session} />
            ) : session.source.trial ? null : !timeline.page.writable ? (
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
