import { useCriteriaQuery } from './header-search/criteria-query';
import { readCalendarDate } from '@rezics/filter';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FormActions, FormFields, FormSection } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { PickerNavigation, type PickerPosition } from './picker-navigation';
import { canSearchAll, readPickerResults } from './picker-suggestions';
import { addressOrId } from '../subject/pasted-reference';
import { searchSubjectChoices } from '../subject/choice-search';
import { quantityUnitLabel } from '../subject/quantity-presentation';
import { ConditionLanguages } from './language-preferences';
import { calendarPrecision } from './condition-calendar';
import { useConditionComposition } from './condition-composition';
import {
  HEADER_SUGGESTION_LIMIT,
  loadGlobalHeaderSuggestions,
  readHeaderSuggestions,
} from './header-search/suggestions';
import type { SuggestionResult } from './suggestions';
import { localizedLabel } from './results';
import {
  parseReleaseSearchDraft,
  type ParsedReleaseSearch,
  type ReleaseSearchForm,
  type ReleaseSearchSelections,
  type ReleaseSearchSubjectSelection,
  type ReleaseSearchType,
} from './release-search';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';

type ReleaseChoices = Pick<SuggestionResult, 'subjects' | 'types'> & { next?: string | null };

async function readReleaseChoices(
  text: string,
  locale: string,
  signal: AbortSignal,
  page?: PickerPosition,
): Promise<ReleaseChoices> {
  if (page) return readPickerResults(text, signal, locale, 'global', page);
  if (!addressOrId(text)) return readHeaderSuggestions(loadGlobalHeaderSuggestions, text, locale, signal);
  const [match] = await searchSubjectChoices(text, signal);
  const type = match?.types[0];
  if (!match || !type) return { subjects: [], types: {} };
  return {
    subjects: [{ id: match.id, labels: { [locale]: match.title }, type, summary: null }],
    types: { [type]: { [locale]: match.typeLabel } },
  };
}

const subjectFields = ['platform', 'developer', 'publisher'] as const;
type SubjectField = (typeof subjectFields)[number];
type ConditionComposition = ReturnType<typeof useConditionComposition>;
type ReleaseCriteriaDraft = { form: ReleaseSearchForm; languageTags: string[] };
type CriteriaField = keyof ReleaseSearchForm;
const semanticFields = [
  'platform',
  'releaseLanguage',
  'gte',
  'lte',
  'ageGte',
  'ageLte',
  'ageUnit',
  'developer',
  'publisher',
] as const;
type SemanticField = (typeof semanticFields)[number];

function languageTags(form: ReleaseSearchForm, invalid: boolean): string[] {
  if (form.language === '') return invalid ? [''] : [];
  return form.language.split(',').map((tag) => tag.trim());
}

function draftFor(parsed: ParsedReleaseSearch): ReleaseCriteriaDraft {
  return { form: parsed.form, languageTags: languageTags(parsed.form, parsed.invalid.includes('language')) };
}

function draftInput(draft: ReleaseCriteriaDraft): Record<string, unknown> {
  return {
    ...draft.form,
    language: draft.languageTags.length ? draft.languageTags : undefined,
  };
}

function releaseLanguageMeaning(subtype: string, platform: string, types: readonly ReleaseSearchType[]): string {
  const controls = types.find((type) => type.id === subtype)?.controls;
  if (platform) {
    if (controls?.platform?.languageQualifier)
      return `qualifier:${controls.platform.property}:${controls.platform.languageQualifier}`;
    return 'unsupported-platform-language';
  }
  return controls?.language ? `statement:${controls.language.property}` : 'unsupported-language';
}

function criteriaMeaning(field: SemanticField, subtype: string, platform: string, types: readonly ReleaseSearchType[]) {
  const controls = types.find((type) => type.id === subtype)?.controls;
  if (field === 'platform') return controls?.platform?.property ?? 'unsupported-platform';
  if (field === 'releaseLanguage') return releaseLanguageMeaning(subtype, platform, types);
  if (field === 'gte' || field === 'lte') return controls?.date?.property ?? 'unsupported-date';
  if (field === 'ageGte' || field === 'ageLte' || field === 'ageUnit')
    return controls?.ageRating?.property ?? 'unsupported-age-rating';
  return controls?.producers.find((producer) => producer.role === field)?.property ?? `unsupported-${field}`;
}

function unitLabel(unit: string, locale: string): string {
  const noRelated = Object.create(null) as Parameters<typeof quantityUnitLabel>[1];
  return quantityUnitLabel(unit, noRelated, locale) ?? unit;
}

function issueText(
  field: keyof ReleaseSearchForm,
  draft: ReleaseCriteriaDraft,
  controls: ReleaseSearchType['controls'] | null,
  locale: string,
): string {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const labels: Record<keyof ReleaseSearchForm, string> = {
    subtype: m.release_search_subtype({}, options),
    q: m.release_search_text({}, options),
    platform: m.release_search_platform({}, options),
    releaseLanguage: m.release_search_languages({}, options),
    gte: m.release_search_date_lower({}, options),
    lte: m.release_search_date_upper({}, options),
    ageGte: m.release_search_age_lower({}, options),
    ageLte: m.release_search_age_upper({}, options),
    ageUnit: m.release_search_age_unit({}, options),
    developer: m.release_search_developer({}, options),
    publisher: m.release_search_publisher({}, options),
    language: m.condition_languages_label({}, options),
    sort: m.release_search_sort({}, options),
    threshold: m.release_search_spoilers({}, options),
    condition: m.release_search_condition({}, options),
  };
  const unsupported =
    (field === 'subtype' && !controls) ||
    (field === 'platform' && Boolean(draft.form.platform) && !controls?.platform) ||
    (field === 'releaseLanguage' &&
      Boolean(draft.form.releaseLanguage) &&
      (draft.form.platform ? !controls?.platform?.languageQualifier : !controls?.language)) ||
    ((field === 'gte' || field === 'lte') && Boolean(draft.form[field]) && !controls?.date) ||
    ((field === 'ageGte' || field === 'ageLte' || field === 'ageUnit') &&
      Boolean(draft.form[field]) &&
      (!controls?.ageRating || (field === 'ageUnit' && !controls.ageRating.units.includes(draft.form.ageUnit)))) ||
    ((field === 'developer' || field === 'publisher') &&
      Boolean(draft.form[field]) &&
      !controls?.producers.some((producer) => producer.role === field));
  return unsupported
    ? m.search_reader_condition_unsupported({ field: labels[field] }, options)
    : m.search_reader_condition_invalid({ field: labels[field] }, options);
}

function ReleaseSearchSubjectPicker({
  name,
  label,
  locale,
  invalid,
  errorId,
  selection,
  onSelection,
  onPendingChange,
  composing,
  composition,
}: {
  name: SubjectField;
  label: string;
  locale: string;
  invalid: boolean;
  errorId?: string;
  selection?: ReleaseSearchSubjectSelection | undefined;
  onSelection(value?: ReleaseSearchSubjectSelection): void;
  onPendingChange(pending: boolean): void;
  composing: boolean;
  composition: ConditionComposition;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const inputId = `release-search-${name}`;
  const listId = `${inputId}-suggestions`;

  const inputRef = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | undefined>(undefined);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<ReleaseChoices>();
  const [suggestionQuery, setSuggestionQuery] = useState<string>();
  const [position, setPosition] = useState<PickerPosition>();
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'empty' | 'unavailable'>('idle');
  const [activeIndex, setActiveIndex] = useState(-1);
  const currentSuggestions = suggestionQuery === query.trim() ? suggestions : undefined;
  const active = currentSuggestions?.subjects[activeIndex];
  const cancel = () => {
    setPosition(undefined);
    request.current?.abort();
    request.current = undefined;
    setSuggestions(undefined);
    setSuggestionQuery(undefined);
    setStatus('idle');
    setActiveIndex(-1);
  };

  const move = (page?: PickerPosition) => {
    cancel();
    setPosition(page);
    inputRef.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    const text = query.trim();
    if (composing) {
      setStatus((currentStatus) => (currentStatus === 'loading' ? 'idle' : currentStatus));
      return;
    }
    if (!text) {
      setSuggestions(undefined);
      setSuggestionQuery(undefined);
      setStatus('idle');
      return;
    }
    if (suggestionQuery === text) return;
    const controller = new AbortController();
    request.current = controller;
    setStatus('loading');
    void readReleaseChoices(text, locale, controller.signal, position)
      .then((page) => {
        if (controller.signal.aborted) return;
        setSuggestions(page);
        setSuggestionQuery(text);
        setStatus(page.subjects.length ? 'ready' : 'empty');
        setActiveIndex(-1);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) return;
        setSuggestions(undefined);
        setSuggestionQuery(text);
        setStatus('unavailable');
      });
    return () => {
      controller.abort();
      if (request.current === controller) request.current = undefined;
    };
  }, [query, locale, composing, suggestionQuery, position]);

  const choose = (subject: SuggestionResult['subjects'][number]) => {
    if (composition.isComposing() || suggestionQuery !== query.trim()) return;
    cancel();
    const text = localizedLabel(subject.labels, locale).text;
    onSelection({ id: subject.id, label: text, type: subject.type });
    onPendingChange(false);
    setQuery('');
    inputRef.current?.setCustomValidity('');
  };
  const statusText =
    status === 'loading'
      ? m.header_search_loading({}, options)
      : status === 'empty'
        ? currentSuggestions?.next
          ? m.search_recovery_sparse({}, options)
          : position
            ? m.search_no_results({}, options)
            : m.search_no_suggestions({}, options)
        : status === 'unavailable'
          ? m.search_suggestions_unavailable({}, options)
          : undefined;
  const searchHelp = Boolean(query.trim() && !selection);
  const describedBy = [searchHelp && `${inputId}-help`, `${inputId}-status`, errorId].filter(Boolean).join(' ');

  return (
    <Field className="min-w-0 gap-2 text-sm" data-invalid={invalid || undefined}>
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      <div className="flex min-w-0 items-center gap-2">
        <Input
          ref={inputRef}
          id={inputId}
          type="search"
          autoComplete="off"
          placeholder={m.search_placeholder({}, options)}
          value={selection ? selection.label || shortenIdentifier(selection.id) : query}
          onFocus={(event) => {
            if (selection) event.currentTarget.select();
          }}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={status === 'ready'}
          aria-controls={listId}
          aria-activedescendant={active ? `${listId}-${activeIndex}` : undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(event) => {
            cancel();
            const text = event.currentTarget.value;
            setQuery(text);
            onSelection(undefined);
            onPendingChange(Boolean(text.trim()));
          }}
          onCompositionEnd={(event) => {
            const text = event.currentTarget.value;
            if (text === query) return;
            cancel();
            setQuery(text);
            onSelection(undefined);
            onPendingChange(Boolean(text.trim()));
          }}
          onKeyDown={(event) => {
            if (composition.isComposing(event)) return;
            const count = currentSuggestions?.subjects.length ?? 0;
            if (event.key === 'ArrowDown' && count) {
              event.preventDefault();
              setActiveIndex((index) => Math.min(index + 1, count - 1));
            } else if (event.key === 'ArrowUp' && count) {
              event.preventDefault();
              setActiveIndex((index) => Math.max(index - 1, 0));
            } else if (event.key === 'Enter' && active) {
              event.preventDefault();
              choose(active);
            } else if (event.key === 'Escape') {
              cancel();
              setQuery('');
              onPendingChange(false);
              inputRef.current?.setCustomValidity('');
            }
          }}
        />
        {(selection || query) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ui-touch-target"
            aria-label={m.refinement_remove({ value: selection?.label || label }, options)}
            onClick={() => {
              cancel();
              setQuery('');
              onSelection(undefined);
              onPendingChange(false);
              inputRef.current?.focus();
            }}
          >
            {m.library_subject_clear({}, options)}
          </Button>
        )}
      </div>
      <input type="hidden" name={name} value={selection?.id ?? ''} />
      {searchHelp && (
        <FieldDescription id={`${inputId}-help`}>{m.release_search_subject_help({}, options)}</FieldDescription>
      )}
      <p id={`${inputId}-status`} role="status" aria-live="polite" className="text-muted-foreground empty:hidden">
        {statusText}
      </p>
      {status === 'unavailable' && (
        <Button type="button" size="sm" variant="outline" onClick={() => move(position)}>
          {m.subject_view_retry({}, options)}
        </Button>
      )}
      {!composing && canSearchAll(query) && (currentSuggestions || position) && (
        <PickerNavigation
          position={position}
          next={currentSuggestions?.next}
          locale={locale}
          section={label}
          busy={status === 'loading'}
          onChange={move}
        />
      )}
      {status === 'ready' && currentSuggestions && (
        <ul
          id={listId}
          role="listbox"
          aria-label={m.header_search_suggestions({}, options)}
          className="rounded-md border"
        >
          {currentSuggestions.subjects.slice(0, HEADER_SUGGESTION_LIMIT).map((subject, index) => {
            const subjectLabel = localizedLabel(subject.labels, locale);
            const typeLabel = localizedLabel(currentSuggestions.types[subject.type] ?? {}, locale);
            const peers = currentSuggestions.subjects.filter(
              (candidate) => localizedLabel(candidate.labels, locale).text === subjectLabel.text,
            );
            return (
              <li
                key={subject.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={activeIndex === index}
                className="cursor-pointer px-2.5 py-2.5 text-sm wrap-anywhere hover:bg-muted aria-selected:bg-muted"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(subject)}
              >
                <span lang={subjectLabel.lang}>{subjectLabel.text}</span>
                {typeLabel.text && typeLabel.text !== subject.type && (
                  <span lang={typeLabel.lang} className="text-muted-foreground">
                    {' '}
                    · {typeLabel.text}
                  </span>
                )}
                {(position || !subjectLabel.text || peers.length > 1) && (
                  <code className="mx-1 text-xs text-muted-foreground">
                    {shortenIdentifier(
                      subject.id,
                      peers.map((peer) => peer.id),
                    )}
                  </code>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Field>
  );
}

export function ReleaseSearchFormView({
  parsed,
  types,
  locale,
  selections,
}: {
  parsed: ParsedReleaseSearch;
  types: ReleaseSearchType[];
  locale: string;
  selections?: ReleaseSearchSelections;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const [draft, setDraft] = useState(() => draftFor(parsed));
  const [serverErrors, setServerErrors] = useState<Set<keyof ReleaseSearchForm>>(
    () => new Set(parsed.invalid.filter((field): field is keyof ReleaseSearchForm => field !== 'cursor')),
  );
  const { form, headerInput, inHeader } = useCriteriaQuery({
    label: m.release_search_text({}, options),
    scopeLabel: m.subject_releases({}, options),
    query: parsed.form.q,
    onChange(q) {
      if (draft.form.q !== q) setField('q', q);
    },
  });
  const [subjectSelections, setSubjectSelections] = useState<ReleaseSearchSelections>(() => ({
    ...(selections?.platform
      ? { platform: selections.platform }
      : parsed.form.platform
        ? { platform: { id: parsed.form.platform } }
        : {}),
    ...(selections?.developer
      ? { developer: selections.developer }
      : parsed.form.developer
        ? { developer: { id: parsed.form.developer } }
        : {}),
    ...(selections?.publisher
      ? { publisher: selections.publisher }
      : parsed.form.publisher
        ? { publisher: { id: parsed.form.publisher } }
        : {}),
  }));
  const [attempted, setAttempted] = useState(false);
  const [pendingSubjects, setPendingSubjects] = useState<Set<SubjectField>>(() => new Set());
  const [composing, setComposing] = useState(false);
  const composition = useConditionComposition('release-search');
  const [corrections, setCorrections] = useState<Set<SemanticField>>(() => new Set());
  const [meaningBaseline, setMeaningBaseline] = useState<Record<SemanticField, string>>(
    () =>
      Object.fromEntries(
        semanticFields.map((field) => [
          field,
          criteriaMeaning(field, parsed.form.subtype, parsed.form.platform, types),
        ]),
      ) as Record<SemanticField, string>,
  );
  const summary = useRef<HTMLDivElement>(null);
  const current = parseReleaseSearchDraft(draftInput(draft), types, locale);
  const controls = current.controls;
  const orders = [
    { value: 'name', label: m.release_search_sort_name({}, options) },
    { value: 'relevance', label: m.release_search_sort_relevance({}, options) },
  ];
  const thresholds = [
    { value: '0', label: m.release_search_spoilers_0({}, options) },
    { value: '1', label: m.release_search_spoilers_1({}, options) },
    { value: '2', label: m.release_search_spoilers_2({}, options) },
  ];
  const blocked: (keyof ReleaseSearchForm)[] = [];
  if (draft.form.platform && !controls?.platform) blocked.push('platform');
  if (
    draft.form.releaseLanguage &&
    (draft.form.platform ? !controls?.platform?.languageQualifier : !controls?.language)
  )
    blocked.push('releaseLanguage');
  if (draft.form.gte && !controls?.date) blocked.push('gte');
  if (draft.form.lte && !controls?.date) blocked.push('lte');
  if (draft.form.ageGte && !controls?.ageRating) blocked.push('ageGte');
  if (draft.form.ageLte && !controls?.ageRating) blocked.push('ageLte');
  if (draft.form.ageUnit && (!controls?.ageRating || !controls.ageRating.units.includes(draft.form.ageUnit)))
    blocked.push('ageUnit');
  for (const role of ['developer', 'publisher'] as const)
    if (draft.form[role] && !controls?.producers.some((producer) => producer.role === role)) blocked.push(role);
  const errors = [
    ...new Set<keyof ReleaseSearchForm>([
      ...current.invalid.filter((field): field is keyof ReleaseSearchForm => field !== 'cursor'),
      ...serverErrors,
      ...blocked,
      ...corrections,
      ...(attempted ? pendingSubjects : []),
    ]),
  ];
  const issueId = (field: keyof ReleaseSearchForm) => `release-search-${field}-error`;
  const fieldLabel = (field: keyof ReleaseSearchForm) => {
    const labels: Record<keyof ReleaseSearchForm, string> = {
      subtype: m.release_search_subtype({}, options),
      q: m.release_search_text({}, options),
      platform: m.release_search_platform({}, options),
      releaseLanguage: m.release_search_languages({}, options),
      gte: m.release_search_date_lower({}, options),
      lte: m.release_search_date_upper({}, options),
      ageGte: m.release_search_age_lower({}, options),
      ageLte: m.release_search_age_upper({}, options),
      ageUnit: m.release_search_age_unit({}, options),
      developer: m.release_search_developer({}, options),
      publisher: m.release_search_publisher({}, options),
      language: m.condition_languages_label({}, options),
      sort: m.release_search_sort({}, options),
      threshold: m.release_search_spoilers({}, options),
      condition: m.release_search_condition({}, options),
    };
    return labels[field];
  };
  const issue = (field: keyof ReleaseSearchForm) => {
    if (field === 'sort' && draft.form.sort === 'relevance' && !draft.form.q.trim())
      return m.release_search_relevance_text({}, options);
    if ((field === 'gte' || field === 'lte') && controls?.date && !corrections.has(field)) {
      if (draft.form[field] && !readCalendarDate(draft.form[field])) return m.condition_calendar_invalid({}, options);
      if (readCalendarDate(draft.form.gte) && readCalendarDate(draft.form.lte) && current.invalid.includes('gte'))
        return m.condition_calendar_reversed({}, options);
    }
    return corrections.has(field as SemanticField)
      ? m.release_search_correction_required({ field: fieldLabel(field) }, options)
      : issueText(field, draft, controls, locale);
  };
  const clearServerError = (field: keyof ReleaseSearchForm) =>
    setServerErrors((currentErrors) => {
      if (!currentErrors.has(field)) return currentErrors;
      const next = new Set(currentErrors);
      next.delete(field);
      return next;
    });
  const setLanguageTags = (languageTags: string[]) => {
    setDraft((currentDraft) => ({ ...currentDraft, languageTags }));
    clearServerError('language');
  };
  const setField = <K extends keyof ReleaseSearchForm>(field: K, value: ReleaseSearchForm[K]) => {
    setDraft((currentDraft) => ({ ...currentDraft, form: { ...currentDraft.form, [field]: value } }));
    clearServerError(field);
    if ((semanticFields as readonly string[]).includes(field)) {
      const semanticField = field as SemanticField;
      setMeaningBaseline((currentBaseline) => ({
        ...currentBaseline,
        [semanticField]: criteriaMeaning(semanticField, draft.form.subtype, draft.form.platform, types),
      }));
      setCorrections((currentCorrections) => {
        const next = new Set(currentCorrections);
        next.delete(semanticField);
        return next;
      });
    }
  };
  const setSubject = (field: SubjectField, value?: ReleaseSearchSubjectSelection) => {
    if (field === 'platform' && draft.form.releaseLanguage) {
      const meaning = criteriaMeaning('releaseLanguage', draft.form.subtype, value?.id ?? '', types);
      setCorrections((currentCorrections) => {
        const next = new Set(currentCorrections);
        if (meaningBaseline.releaseLanguage !== meaning) next.add('releaseLanguage');
        else next.delete('releaseLanguage');
        return next;
      });
    }
    setSubjectSelections((currentSelections) => {
      const next = { ...currentSelections };
      if (value) next[field] = value;
      else delete next[field];
      return next;
    });
    setField(field, value?.id ?? '');
  };
  const setSubjectPending = (field: SubjectField, pending: boolean) => {
    setPendingSubjects((currentPending) => {
      const next = new Set(currentPending);
      if (pending) next.add(field);
      else next.delete(field);
      return next;
    });
  };
  const changeSubtype = (subtype: string) => {
    setCorrections((currentCorrections) => {
      const next = new Set(currentCorrections);
      for (const field of semanticFields) {
        if (draft.form[field] && meaningBaseline[field] !== criteriaMeaning(field, subtype, draft.form.platform, types))
          next.add(field);
        else next.delete(field);
      }
      return next;
    });
    setField('subtype', subtype);
  };
  const clear = (field: keyof ReleaseSearchForm) => {
    if (field === 'platform' || field === 'developer' || field === 'publisher') {
      setSubject(field, undefined);
      setSubjectPending(field, false);
    } else if (field === 'language') setLanguageTags([]);
    else if (field !== 'subtype') setField(field, '');
  };
  const fieldInput = (
    name: Exclude<keyof ReleaseSearchForm, 'subtype' | 'language' | 'platform' | 'developer' | 'publisher'>,
    label: string,
    inputMode?: 'decimal',
  ) => {
    const id = `release-search-${name}`;
    const invalid = errors.includes(name);
    const dateText = name === 'gte' || name === 'lte';
    const describedBy = [
      inputMode === 'decimal' ? 'release-search-age-help' : undefined,
      dateText ? 'release-search-date-help' : undefined,
      dateText ? `${id}-precision` : undefined,
      invalid ? issueId(name) : undefined,
    ]
      .filter(Boolean)
      .join(' ');
    const precisionText = dateText ? calendarPrecision(draft.form[name], locale) : undefined;
    return (
      <Field className="min-w-0 gap-2 text-sm" data-invalid={invalid || undefined}>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <Input
          id={id}
          name={name}
          type="text"
          placeholder={dateText ? '2024-02' : undefined}
          inputMode={inputMode}
          value={draft.form[name]}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy || undefined}
          onChange={(event) => setField(name, event.currentTarget.value)}
        />
        {dateText && <FieldDescription id={`${id}-precision`}>{precisionText}</FieldDescription>}
        {invalid && (
          <p id={issueId(name)} className="text-destructive">
            {issue(name)}
          </p>
        )}
        {invalid && draft.form[name] !== '' && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="ui-touch-target h-auto min-h-8 w-fit! self-start whitespace-normal"
            onClick={() => clear(name)}
          >
            {m.library_subject_clear({}, options)}
          </Button>
        )}
      </Field>
    );
  };
  const subjectPicker = (name: SubjectField, label: string) => (
    <>
      <ReleaseSearchSubjectPicker
        name={name}
        label={label}
        locale={locale}
        invalid={errors.includes(name)}
        {...(errors.includes(name) ? { errorId: issueId(name) } : {})}
        selection={subjectSelections[name]}
        composing={composing}
        composition={composition}
        onSelection={(selection) => setSubject(name, selection)}
        onPendingChange={(pending) => setSubjectPending(name, pending)}
      />
      {errors.includes(name) && (
        <p id={issueId(name)} className="text-sm text-destructive">
          {issue(name)}
        </p>
      )}
    </>
  );
  const edited =
    Object.keys(parsed.form).some((key) => {
      if (key === 'language') return false;
      const field = key as keyof ReleaseSearchForm;
      return draft.form[field] !== parsed.form[field];
    }) ||
    JSON.stringify(draft.languageTags.length ? draft.languageTags : parsed.search.languages) !==
      JSON.stringify(parsed.search.languages) ||
    corrections.size > 0 ||
    pendingSubjects.size > 0;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    if (composition.isComposing()) {
      event.preventDefault();
      return;
    }
    if (!errors.length && !pendingSubjects.size) return;
    const disclosure = form.current?.closest('details');
    if (disclosure) disclosure.open = true;
    for (const field of errors) {
      const section = document.getElementById(`release-search-${field}`)?.closest('details');
      if (section) section.open = true;
    }
    setAttempted(true);
    event.preventDefault();
    if (summary.current) summary.current.focus();
    else requestAnimationFrame(() => summary.current?.focus());
  };

  return (
    <form
      ref={form}
      method="get"
      action={`/${encodeURIComponent(locale)}/search/releases`}
      onCompositionStartCapture={(event) => {
        composition.handlers.onCompositionStartCapture(event);
        setComposing(true);
      }}
      onCompositionEndCapture={() => {
        composition.handlers.onCompositionEndCapture();
        setComposing(false);
      }}
      onKeyDownCapture={(event) => {
        composition.handlers.onKeyDownCapture(event);
        if (event.key !== 'Enter') return;
        const tagName = (event.target as HTMLElement | null)?.tagName;
        if (tagName === 'TEXTAREA') {
          if (composition.isComposing(event)) event.stopPropagation();
          return;
        }
        if (tagName === 'INPUT') composition.preventImplicitSubmit(event);
        else if (composition.isComposing(event)) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onKeyUpCapture={composition.handlers.onKeyUpCapture}
      onPointerDownCapture={composition.handlers.onPointerDownCapture}
      onBlurCapture={() => {
        composition.handlers.onBlurCapture();
        setComposing(false);
      }}
      onSubmit={submit}
      className="grid min-w-0 gap-4"
    >
      <FormSection>
        {edited && (
          <p
            role="status"
            aria-live="polite"
            className="rounded-md bg-muted/50 px-3 py-2 text-sm text-muted-foreground"
          >
            {m.release_search_draft_notice({}, options)}
          </p>
        )}
        <FormFields>
          <Field className="min-w-0 gap-2 text-sm" data-invalid={errors.includes('subtype') || undefined}>
            <FieldLabel htmlFor="release-search-subtype">{m.release_search_subtype({}, options)}</FieldLabel>
            <Select
              name="subtype"
              items={types.map(({ id, label }) => ({ value: id, label }))}
              value={draft.form.subtype === '' ? null : draft.form.subtype}
              onValueChange={(nextSelectValue) => changeSubtype(nextSelectValue ?? '')}
            >
              <SelectTrigger
                id="release-search-subtype"
                className="w-full"
                aria-invalid={errors.includes('subtype') || undefined}
                aria-describedby={errors.includes('subtype') ? issueId('subtype') : undefined}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {!types.some((type) => type.id === draft.form.subtype) && (
                    <SelectItem value={draft.form.subtype}>{draft.form.subtype}</SelectItem>
                  )}
                  {types.map((type) => (
                    <SelectItem key={type.id} value={type.id}>
                      {type.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {errors.includes('subtype') && <span id={issueId('subtype')}>{issue('subtype')}</span>}
          </Field>
          {inHeader ? (
            <input type="hidden" name="q" value={draft.form.q} />
          ) : (
            fieldInput('q', m.release_search_text({}, options))
          )}
          {(controls?.platform || draft.form.platform) && (
            <div className="grid min-w-0 gap-2" data-criteria-field="platform">
              {subjectPicker('platform', m.release_search_platform({}, options))}
            </div>
          )}
          {(controls?.date || draft.form.gte || draft.form.lte) && (
            <FormFields className="sm:col-span-2 grid-cols-2">
              {fieldInput('gte', m.release_search_date_lower({}, options))}
              {fieldInput('lte', m.release_search_date_upper({}, options))}
              <NativeDisclosure
                className="col-span-full text-muted-foreground"
                label={m.search_quantity_range_help({}, options)}
              >
                <p id="release-search-date-help">{m.condition_calendar_help({}, options)}</p>
              </NativeDisclosure>
            </FormFields>
          )}
        </FormFields>
        {(controls?.language ||
          controls?.platform?.languageQualifier ||
          draft.form.releaseLanguage ||
          controls?.ageRating ||
          Boolean(controls?.producers.length) ||
          draft.form.condition ||
          draft.form.ageGte ||
          draft.form.ageLte ||
          draft.form.ageUnit ||
          draft.form.developer ||
          draft.form.publisher) && (
          <NativeDisclosure
            label={m.search_existing_filter({}, options)}
            open={(
              ['releaseLanguage', 'ageGte', 'ageLte', 'ageUnit', 'developer', 'publisher', 'condition'] as const
            ).some((key) => parsed.form[key] || parsed.invalid.includes(key))}
          >
            <FormFields>
              {(controls?.language || controls?.platform?.languageQualifier || draft.form.releaseLanguage) &&
                fieldInput('releaseLanguage', m.release_search_languages({}, options))}
              {(controls?.ageRating || draft.form.ageGte || draft.form.ageLte || draft.form.ageUnit) && (
                <FormFields className="sm:col-span-2 lg:grid-cols-3">
                  {fieldInput('ageGte', m.release_search_age_lower({}, options), 'decimal')}
                  {fieldInput('ageLte', m.release_search_age_upper({}, options), 'decimal')}
                  <Field className="min-w-0 gap-2 text-sm" data-invalid={errors.includes('ageUnit') || undefined}>
                    <FieldLabel htmlFor="release-search-ageUnit">{m.release_search_age_unit({}, options)}</FieldLabel>
                    <Select
                      name="ageUnit"
                      value={draft.form.ageUnit === '' ? null : draft.form.ageUnit}
                      onValueChange={(nextSelectValue) => setField('ageUnit', nextSelectValue ?? '')}
                    >
                      <SelectTrigger
                        id="release-search-ageUnit"
                        className="w-full"
                        aria-invalid={errors.includes('ageUnit') || undefined}
                        aria-describedby={errors.includes('ageUnit') ? issueId('ageUnit') : undefined}
                      >
                        <SelectValue>{draft.form.ageUnit ? unitLabel(draft.form.ageUnit, locale) : '—'}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value={null}>—</SelectItem>
                          {draft.form.ageUnit && !controls?.ageRating?.units.includes(draft.form.ageUnit) && (
                            <SelectItem value={draft.form.ageUnit}>{unitLabel(draft.form.ageUnit, locale)}</SelectItem>
                          )}
                          {controls?.ageRating?.units.map((unit) => (
                            <SelectItem key={unit} value={unit}>
                              {unitLabel(unit, locale)}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    {errors.includes('ageUnit') && (
                      <p id={issueId('ageUnit')} className="text-destructive">
                        {issue('ageUnit')}
                      </p>
                    )}
                  </Field>
                  <p id="release-search-age-help" className="col-span-full text-sm text-muted-foreground">
                    {m.release_search_age_help({}, options)}
                  </p>
                </FormFields>
              )}
              {(['developer', 'publisher'] as const).map(
                (role) =>
                  (controls?.producers.some((producer) => producer.role === role) || draft.form[role]) && (
                    <div key={role} className="grid min-w-0 gap-2" data-criteria-field={role}>
                      {subjectPicker(
                        role,
                        role === 'developer'
                          ? m.release_search_developer({}, options)
                          : m.release_search_publisher({}, options),
                      )}
                    </div>
                  ),
              )}
              {draft.form.condition && (
                <Field
                  className="min-w-0 gap-2 text-sm sm:col-span-2"
                  data-invalid={errors.includes('condition') || undefined}
                >
                  <FieldLabel htmlFor="release-search-condition">{m.release_search_condition({}, options)}</FieldLabel>
                  <Textarea
                    id="release-search-condition"
                    className="min-h-20"
                    name="condition"
                    value={draft.form.condition}
                    aria-invalid={errors.includes('condition') || undefined}
                    aria-describedby={errors.includes('condition') ? issueId('condition') : undefined}
                    onChange={(event) => setField('condition', event.currentTarget.value)}
                  />
                  {errors.includes('condition') && (
                    <p id={issueId('condition')} className="text-destructive">
                      {issue('condition')}
                    </p>
                  )}
                  {errors.includes('condition') && (
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="ui-touch-target h-auto min-h-8 w-fit! self-start whitespace-normal"
                      onClick={() => clear('condition')}
                    >
                      {m.library_subject_clear({}, options)}
                    </Button>
                  )}
                </Field>
              )}
            </FormFields>
          </NativeDisclosure>
        )}
      </FormSection>
      <NativeDisclosure
        label={m.search_context_about({}, options)}
        open={parsed.invalid.some((key) => ['language', 'sort', 'threshold'].includes(key))}
      >
        <FormFields>
          <div
            id="release-search-language"
            className="min-w-0 sm:col-span-2"
            tabIndex={-1}
            aria-invalid={errors.includes('language') || undefined}
            aria-describedby={errors.includes('language') ? issueId('language') : undefined}
          >
            <ConditionLanguages
              languages={draft.languageTags}
              locale={locale}
              invalid={errors.includes('language')}
              {...(errors.includes('language') ? { errorId: issueId('language') } : {})}
              onChange={setLanguageTags}
            />
            {draft.languageTags.map((tag, index) => (
              <input key={`${index}:${tag}`} type="hidden" name="language" value={tag} />
            ))}
            {errors.includes('language') && (
              <p id={issueId('language')} className="text-sm text-destructive">
                {issue('language')}
              </p>
            )}
          </div>
          <Field className="min-w-0 gap-2 text-sm" data-invalid={errors.includes('sort') || undefined}>
            <FieldLabel htmlFor="release-search-sort">{m.release_search_sort({}, options)}</FieldLabel>
            <Select
              name="sort"
              items={orders}
              value={draft.form.sort === '' ? null : draft.form.sort}
              onValueChange={(nextSelectValue) => setField('sort', nextSelectValue ?? '')}
            >
              <SelectTrigger
                id="release-search-sort"
                className="w-full"
                aria-invalid={errors.includes('sort') || undefined}
                aria-describedby={errors.includes('sort') ? issueId('sort') : undefined}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {!['name', 'relevance'].includes(draft.form.sort) && (
                    <SelectItem value={draft.form.sort}>{draft.form.sort}</SelectItem>
                  )}
                  {orders.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {errors.includes('sort') && (
              <span className="text-destructive" id={issueId('sort')}>
                {issue('sort')}
              </span>
            )}
          </Field>
          <Field className="min-w-0 gap-2 text-sm" data-invalid={errors.includes('threshold') || undefined}>
            <FieldLabel htmlFor="release-search-threshold">{m.release_search_spoilers({}, options)}</FieldLabel>
            <Select
              name="threshold"
              items={thresholds}
              value={draft.form.threshold === '' ? null : draft.form.threshold}
              onValueChange={(nextSelectValue) => setField('threshold', nextSelectValue ?? '')}
            >
              <SelectTrigger
                id="release-search-threshold"
                className="w-full"
                aria-invalid={errors.includes('threshold') || undefined}
                aria-describedby={errors.includes('threshold') ? issueId('threshold') : undefined}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {!['0', '1', '2'].includes(draft.form.threshold) && (
                    <SelectItem value={draft.form.threshold}>{draft.form.threshold}</SelectItem>
                  )}
                  {thresholds.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {errors.includes('threshold') && <span id={issueId('threshold')}>{issue('threshold')}</span>}
          </Field>
        </FormFields>
      </NativeDisclosure>
      {errors.length > 0 && (
        <div
          ref={summary}
          id="release-search-errors"
          role="alert"
          tabIndex={-1}
          className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
        >
          <p>{m.release_search_invalid({}, options)}</p>
          <ul className="list-disc space-y-1 ps-5">
            {errors.map((field) => (
              <li key={field}>
                <a
                  href={`#release-search-${field}`}
                  className="underline"
                  onClick={(event) => {
                    event.preventDefault();
                    if (field === 'q' && inHeader) {
                      headerInput.current?.focus();
                      return;
                    }
                    const target = document.getElementById(`release-search-${field}`);
                    const section = target?.closest('details');
                    if (section) section.open = true;
                    target?.focus();
                  }}
                >
                  {fieldLabel(field)}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <FormActions className="justify-end">
        <Button type="submit" className="ui-touch-target w-full sm:w-auto">
          {m.release_search_apply({}, options)}
        </Button>
      </FormActions>
    </form>
  );
}
