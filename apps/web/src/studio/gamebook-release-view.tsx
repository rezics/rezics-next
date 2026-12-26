import { lazy, Suspense, useEffect, useId, useRef, type ReactNode } from 'react';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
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
  const entry = useId();
  const help = useId();
  return (
    <div className="grid max-w-prose min-w-0 gap-2">
      <Field className="gap-2">
        <FieldLabel htmlFor={entry}>{copy.entry}</FieldLabel>
        <NativeSelect
          id={entry}
          className="w-full min-w-0 max-w-sm [&>select]:scroll-mb-24"
          disabled={disabled || !chapters.size}
          value={entryId ?? ''}
          aria-invalid={unavailable}
          aria-describedby={entryId || required ? help : undefined}
          onChange={(event) => onChange(event.currentTarget.value || null)}
        >
          <NativeSelectOption value="" disabled={required}>
            {required ? copy.pick : copy.ordinary}
          </NativeSelectOption>
          {Array.from(chapters, ([id, title]) => (
            <NativeSelectOption key={id} value={id} disabled={unavailable && entryId === id}>
              {title && title !== id ? title : ''}
              {!title || title === id || peers.has(id)
                ? (title && title !== id ? ' · ' : '') + shortenIdentifier(id, peers.get(id))
                : ''}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      {entryId || required ? (
        <p id={help} className={unavailable ? 'text-destructive' : 'studio-help'}>
          {unavailable ? copy.missing_entry : copy.help}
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
  const chapters = [problem.occurrenceId, ...(problem.destinationId ? [problem.destinationId] : [])];
  const peers = identityPeers(
    chapters,
    (id) => id,
    (id) => [title?.(id)],
  );
  const renderChapter = (id: string) => {
    const name = title?.(id);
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
  const feedback = useRef<HTMLDivElement>(null);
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
      <p className="font-semibold">
        {renderChapter(problem.occurrenceId)}
        {problem.language ? ' · ' + problem.language : null}
        {problem.destinationId ? <> → {renderChapter(problem.destinationId)}</> : null}
      </p>
      <p>{gamebookProblemText(locale, problem)}</p>
      {action}
      <Suspense fallback={null}>
        <GamebookReleaseSource source={source} locale={locale} problem={problem} />
      </Suspense>
    </div>
  );
}
