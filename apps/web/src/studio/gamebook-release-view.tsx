import { lazy, Suspense, useEffect, useId, useRef, type ReactNode } from 'react';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { ChoiceField } from '@rezics/ui/choice-field';
import type { Locale } from '../paraglide/runtime.js';
import { gamebookReleaseCopy } from './gamebook-release-copy';
import { gamebookProblemText, type GamebookProblem } from './gamebook-release';

export function GamebookReleaseField({
  locale,
  disabled,
  entryId,
  required,
  chapters,
  unavailable,
  onChange,
}: {
  locale: Locale;
  disabled: boolean;
  entryId: string | null;
  required?: boolean;
  chapters: ReadonlyMap<string, string>;
  unavailable?: boolean;
  onChange: (entryId: string | null) => void;
}) {
  const copy = gamebookReleaseCopy[locale];
  const peers = identityPeers(
    [...chapters],
    ([id]) => id,
    ([id, title]) => [title === id ? '' : title],
  );
  const help = useId();
  return (
    <div className="grid max-w-prose min-w-0 gap-2">
      <ChoiceField
        label={copy.entry}
        wrap
        className="max-w-sm scroll-mb-24"
        disabled={disabled || !chapters.size}
        value={entryId ?? ''}
        aria-invalid={unavailable}
        aria-describedby={entryId || required ? help : undefined}
        onValueChange={(value) => onChange(value || null)}
        items={[
          { value: '', disabled: required, label: required ? copy.pick : copy.ordinary },
          ...Array.from(chapters, ([id, title]) => {
            const name = title && title !== id ? title : '';
            return {
              value: id,
              disabled: unavailable && entryId === id,
              label: [name, !name || peers.has(id) ? shortenIdentifier(id, peers.get(id)) : '']
                .filter(Boolean)
                .join(' · '),
            };
          }),
        ]}
      />
      {entryId || required ? (
        <p id={help} className={unavailable ? 'text-destructive' : 'studio-help'}>
          {unavailable ? copy.missing_entry : required ? copy.help : copy.reviewHelp}
        </p>
      ) : null}
    </div>
  );
}

const GamebookReleaseSource = lazy(() =>
  import('./gamebook-release-source').then(({ GamebookReleaseSource }) => ({ default: GamebookReleaseSource })),
);

export function GamebookReleaseError({
  locale,
  problem,
  title,
  source,
  action,
}: {
  action?: ReactNode;
  source?: import('./gamebook-release-source').ReleaseSource | undefined;
  locale: Locale;
  problem: GamebookProblem;
  title?: (id: string) => string | undefined;
}) {
  const summary = (origin?: string, destination?: string) => {
    const nameFor = (id: string) => title?.(id) || (id === problem.occurrenceId ? origin : destination);
    const chapters = [problem.occurrenceId, ...(problem.destinationId ? [problem.destinationId] : [])];
    const peers = identityPeers(
      chapters,
      (id) => id,
      (id) => [nameFor(id)],
    );
    const renderChapter = (id: string) => {
      const name = nameFor(id);
      return (
        <>
          {name && name !== id && <bdi>{name}</bdi>}
          {(!name || name === id || peers.has(id)) && (
            <>
              {' '}
              <ResourceIdentifier value={id} peers={peers.get(id)} locale={locale} />
            </>
          )}
        </>
      );
    };
    return (
      <>
        <p className="font-semibold">
          {renderChapter(problem.occurrenceId)}
          {problem.language ? ' · ' + problem.language : null}
          {problem.destinationId ? <> → {renderChapter(problem.destinationId)}</> : null}
        </p>
        <p>{gamebookProblemText(locale, problem)}</p>
      </>
    );
  };
  const feedback = useRef<HTMLDivElement>(null);
  const missingDestinationTitle = !!problem.destinationId && !title?.(problem.destinationId);
  const needsTitles = missingDestinationTitle || !title?.(problem.occurrenceId);
  useEffect(() => {
    feedback.current?.focus({ preventScroll: true });
    feedback.current?.scrollIntoView?.({ block: 'center' });
  }, [problem]);
  return (
    <div
      role="alert"
      ref={feedback}
      tabIndex={-1}
      className="max-w-prose wrap-anywhere text-destructive outline-offset-4"
    >
      {!needsTitles && summary()}
      {action}
      <Suspense fallback={needsTitles ? summary() : null}>
        <GamebookReleaseSource
          source={source}
          locale={locale}
          problem={problem}
          resolveDestination={missingDestinationTitle}
          describe={needsTitles ? summary : undefined}
        />
      </Suspense>
    </div>
  );
}
