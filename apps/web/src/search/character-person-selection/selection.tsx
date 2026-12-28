import { identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { pickerSearch } from '../picker-suggestions';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { EntityPicker } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import {
  ConditionEntityLookupError,
  resolveConditionEntityLabels,
  searchConditionEntityWindow,
  type ConditionEntityContext,
  type ConditionEntityLabelResult,
} from '../condition-entity';
import type { CharacterPersonMode } from '../character-person';
import {
  CHARACTER_PERSON_WORK_LIMIT,
  editCharacterPersonSelection,
  type CharacterPersonSelection,
  type CharacterPersonSelectionMetadata,
} from './model';

type Reader = { current(): boolean; identity: string; ready: boolean };
type MessageOptions = { locale: (typeof locales)[number] };
function options(locale: string): MessageOptions {
  return { locale: locales.find((value) => value === locale) ?? 'en' };
}

function failureText(error: unknown, locale: string): string {
  const opts = options(locale);
  if (error instanceof ConditionEntityLookupError) {
    if (error.failure === 'restart') return m.search_suggestions_restart({}, opts);
    if (error.failure === 'credentials') return m.search_suggestions_credentials({}, opts);
    if (error.failure === 'invalid') return m.search_suggestions_invalid({}, opts);
    if (error.failure === 'preparing') return m.character_person_preparing({}, opts);
  }
  return m.search_suggestions_unavailable({}, opts);
}

type Labels = {
  key: string;
  state: 'loading' | 'ready' | 'failed';
  value?: ConditionEntityLabelResult;
  error?: unknown;
};

/** One feature operand uses the existing keyboard picker and exact-identity lookup mechanism. */
function Operand({
  kind,
  ids,
  targets,
  context,
  reader,
  onSelect,
  onRemove,
  onReady,
  retryMetadata,
}: {
  kind: 'work' | 'role';
  ids: readonly string[];
  targets: readonly string[];
  context: ConditionEntityContext;
  reader: Reader;
  onSelect(id: string): void;
  onRemove(index: number): void;
  onReady(ready: boolean): void;
  retryMetadata(): void;
}) {
  const opts = options(context.locale);
  const label = kind === 'work' ? m.character_person_works({}, opts) : m.character_person_role({}, opts);
  const headingId = useId();
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify([reader.identity, context, targets, ids]);
  const retryPlan = useRef<{ key: string; ids: string[] } | undefined>(undefined);
  const [labels, setLabels] = useState<Labels>();
  const [failure, setFailure] = useState<unknown>();
  const available = reader.ready && context.available && targets.length > 0;
  const currentLabels = labels?.key === key && reader.current() ? labels : undefined;
  const resolved = currentLabels?.value?.labels ?? {};
  const ready =
    ids.length === 0 ||
    (available && currentLabels?.state === 'ready' && ids.every((id) => resolved[id.toLowerCase()]));

  useEffect(() => onReady(Boolean(ready)), [Boolean(ready), onReady]);
  useEffect(() => {
    setFailure(undefined);
    if (!available || !reader.current()) return;
    const plan = retryPlan.current?.key === key ? retryPlan.current.ids : undefined;
    if (retryPlan.current?.key === key) retryPlan.current = undefined;
    const requested = plan ?? [...ids];
    const requestedKeys = new Set(requested.map((id) => id.toLowerCase()));
    const controller = new AbortController();
    let active = true;
    setLabels((previous) =>
      previous?.key === key ? { ...previous, state: 'loading', error: undefined } : { key, state: 'loading' },
    );
    void resolveConditionEntityLabels(requested, targets, context, controller.signal)
      .then((value) => {
        if (!active || controller.signal.aborted || !reader.current()) return;
        setLabels((previous) => {
          const prior = previous?.key === key ? previous.value : undefined;
          return {
            key,
            state: 'ready',
            value: {
              labels: { ...(prior?.labels ?? {}), ...value.labels },
              withheld: [
                ...new Set([...(prior?.withheld ?? []).filter((id) => !requestedKeys.has(id)), ...value.withheld]),
              ],
              failures: {
                ...Object.fromEntries(Object.entries(prior?.failures ?? {}).filter(([id]) => !requestedKeys.has(id))),
                ...value.failures,
              },
            },
          };
        });
      })
      .catch((error) => {
        if (!active || controller.signal.aborted || !reader.current()) return;
        if (!(error instanceof ConditionEntityLookupError)) throw error;
        setLabels({ key, state: 'failed', error });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [key, available, retry]);

  const search = useMemo(
    () =>
      pickerSearch(async (text, signal, page) => {
        if (!reader.current()) throw new DOMException('Reader retired', 'AbortError');
        setFailure(undefined);
        try {
          const candidates = await searchConditionEntityWindow(text, targets, context, signal, page);
          signal.throwIfAborted();
          if (!reader.current()) throw new DOMException('Reader retired', 'AbortError');
          return candidates;
        } catch (error) {
          if (!signal.aborted && reader.current()) setFailure(error);
          throw error;
        }
      }),
    [key],
  );

  const labelFailure = ids
    .map((id) => currentLabels?.value?.failures[id.toLowerCase()])
    .find((value) => value !== undefined);
  const error =
    failure ?? currentLabels?.error ?? (labelFailure ? new ConditionEntityLookupError(labelFailure) : undefined);
  const unresolved = ids.length > 0 && !ready;
  const loading = available && ids.length > 0 && (!currentLabels || currentLabels.state === 'loading');
  const disabled = !available || (kind === 'work' && ids.length >= CHARACTER_PERSON_WORK_LIMIT);
  const peers = identityPeers(
    ids,
    (id) => id,
    (id) => {
      const entry = resolved[id.toLowerCase()];
      return [entry?.label, entry?.type];
    },
  );
  const retryIds = ids.filter((id) => {
    const normalized = id.toLowerCase();
    return (
      !resolved[normalized] &&
      (currentLabels?.value?.withheld.includes(normalized) ||
        currentLabels?.value?.failures[normalized] === 'unavailable' ||
        currentLabels?.value?.failures[normalized] === 'preparing')
    );
  });
  const retryAvailable =
    (error instanceof ConditionEntityLookupError && error.failure === 'restart') || retryIds.length > 0;
  return (
    <section aria-labelledby={headingId} className="space-y-2" aria-busy={loading}>
      <h2 id={headingId} className="text-sm font-medium">
        {label}
      </h2>
      {ids.length > 0 && (
        <ul role="list" className="divide-y divide-border">
          {ids.map((id, index) => {
            const selected = resolved[id.toLowerCase()];
            return (
              <li key={`${index}:${id}`} className="flex min-w-0 items-center justify-between gap-2 py-2">
                <input type="hidden" name={kind} value={id} />
                <span className="min-w-0 break-words" dir="auto">
                  {selected ? (
                    <>
                      {selected.label}
                      <span className="ml-2 text-xs text-muted-foreground">{selected.type}</span>
                    </>
                  ) : (
                    <>
                      <span>{m.character_person_unresolved({}, opts)}</span>
                    </>
                  )}
                  {(!selected || peers.has(id)) && (
                    <>
                      {' '}
                      <ResourceIdentifier value={id} peers={peers.get(id)} locale={opts.locale} />
                    </>
                  )}
                </span>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="ui-touch-target h-auto min-h-8 shrink-0 whitespace-normal"
                  onClick={() => onRemove(index)}
                >
                  {m.refinement_remove({ value: selected?.label ?? label }, opts)}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <EntityPicker
        key={key}
        search={search}
        src={coverSrc}
        value={[]}
        label={label}
        placeholder={m.condition_choose_value({}, opts)}
        disabled={disabled}
        onValueChange={(values) => {
          if (reader.current() && values[0]) onSelect(values[0].id);
        }}
      />
      {loading && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.character_person_resolving({}, opts)}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {failureText(error, context.locale)}
        </p>
      )}
      {unresolved && !loading && !error && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.condition_entity_unresolved({}, opts)}
        </p>
      )}
      {(retryAvailable || (unresolved && !loading && !error)) && available && (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="ui-touch-target h-auto min-h-8 whitespace-normal"
          onClick={() => {
            if (!reader.current()) return;
            if (error instanceof ConditionEntityLookupError && error.failure === 'restart') retryMetadata();
            else {
              if (!retryIds.length) return;
              retryPlan.current = { key, ids: retryIds };
              setRetry((value) => value + 1);
            }
          }}
        >
          {m.character_person_retry({}, opts)}
        </Button>
      )}
    </section>
  );
}

export function CharacterPersonSelectionFields({
  value,
  onChange,
  mode,
  locale,
  languages,
  metadata,
  preparing,
  reader,
  retryMetadata,
  onReady,
}: {
  value: CharacterPersonSelection;
  onChange(value: CharacterPersonSelection): void;
  mode: CharacterPersonMode;
  locale: string;
  languages: readonly string[];
  metadata: CharacterPersonSelectionMetadata | undefined;
  preparing: boolean;
  reader: Reader;
  retryMetadata(): void;
  onReady(ready: boolean): void;
}) {
  const opts = options(locale);
  // Works mode has no work operand, so its role does not wait for a selected work.
  const worksMode = mode === 'works';
  const [worksReady, setWorksReady] = useState(false);
  const [roleReady, setRoleReady] = useState(false);
  const valuesKey = JSON.stringify(value);
  const context = useMemo<ConditionEntityContext>(
    () => ({
      locale,
      languages,
      reader: reader.identity,
      ...(metadata ? { release: metadata.release } : {}),
      available: !!metadata && reader.ready,
    }),
    [locale, JSON.stringify(languages), reader.identity, metadata],
  );
  const current =
    (worksMode || worksReady) &&
    roleReady &&
    value.works.length <= CHARACTER_PERSON_WORK_LIMIT &&
    (!value.role || worksMode || value.works.length > 0);
  useEffect(() => {
    onReady(current);
  }, [current, valuesKey, onReady]);
  return (
    <div className="space-y-4 sm:col-span-2">
      {!worksMode && <p className="text-sm text-muted-foreground">{m.character_person_works_help({}, opts)}</p>}
      {preparing || !reader.ready ? (
        <p role="status">{m.character_person_preparing({}, opts)}</p>
      ) : !metadata ? (
        <div role="status">
          <p>{m.condition_metadata_unavailable({}, opts)}</p>
          <Button
            variant="link"
            size="sm"
            className="ui-touch-target h-auto min-h-8 whitespace-normal"
            type="button"
            onClick={retryMetadata}
          >
            {m.character_person_retry({}, opts)}
          </Button>
        </div>
      ) : null}
      {!worksMode && (
        <Operand
          kind="work"
          ids={value.works}
          targets={metadata?.workTargets ?? []}
          context={{ ...context, workContext: true }}
          reader={reader}
          onSelect={(id) => onChange(editCharacterPersonSelection(value, { kind: 'work', id }, mode))}
          onRemove={(index) => onChange(editCharacterPersonSelection(value, { kind: 'remove-work', index }, mode))}
          retryMetadata={retryMetadata}
          onReady={setWorksReady}
        />
      )}
      <p className="text-sm text-muted-foreground">
        {worksMode ? m.character_person_credit_role_help({}, opts) : m.character_person_role_help({}, opts)}
      </p>
      <Operand
        kind="role"
        ids={value.role ? [value.role] : []}
        targets={metadata?.roleTargets[mode] ?? []}
        context={{
          ...context,
          available: context.available && (worksMode || (value.works.length > 0 && worksReady)),
        }}
        reader={reader}
        onSelect={(id) => onChange(editCharacterPersonSelection(value, { kind: 'role', id }, mode))}
        onRemove={() => onChange({ ...value, role: '' })}
        retryMetadata={retryMetadata}
        onReady={setRoleReady}
      />
      {(worksMode || value.works.length > 0) && metadata && metadata.roleTargets[mode].length === 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.character_person_roles_unavailable({}, opts)}
        </p>
      )}
    </div>
  );
}
