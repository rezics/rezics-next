import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowRight, BookOpen, Check, CornerUpLeft, LockKeyhole } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { renderBookAtlas } from '../books/reader/atlas';
import { bookDisplayAttributes, BookDisplaySettings, useBookDisplay } from '../books/reader/display-settings';
import { dismissReadingDisclosure } from '../books/reader/reader-workspace';
import { DocumentBody } from '../document-body';
import '../threads/post-reading.css';
import { StoryAtlasDisclosure, confirmedChoices } from './atlas-choices';
import { useReading } from './browser-session';
import { OtherEdition, Recovery } from './feedback';
import { ReadingLanguage } from './language';
import { PreviousStep, ReadingHistory } from './reading-history';
import { narrataReaderCopy } from './reader-copy';
import type { GamebookSession, Reading } from './session';

type Props = { session: GamebookSession; reading: Reading; disabled: boolean };

function Decision({ session, reading, disabled }: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const id = useId();
  const copy = narrataReaderCopy(session.scope.locale);
  const { options, min, max, status } = reading.passage;
  const ready = !disabled && reading.timeline.page.writable;
  const many = max > 1;
  if (status === 'return')
    return (
      <Button
        className="ui-control h-auto w-fit whitespace-normal"
        type="button"
        disabled={!ready}
        onClick={() => void session.choose([])}
      >
        <CornerUpLeft aria-hidden />
        {copy.detour}
      </Button>
    );
  if (status === 'finished')
    return (
      <div className="grid gap-1 border-s-2 border-teal-700 ps-4 dark:border-teal-300">
        <p className="font-semibold">{copy.ending}</p>
        {!!reading.step && <p className="text-sm text-muted-foreground">{copy.keep}</p>}
      </div>
    );
  const choiceStyle = cn(
    buttonVariants({ variant: 'outline' }),
    'ui-control flex h-auto w-full min-w-0 justify-start gap-3 rounded-lg px-4 py-3 text-start text-base leading-relaxed font-normal whitespace-normal hover:bg-muted',
  );
  return (
    <fieldset className="grid min-w-0 grid-cols-1 gap-2.5" disabled={!ready || status === 'blocked'}>
      <legend className="mb-3 flex w-full flex-wrap items-center justify-between gap-2 text-sm font-medium">
        {copy.choose}
        {many && (
          <span className="text-sm font-normal text-muted-foreground" aria-live="polite">
            {copy.multiple} {min === max ? min : min + '–' + max} · {selected.length}/{max}
          </span>
        )}
      </legend>
      {options.map((option, index) => {
        const reason = option.disabled ? option.disabledReason : undefined;
        const reasonId = id + '-' + index;
        const checked = selected.includes(option.id);
        return (
          <div key={option.id} className="grid min-w-0 grid-cols-1 gap-1">
            {many ? (
              <label
                className={cn(
                  choiceStyle,
                  'cursor-pointer has-checked:border-teal-700 has-checked:bg-teal-50 has-disabled:cursor-default has-disabled:opacity-60 dark:has-checked:border-teal-300 dark:has-checked:bg-teal-950',
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  aria-describedby={reason ? reasonId : undefined}
                  disabled={option.disabled || (!checked && selected.length >= max)}
                  className="size-4 shrink-0 accent-teal-700"
                  onChange={(e) =>
                    setSelected(e.target.checked ? [...selected, option.id] : selected.filter((x) => x !== option.id))
                  }
                />
                <bdi className="min-w-0 wrap-anywhere">{option.label}</bdi>
              </label>
            ) : (
              <button
                type="button"
                className={choiceStyle}
                disabled={option.disabled}
                aria-describedby={reason ? reasonId : undefined}
                onClick={() => void session.choose([option.id])}
              >
                <bdi className="min-w-0 flex-1 wrap-anywhere">{option.label}</bdi>
                {option.disabled ? (
                  <LockKeyhole aria-hidden className="text-muted-foreground" />
                ) : (
                  <ArrowRight aria-hidden className="text-muted-foreground rtl:rotate-180" />
                )}
              </button>
            )}
            {reason && (
              <p id={reasonId} className="px-4 text-sm leading-relaxed wrap-anywhere text-muted-foreground">
                {reason}
              </p>
            )}
          </div>
        );
      })}
      {status === 'blocked' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {copy.blocked}
        </p>
      ) : (
        many && (
          <Button
            type="button"
            className="ui-control mt-1 w-fit"
            disabled={selected.length < min || selected.length > max}
            onClick={() => void session.choose(selected)}
          >
            {copy.confirm}
            <ArrowRight aria-hidden className="rtl:rotate-180" />
          </Button>
        )
      )}
    </fieldset>
  );
}

function StoryPassage({ session, reading, disabled }: Props) {
  const { locale } = session.scope;
  const { chapter, selection, timeline, passage } = reading;
  const copy = narrataReaderCopy(locale);
  const disclosure = useMemo(() => confirmedChoices(timeline), [timeline]);
  const visitKey = JSON.stringify([session.scope.release, chapter.occurrenceId, reading.step, chapter.language]);
  return (
    <>
      {selection && selection.length > 0 && (
        <div className="grid gap-1.5 border-s-2 ps-4 text-sm leading-relaxed wrap-anywhere">
          <p className="text-muted-foreground">
            {copy.selected} · <bdi>{selection.map((o) => o.label).join(' · ')}</bdi>
          </p>
          {selection.map(
            (o) =>
              o.reply && (
                <p className="whitespace-pre-wrap" key={o.id}>
                  {o.reply}
                </p>
              ),
          )}
        </div>
      )}
      {chapter.document && passage.blocks.length > 0 && (
        <div className="post-reading-body min-w-0" lang={chapter.language ?? undefined}>
          <DocumentBody
            className="post-reading-document"
            locale={locale}
            renderExtension={(occurrence) => {
              const atlas = renderBookAtlas(occurrence);
              return atlas ? (
                <StoryAtlasDisclosure source={disabled ? undefined : disclosure}>{atlas}</StoryAtlasDisclosure>
              ) : null;
            }}
            visitKey={visitKey}
            document={{ ...chapter.document, doc: { ...chapter.document.doc, content: passage.blocks } }}
          />
        </div>
      )}
      <Decision
        key={timeline.page.generation + '/' + reading.step}
        session={session}
        reading={reading}
        disabled={disabled}
      />
    </>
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
