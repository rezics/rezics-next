import { passage } from '@rezics/narrata';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, ChevronUp, Undo2 } from 'lucide-react';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { confirmedChoices } from './atlas-choices';
import { GamebookDecision, GamebookText } from './passage';
import { narrataReaderCopy } from './reader-copy';
import { advanceWindow, loadWindow, precedingStep, type TextStop, type WindowRequest } from './reading-window';
import { useReadingPosition } from './reading-position';
import type { GamebookSession, Reading } from './session';

type Props = {
  session: GamebookSession;
  reading: Reading;
  disabled: boolean;
  heading: RefObject<HTMLHeadingElement | null>;
  display: object;
};
type Frame = {
  reading: Reading;
  rows: TextStop[];
  later: number[];
  request?: WindowRequest;
  retry?: WindowRequest;
};

function present(reading: Reading, before: TextStop[] = []): Frame {
  const rows = advanceWindow(before, reading);
  const resume = precedingStep(reading) !== undefined && rows.length === 1;
  return { reading, rows, later: [], ...(resume && { request: { end: reading.step, later: [] } }) };
}

function usePassages(reading: Reading, session: GamebookSession) {
  const [previous, setFrame] = useState(() => present(reading));
  let frame = previous;
  if (reading !== previous.reading) {
    const sameBook =
      previous.reading.timeline.page.generation === reading.timeline.page.generation &&
      previous.reading.chapter.occurrenceId === reading.chapter.occurrenceId &&
      previous.reading.chapter.language === reading.chapter.language;
    // A marker updates the timeline in place. A fresh read of the same visit
    // must drop previously disclosed replies, including a withdrawn detour.
    const sameStep = sameBook && reading.step === previous.reading.step;
    frame =
      sameStep && reading.chapter === previous.reading.chapter
        ? { ...previous, reading }
        : present(reading, sameBook && !sameStep ? previous.rows : []);
    setFrame(frame);
  }
  useEffect(() => {
    const request = frame.request;
    if (!request) return;
    let active = true;
    void loadWindow(reading, request.end, session.source).then(
      (rows) => {
        if (active) setFrame({ reading, rows, later: request.later });
      },
      () => {
        if (active) setFrame({ reading, rows: frame.rows, later: frame.later, retry: request });
      },
    );
    return () => {
      active = false;
    };
  }, [reading, frame, session]);
  return {
    ...frame,
    show: (request: WindowRequest) => setFrame({ reading, rows: frame.rows, later: frame.later, request }),
  };
}

export function ReadingFlow({ session, reading, disabled, display, heading }: Props) {
  const { chapter, timeline } = reading;
  const { locale } = session.scope;
  const copy = narrataReaderCopy(locale);
  const disclosure = useMemo(() => confirmedChoices(timeline), [timeline]);
  const { rows, later, request, retry, show } = usePassages(reading, session);
  const older = precedingStep(rows[0]!);
  const current = later.length === 0;
  const end = rows.at(-1)!.step;
  const active = useRef<HTMLDivElement>(null);
  const locked = disabled || !timeline.page.writable;
  const identity = JSON.stringify([
    session.scope.release,
    timeline.page.generation,
    chapter.occurrenceId,
    chapter.language,
  ]);
  useReadingPosition({ session, reading, display, active, heading, end, ready: !request });
  if (!chapter.document) return null;
  const { document, program } = chapter;
  return (
    <>
      {(request || retry || older !== undefined || !current) && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm">
          {request ? (
            <p role="status">{copy.loading}</p>
          ) : retry ? (
            <p role="alert">
              {copy.unavailable}
              <Button type="button" variant="link" className="ui-control" onClick={() => show(retry)}>
                {copy.retry}
              </Button>
            </p>
          ) : older !== undefined ? (
            <Button
              type="button"
              variant="ghost"
              className="ui-control -ms-2 h-auto px-2 whitespace-normal text-muted-foreground"
              onClick={() => show({ end: older, later: [end, ...later] })}
            >
              <ChevronUp aria-hidden /> {copy.earlierText}
            </Button>
          ) : null}
          {!current && !request && (
            <Button
              type="button"
              variant="ghost"
              className="ui-control ms-auto h-auto whitespace-normal"
              onClick={() => show({ end: reading.step, later: [] })}
            >
              {copy.toDecision}
            </Button>
          )}
        </div>
      )}
      {rows.map((row, index) => {
        const next = rows[index + 1];
        const decision = row.selection?.length ? row.visit.parent : precedingStep(row);
        const view = row.step === reading.step ? reading.passage : passage(program, row.visit);
        const key = identity + '/' + row.step;
        return (
          <div
            key={key}
            data-slot="reading-passage"
            ref={(current ? row.step === reading.step : index === 0) ? active : undefined}
            className="grid min-w-0 grid-cols-1 gap-4 sm:gap-5"
          >
            {row.step === reading.step && reading.replyUnavailable && (
              <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                {copy.replyUnavailable}
                <Button
                  type="button"
                  variant="link"
                  className="ui-control"
                  disabled={disabled}
                  onClick={() => void session.open()}
                >
                  {copy.reload}
                </Button>
              </div>
            )}
            <GamebookText
              locale={locale}
              language={chapter.language}
              document={document}
              selection={row.selection}
              passage={view}
              disabled={locked}
              visitKey={key}
              disclosure={disclosure}
              returnToDecision={
                index > 0 && row.selection !== null && decision !== undefined && timeline.page.writable ? (
                  <Button
                    variant="link"
                    type="button"
                    className="ui-control h-auto justify-self-start px-0 text-start text-xs whitespace-normal text-muted-foreground"
                    disabled={disabled}
                    aria-label={copy.reconsider + ' · ' + copy.visit + ' ' + (decision + 1)}
                    onClick={() => void session.revisit(decision)}
                  >
                    <Undo2 aria-hidden className="size-3.5" /> {copy.reconsider}
                  </Button>
                ) : undefined
              }
            />
            {!next && current && (
              <GamebookDecision
                locale={locale}
                passage={view}
                disabled={locked}
                previous={reading.forkAnswer?.step === row.step && !locked ? reading.forkAnswer.selected : undefined}
                showReturnHint={!!reading.step}
                onChoose={(selected) => void session.choose(selected)}
              />
            )}
          </div>
        );
      })}
      {!current && (
        <Button
          type="button"
          variant="outline"
          className="ui-control h-auto justify-self-start whitespace-normal"
          disabled={!!request}
          onClick={() => show({ end: later[0]!, later: later.slice(1) })}
        >
          <ChevronDown aria-hidden /> {copy.laterText}
        </Button>
      )}
    </>
  );
}
