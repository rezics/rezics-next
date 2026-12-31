import { useCriteriaQuery } from './header-search/criteria-query';
import { useCallback, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import {
  CharacterPersonSelectionFields,
  useCharacterPersonReader,
  readCharacterPersonSelectionMetadata,
  editCharacterPersonSelection,
  type CharacterPersonSelection,
  type CharacterPersonSelectionMetadata,
} from './character-person-selection';
import type { DiscoveryState } from './discovery';
import { characterPersonQueryOptions } from './character-person-window-query';
import { characterPersonWindowFacts } from './character-person-window';
import { SearchWindowControls, useSearchWindow } from './search-window';
import { DiscoveryKinds } from './discovery-kinds';
import { QuerySharePreview } from './query-share-preview';
import { subjectVisitReturnHref } from '../features/pages/subject-visit-navigation';
export { characterPersonQueryOptions } from './character-person-window-query';
import { DiscoveryResults } from './discovery-results';
import { ResultEmptyState } from './result-empty-state';
import {
  type CharacterPersonMode,
  type CharacterPersonSearch,
  characterPersonHref,
  characterPersonSearchFromFields,
  creditRoleIds,
  parseCharacterPersonSearch,
  type CharacterPersonForm as CharacterPersonFormState,
  type ParsedCharacterPersonSearch,
} from './character-person';
import { resolveConditionEntityLabels } from './condition-entity';
import { readCharacterPersonKinds, prepareCharacterPersonShare } from './character-person-window-server';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';

function messageOptions(locale: string) {
  return { locale: locales.find((value) => value === locale) ?? 'en' };
}

function searchPath(locale: string): string {
  return `/${encodeURIComponent(locale)}/search/characters`;
}

function formMode(value: string): CharacterPersonMode {
  return value === 'people' || value === 'works' ? value : 'characters';
}

function searchForm(search: CharacterPersonSearch): CharacterPersonFormState {
  return {
    mode: search.mode,
    name: search.name,
    works: search.works.join('\n'),
    role: search.role ?? '',
    languages: search.languages.join(', '),
    threshold: String(search.threshold),
    sort: search.sort,
  };
}

function modeChoices(options: ReturnType<typeof messageOptions>) {
  return [
    { value: 'characters', label: m.character_person_characters({}, options) },
    { value: 'people', label: m.character_person_people({}, options) },
    { value: 'works', label: m.character_person_credited_works({}, options) },
  ];
}

function CharacterPersonForm({
  form,
  name,
  onNameChange,
  kinds,
  locale,
  reader,
  metadata,
  preparing,
  retryMetadata,
  onDraftChange,
  onReady,
}: {
  form: CharacterPersonFormState;
  name: string;
  onNameChange(value: string): void;
  kinds: readonly string[];
  locale: string;
  reader: ReturnType<typeof useCharacterPersonReader>;
  metadata: CharacterPersonSelectionMetadata | undefined;
  preparing: boolean;
  retryMetadata(): void;
  onDraftChange(): void;
  onReady(ready: boolean): void;
}) {
  const options = messageOptions(locale);
  const modes = modeChoices(options);
  const thresholds = [
    { value: '0', label: m.character_person_threshold_0({}, options) },
    { value: '1', label: m.character_person_threshold_1({}, options) },
    { value: '2', label: m.character_person_threshold_2({}, options) },
  ];
  const orders = [
    { value: 'name', label: m.character_person_sort_name({}, options) },
    { value: 'relevance', label: m.character_person_sort_relevance({}, options) },
  ];
  const [mode, setMode] = useState(formMode(form.mode));
  const { form: formRef, inHeader } = useCriteriaQuery({
    query: form.name,
    label: m.character_person_name({}, options),
    scopeLabel: modes.find((entry) => entry.value === mode)!.label,
    onChange: onNameChange,
  });
  const [languages, setLanguages] = useState(form.languages);
  const [threshold, setThreshold] = useState(form.threshold);
  const [selection, setSelection] = useState<CharacterPersonSelection>({
    works: form.works.split(/\r?\n/).filter(Boolean),
    role: form.role,
  });
  const [selectionReady, setSelectionReady] = useState(false);
  const markReady = useCallback(
    (ready: boolean) => {
      setSelectionReady(ready);
      onReady(ready);
    },
    [onReady],
  );
  const changeSelection = (value: CharacterPersonSelection) => {
    if (value === selection) return;
    markReady(false);
    setSelection(value);
    onDraftChange();
  };
  const languageValues = languages
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
  const validLanguages =
    languageValues.length > 0 &&
    languageValues.length <= 8 &&
    languageValues.every((tag) => /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/.test(tag));
  const usableMetadata = validLanguages ? metadata : undefined;
  const hasSelection = selection.works.length > 0 || selection.role !== '';
  const canApply = !hasSelection || (selectionReady && !!usableMetadata && !preparing && reader.ready);
  return (
    <form
      ref={formRef}
      action={searchPath(locale)}
      method="get"
      className="grid min-w-0 gap-4 sm:grid-cols-2"
      onChange={onDraftChange}
      onSubmit={(event) => {
        if (!canApply || !reader.current()) event.preventDefault();
      }}
    >
      <label className="grid min-w-0 gap-1 text-sm">
        <span className="font-medium">{m.character_person_mode({}, options)}</span>
        <Select
          name="mode"
          items={modes}
          value={mode}
          onValueChange={(nextSelectValue) => {
            const next = formMode(nextSelectValue ?? '');
            setMode(next);
            const edited = editCharacterPersonSelection(selection, { kind: 'mode' });
            // Work operands do not apply to works mode, so none remains in a hidden draft.
            changeSelection(next === 'works' ? { ...edited, works: [] } : edited);
          }}
        >
          <SelectTrigger className="ui-touch-target w-full min-w-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {modes.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </label>
      <div className="grid min-w-0 gap-1 text-sm">
        {mode === 'works' && kinds.map((kind) => <input key={kind} type="hidden" name="kinds" value={kind} />)}
        {inHeader ? (
          <input type="hidden" name="name" value={name} />
        ) : (
          <label className="grid gap-1 font-medium">
            {m.character_person_name({}, options)}
            <Input name="name" value={name} onChange={(event) => onNameChange(event.target.value)} />
          </label>
        )}
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" name="syntax" value="advanced" defaultChecked={form.syntax === 'advanced'} />
          {m.search_text_operators({}, options)}
        </label>
      </div>
      <CharacterPersonSelectionFields
        key={JSON.stringify([selection, mode, languages, reader.identity, usableMetadata?.release])}
        value={selection}
        onChange={changeSelection}
        mode={mode}
        locale={locale}
        languages={languageValues}
        metadata={usableMetadata}
        preparing={preparing}
        reader={reader}
        retryMetadata={retryMetadata}
        onReady={markReady}
      />
      <label className="grid min-w-0 gap-1 text-sm">
        <span className="font-medium">{m.character_person_languages({}, options)}</span>
        <Input
          name="language"
          value={languages}
          onChange={(event) => {
            markReady(false);
            setLanguages(event.currentTarget.value);
          }}
        />
      </label>
      <label className="grid min-w-0 gap-1 text-sm">
        <span className="font-medium">{m.character_person_threshold({}, options)}</span>
        <Select
          name="threshold"
          items={thresholds}
          value={threshold === '' ? null : threshold}
          onValueChange={(value) => {
            setThreshold(value ?? '');
            onDraftChange();
          }}
        >
          <SelectTrigger className="ui-touch-target w-full min-w-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {thresholds.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm">
        <span className="font-medium">{m.character_person_sort({}, options)}</span>
        <Select
          name="sort"
          items={orders}
          onValueChange={onDraftChange}
          defaultValue={form.sort === '' ? null : form.sort}
        >
          <SelectTrigger className="ui-touch-target w-full min-w-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {orders.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </label>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={!canApply || !reader.ready}>
          {m.character_person_apply({}, options)}
        </Button>
      </div>
    </form>
  );
}

export function CharacterPersonSearchPage({
  locale,
  parsed,
  principal,
}: {
  locale: string;
  parsed: ParsedCharacterPersonSearch;
  principal: string;
}) {
  const options = messageOptions(locale);
  const router = useRouter({ warn: false });
  const executedHref = characterPersonHref(locale, parsed.search, parsed.search.cursor);
  const reader = useCharacterPersonReader(locale, executedHref);
  // A pending router address can precede replacement of the rendered match's props.
  const current = () => {
    if (!reader.current()) return false;
    if (!router) return true;
    const location = router.state.location;
    const actual = parseCharacterPersonSearch(location.search, locale);
    return (
      location.pathname.replace(/\/$/, '') === '/search/characters' &&
      !actual.error &&
      characterPersonHref(locale, actual.search, actual.search.cursor) === executedHref
    );
  };
  const form = parsed.form ?? searchForm(parsed.search);
  const [name, setName] = useState(form.name);
  const [criteriaDirty, setDirty] = useState(false);
  const dirty = criteriaDirty || name !== form.name;
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const [selectionReady, setSelectionReady] = useState(
    parsed.search.works.length === 0 && !parsed.search.role && !parsed.error,
  );
  const markDirty = useCallback(() => setDirty(true), []);
  const metadata = useQuery({
    queryKey: ['character-person-selection-metadata', reader.identity],
    queryFn: async ({ signal }) => {
      const result = await readCharacterPersonSelectionMetadata({ signal });
      signal.throwIfAborted();
      if (!current()) throw new DOMException('Reader retired', 'AbortError');
      return result;
    },
    enabled: reader.ready && current(),
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const currentMetadata = metadata.isError || metadata.isFetching ? undefined : (metadata.data ?? undefined);
  const selected = parsed.search.works.length > 0 || !!parsed.search.role;
  const enabled =
    reader.ready && current() && !parsed.error && !dirty && selectionReady && (!selected || !!currentMetadata);
  const query = useQuery({
    ...characterPersonQueryOptions(locale, parsed.search, `${principal}:${reader.identity}`, current),
    enabled,
  });
  const state: DiscoveryState = parsed.error
    ? { status: 'invalid' }
    : !enabled || query.isFetching
      ? { status: 'loading' }
      : query.isError
        ? { status: 'unavailable' }
        : (query.data?.discovery ?? { status: 'loading' });
  // Role labels for credited hits use the same release-bound reader as the selection's role operand.
  const roleIds = state.status === 'ready' ? creditRoleIds(state.page.hits) : [];
  const roleTargets = currentMetadata?.roleTargets.works ?? [];
  const roleLabels = useQuery({
    queryKey: ['character-person-credit-roles', locale, reader.identity, currentMetadata?.release, roleIds],
    queryFn: async ({ signal }) => {
      const result = await resolveConditionEntityLabels(
        roleIds,
        roleTargets,
        {
          locale,
          languages: parsed.search.languages,
          reader: reader.identity,
          ...(currentMetadata ? { release: currentMetadata.release } : {}),
          available: true,
        },
        signal,
      );
      signal.throwIfAborted();
      if (!current()) throw new DOMException('Reader retired', 'AbortError');
      return result;
    },
    enabled:
      parsed.search.mode === 'works' &&
      roleIds.length > 0 &&
      roleTargets.length > 0 &&
      !!currentMetadata &&
      reader.ready &&
      current(),
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const facts = characterPersonWindowFacts(locale, parsed, state, current);
  const windowNavigation = useSearchWindow({
    cursor: facts.cursor,
    href: facts.href,
    isCurrent: facts.current,
    locale,
    session: principal,
    ready: facts.ready,
    settled: facts.settled,
    preparing: facts.preparing,
    recoverable: facts.recoverable,
    checkpoint: facts.checkpoint,
    enabled: facts.enabled && !dirty,
  });
  const next = state.status === 'ready' ? state.page.next : null;
  const sparse = state.status === 'ready' && state.page.hits.length === 0 && next !== null;
  return (
    <div className="mx-auto max-w-5xl space-y-3 px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <PageHeading>{m.character_person_heading({}, options)}</PageHeading>
        <a className="ui-touch-target content-center text-sm underline" href={`/${encodeURIComponent(locale)}/search`}>
          {m.character_person_mixed_search({}, options)}
        </a>
      </div>
      <NativeDisclosure
        open={Boolean(parsed.error || !parsed.search.name || selected || dirty)}
        label={
          <>
            {m.search_edit_criteria({}, options)}
            {!parsed.error && (
              <span className="text-muted-foreground">
                {' · '}
                {modeChoices(options).find(({ value }) => value === parsed.search.mode)?.label}
                {parsed.search.name && (
                  <>
                    {' '}
                    · <bdi>{parsed.search.name}</bdi>
                  </>
                )}
                {parsed.search.threshold > 0 && (
                  <>
                    {' · '}
                    {parsed.search.threshold === 1
                      ? m.release_search_spoilers_1({}, options)
                      : m.release_search_spoilers_2({}, options)}
                  </>
                )}
              </span>
            )}
          </>
        }
      >
        <CharacterPersonForm
          form={form}
          name={name}
          onNameChange={setName}
          kinds={parsed.search.kinds}
          locale={locale}
          reader={reader}
          metadata={currentMetadata}
          preparing={metadata.isFetching}
          retryMetadata={() => {
            void metadata.refetch();
          }}
          onDraftChange={markDirty}
          onReady={setSelectionReady}
        />
      </NativeDisclosure>
      {parsed.search.mode === 'works' && !dirty && state.status === 'ready' && (
        <form action={searchPath(locale)} method="get" className="min-w-0">
          <input type="hidden" name="mode" value="works" />
          <input type="hidden" name="name" value={parsed.search.name} />
          {parsed.search.syntax && <input type="hidden" name="syntax" value={parsed.search.syntax} />}
          {parsed.search.role && <input type="hidden" name="role" value={parsed.search.role} />}
          {parsed.search.languages.map((language) => (
            <input key={language} type="hidden" name="language" value={language} />
          ))}
          <input type="hidden" name="threshold" value={String(parsed.search.threshold)} />
          <input type="hidden" name="sort" value={parsed.search.sort} />
          <DiscoveryKinds
            key={JSON.stringify([executedHref, state.page.as_of])}
            initial={state.page.kinds}
            checkpoint={state.page.as_of}
            selected={parsed.search.kinds}
            locale={locale}
            hydrated={hydrated}
            load={(cursor, signal) =>
              readCharacterPersonKinds({
                data: { locale, search: parsed.search, cursor },
                signal,
              })
            }
          />
        </form>
      )}
      {parsed.search.mode === 'works' && !dirty && state.status === 'ready' && (
        <QuerySharePreview
          key={executedHref}
          locale={locale}
          changed={false}
          prepare={(signal) =>
            prepareCharacterPersonShare({
              data: { locale, search: characterPersonSearchFromFields({ ...parsed.search, cursor: undefined }) },
              signal,
            })
          }
        />
      )}
      {parsed.error && (
        <p className="text-sm text-destructive" role="alert">
          {parsed.error === 'role_requires_work'
            ? m.character_person_role_requires_work({}, options)
            : m.character_person_invalid({}, options)}
        </p>
      )}
      <section
        ref={windowNavigation.regionRef}
        aria-label={m.character_person_results({}, options)}
        data-character-person-results
        data-search-recovery={state.status === 'ready' ? undefined : state.status}
        tabIndex={-1}
        aria-busy={!dirty && state.status === 'loading'}
        className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-4"
      >
        {dirty ? (
          <p role="status" className="text-muted-foreground">
            {m.character_person_apply_changes({}, options)}
          </p>
        ) : sparse ? (
          <ResultEmptyState locale={locale} title={m.character_person_page_empty({}, options)} />
        ) : (
          <DiscoveryResults
            state={state}
            locale={locale}
            creditRoleLabels={roleLabels.data?.labels}
            subjectHrefFor={(subject) => subjectVisitReturnHref(subject, locale, executedHref)}
            {...(state.status === 'restart' ? { restartHref: facts.firstHref } : {})}
          />
        )}
        {!dirty && ['unavailable', 'not-ready', 'preparing'].includes(state.status) && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (current()) void query.refetch({ cancelRefetch: false });
            }}
          >
            {m.character_person_retry({}, options)}
          </Button>
        )}
      </section>
      {!dirty && facts.enabled && (
        <SearchWindowControls
          compact
          restartInResults={state.status === 'restart'}
          window={windowNavigation}
          cursor={facts.cursor}
          query={parsed.search.name}
          locale={locale}
          next={next}
          nextLabel={m.character_person_continue({}, options)}
          enabled={state.status !== 'loading'}
        />
      )}
    </div>
  );
}
