import { useQuery } from '@tanstack/react-query';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { readWithin } from '../kernel/read-deadline';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { readConditionConceptReference } from '../search/condition-concept';
import { conditionChoiceLabels } from '../search/condition-editor-model';
import {
  ConditionEntityLookupError,
  isConditionEntityIdentifier,
  searchConditionEntityWindow,
} from '../search/condition-entity';
import { pickerSearch, type PickerWindow } from '../search/picker-suggestions';
import { searchReadTimeout } from '../search/search-read-timeout';
import { interestLabel } from './topic-selection';
import { readInterestScope, type InterestProperty } from './interest-scope';

type Interest = { property: InterestProperty; scheme: string; concept: string; label: string };
type Scope = NonNullable<Awaited<ReturnType<typeof readInterestScope>>>;

export function InterestPicker({ disabled, onAdd }: { disabled: boolean; onAdd: (term: Interest) => void }) {
  const locale = getLocale();
  const visit = useId();
  const root = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  const scope = useRef<Scope | null>(null);
  const [choice, setChoice] = useState<EntityPickerSubject>();

  // Read public metadata on the first search. Retry with the current release if it has changed.
  async function definitions(signal: AbortSignal) {
    const current = scope.current ?? (await readInterestScope({ signal }));
    signal.throwIfAborted();
    if (!current) throw new ConditionEntityLookupError('metadata');
    scope.current = current;
    return current;
  }

  function search(text: string, signal: AbortSignal, page?: PickerWindow) {
    return readWithin(
      async (request) => {
        const { types, digest } = await definitions(request);
        try {
          const hits = await searchConditionEntityWindow(
            text,
            types,
            { available: true, locale, release: digest },
            request,
            page,
          );
          return { items: hits.items.filter((hit) => types.includes(hit.types[0] ?? '')), next: hits.next };
        } catch (error) {
          if (!request.aborted && error instanceof ConditionEntityLookupError && error.failure === 'restart')
            scope.current = null;
          throw error;
        }
      },
      signal,
      searchReadTimeout,
    );
  }

  const reference = useQuery({
    queryKey: ['interest-concept', visit, locale, choice?.id],
    enabled: !disabled && !!choice,
    retry: false,
    gcTime: 0,
    networkMode: 'always',
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      readWithin(
        async (request) => {
          const { digest, properties } = await definitions(request);
          const result = await readConditionConceptReference(
            choice!.id,
            locale,
            { enabled: true, key: visit, releaseDigest: digest },
            request,
          );
          request.throwIfAborted();
          if (result.status === 'restart') scope.current = null;
          return { result, properties };
        },
        signal,
        searchReadTimeout,
      ),
  });

  function focusPicker() {
    root.current?.querySelector<HTMLElement>('[role="combobox"]:not(:disabled), button:not(:disabled)')?.focus();
  }

  function pick(next?: EntityPickerSubject) {
    if (disabled || choice === next) return;
    moveFocus.current = true;
    setChoice(next);
  }

  // Focus the replacement before the dialog restores focus after the old control disappears.
  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    focusPicker();
  }, [choice]);

  const data = reference.isSuccess && !reference.isFetching ? reference.data : undefined;
  const resolved = data?.result.status === 'ready' ? data.result : undefined;
  const label = interestLabel(resolved?.label ?? '') || interestLabel(choice?.title ?? '');
  const schemes = conditionChoiceLabels(
    (resolved?.schemes ?? [])
      .filter(({ id }) => isConditionEntityIdentifier(id))
      .map(({ id, label }) => ({ value: id, label: label?.trim() ?? '' })),
  );

  return (
    <div ref={root} className="grid min-w-0 gap-1 text-sm">
      {!choice ? (
        <EntityPicker
          inlineResults
          key={locale}
          label={m.condition_concept_interest_search()}
          placeholder={m.condition_concept_interest_search()}
          value={[]}
          disabled={disabled}
          src={coverSrc}
          search={pickerSearch(search)}
          onValueChange={([item]) => pick(item)}
        />
      ) : (
        <>
          <div className="flex min-w-0 items-center justify-between gap-2">
            <span dir="auto" className="min-w-0 font-medium [overflow-wrap:anywhere]">
              {resolved?.label || choice.title}
            </span>
            <Button
              type="button"
              size="sm"
              variant="link"
              className="ui-touch-target px-0"
              disabled={disabled}
              onClick={() => pick()}
            >
              {m.search_empty_search()}
            </Button>
          </div>
          {reference.isPending || reference.isFetching ? (
            <p role="status" className="text-muted-foreground">
              {m.condition_concept_reading()}
            </p>
          ) : !data || !schemes.length || !label ? (
            <div className="flex flex-wrap items-center gap-1">
              <span role="status" className="text-muted-foreground">
                {data?.result.status === 'unsupported'
                  ? m.condition_concept_interest_missing()
                  : m.condition_concept_metadata_unavailable()}
              </span>
              {data?.result.status !== 'unsupported' && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ui-touch-target"
                  disabled={disabled}
                  onClick={() => {
                    focusPicker();
                    void reference.refetch();
                  }}
                >
                  {m.condition_concept_retry_reference()}
                </Button>
              )}
            </div>
          ) : (
            schemes.map(({ value, label: scheme }) => (
              <div key={value} role="group" aria-label={scheme} className="flex min-w-0 flex-wrap items-center gap-2">
                <span dir="auto" className="min-w-0 flex-auto text-muted-foreground [overflow-wrap:anywhere]">
                  {scheme}
                </span>
                <div className="flex min-w-0 flex-wrap gap-2">
                  {data.properties.map((property) => (
                    <Button
                      key={property}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="ui-touch-target"
                      disabled={disabled}
                      onClick={() => {
                        onAdd({ property, scheme: value.toLowerCase(), concept: choice.id.toLowerCase(), label });
                        pick();
                      }}
                    >
                      {property === 'schema:keywords'
                        ? m.condition_concept_interest_tag()
                        : m.condition_concept_interest_genre()}
                    </Button>
                  ))}
                </div>
              </div>
            ))
          )}
        </>
      )}
    </div>
  );
}
