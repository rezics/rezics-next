import {
  admittedPublicationCommand,
  matchesPublicationSelection,
  unavailablePublicationPreparation,
  type PublicationPrepare,
  type PublicationPreparationResult,
  type RealmPublicationPreparation,
} from './realm-publication-preparation';
import { pickText } from '@rezics/composition';
import type { EntityPickerSearch } from '@rezics/ui/entity-picker';
import { pickerInput, pickerSearch, readPickerResults } from '../search/picker-suggestions';
import { hitCalendarDate } from '../search/release-search-date';
import { coverOf, coverSubject } from '../media/summary';
import {
  loadGlobalHeaderSuggestions,
  readHeaderSuggestions,
  type HeaderSuggestionLoader,
} from '../search/header-search/suggestions';
import type { PublicationChange, PublicationOutcome } from './publication-controls';
import type { PublishedSubject } from './realm-page-model';

/** Presentation of Search's disclosed response; Search remains the only suggestions producer. */
export function publicationSubjectSearch(
  locale: string,
  load: HeaderSuggestionLoader = loadGlobalHeaderSuggestions,
): EntityPickerSearch {
  return pickerSearch(async (query, signal, page) => {
    const input = pickerInput(query);
    if (input.kind === 'invalid') return { items: [], next: null };
    const result =
      !page && input.kind === 'name'
        ? { ...(await readHeaderSuggestions(load, query, locale, signal)), next: null }
        : await readPickerResults(query, signal, locale, 'global', page);
    const items = result.subjects.map((subject) => {
      const title = pickText(subject.labels, locale).text;
      return {
        id: subject.id,
        title,
        types: coverSubject(subject.id, title, subject.summary, subject.type).types,
        typeLabel: pickText(result.types[subject.type] ?? {}, locale).text,
        cover: coverOf(subject.summary),
        year: hitCalendarDate(subject.facts)?.year ?? null,
      };
    });
    return { items, next: result.next };
  });
}

export type PublicationTarget = PublishedSubject & { title: string };
export type PublicationSend = (input: PublicationChange) => Promise<PublicationOutcome>;
type Saved = (input: PublicationChange, target: PublicationTarget, head: string) => void;
type Draft = {
  target: PublicationTarget | null;
  outcome: PublicationOutcome | null;
  busy: boolean;
  receiptRealm?: string;
  action?: PublicationChange['action'];
  preparation?: RealmPublicationPreparation | null;
  preparationState?: 'loading' | 'ready' | 'denied' | 'unavailable' | undefined;
};
type DraftBinding = {
  current: () => boolean;
  watch?: (listener: () => void) => () => void;
  startDisconnected?: boolean;
};
let nextDraftId = 0;

/** One explicit selection, one replacing preparation and one sealed original command. */
export function createPublicationDraft(
  realmId: string,
  send: PublicationSend,
  saved: Saved,
  _currentSubjects: () => readonly PublishedSubject[],
  enabled = true,
  binding?: DraftBinding,
  prepare: PublicationPrepare = unavailablePublicationPreparation,
) {
  const id = ++nextDraftId;
  let state: Draft = { target: null, outcome: null, busy: false };
  let request: { input: PublicationChange; target: PublicationTarget } | null = null;
  let selected: PublicationTarget | null = null;
  // Picker disclosure is only a selection hint; native review owns its own presentation.
  const identity = (target: Pick<PublicationTarget, 'id'>): PublicationTarget => ({
    id: target.id,
    title: '',
    label: '',
    labels: {},
    types: [],
    cover: null,
  });
  let active = enabled;
  let retired = false;
  let connected = !binding?.startDisconnected;
  let serial = 0;
  let reading = 0;
  let stopWatching: (() => void) | undefined;
  const listeners = new Set<() => void>();
  function update(next: Draft) {
    state = next;
    for (const listener of listeners) listener();
  }
  function retire() {
    if (retired) return;
    retired = true;
    active = false;
    connected = false;
    serial++;
    reading++;
    stopWatching?.();
    stopWatching = undefined;
    request = null;
    selected = null;
    update({ target: null, outcome: null, busy: false });
  }
  function current(ticket = serial) {
    if (retired || !active || !connected || ticket !== serial) return false;
    if (binding && !binding.current()) {
      retire();
      return false;
    }
    return true;
  }
  function locked(ticket = serial) {
    return !current(ticket) || state.busy || state.outcome?.kind === 'unavailable';
  }
  async function inspect(ticket = serial) {
    // Reads can explain an unknown write, but never recover or replace its identity.
    if (!current(ticket) || state.busy || state.preparationState === 'loading') return;
    const target = selected ?? request?.target;
    if (!target) return;
    const read = ++reading;
    // Display metadata is replaceable; the original command input remains sealed.
    if (request) request.target = identity(request.target);
    // A fresh decision explains a change. Only the original command can resolve a lost receipt.
    const explaining = !!request || state.outcome?.kind === 'conflict';
    update({
      target: identity(target),
      outcome: explaining ? state.outcome : null,
      busy: false,
      ...(explaining && state.action ? { action: state.action } : {}),
      preparation: null,
      preparationState: 'loading',
    });
    if (!current(ticket)) return;
    let result: PublicationPreparationResult;
    try {
      result = await prepare({ realmId, subjectId: target.id });
    } catch {
      result = { kind: 'unavailable' };
    }
    if (!current(ticket) || read !== reading) return;
    if (result.kind === 'ready' && !matchesPublicationSelection(result.preparation, realmId, target.id)) {
      result = { kind: 'denied' };
    }
    if (result.kind !== 'ready') {
      update({ ...state, target: null, preparation: null, preparationState: result.kind });
      return;
    }
    const original = result.preparation.subject.presentation.original;
    const display: PublicationTarget = {
      ...identity(target),
      ...(original.label.state === 'available'
        ? {
            title: original.label.value,
            label: original.label.value,
            labels: {
              [original.label.language]: original.label.value,
            },
          }
        : {}),
      cover: original.cover.state === 'available' ? structuredClone(original.cover.value) : null,
    };
    if (request) request.target = display;
    update({
      ...state,
      target: display,
      preparation: structuredClone(result.preparation),
      preparationState: 'ready',
    });
  }
  function choose(next: Pick<PublicationTarget, 'id'> | PublicationTarget | null, ticket = serial) {
    if (locked(ticket)) return;
    request = null;
    selected = next ? identity(next) : null;
    reading++;
    update({
      target: next ? identity(next) : null,
      outcome: null,
      busy: false,
    });
    if (next) return inspect(ticket);
  }
  async function performIntent(intent: { input: PublicationChange; target: PublicationTarget }, ticket: number) {
    if (!current(ticket) || state.busy) return;
    const destination = state.preparation?.realm.title;
    request = intent;
    reading++;
    update({
      ...state,
      target: identity(intent.target),
      preparation: null,
      preparationState: undefined,
      outcome: null,
      busy: true,
      action: intent.input.action,
    });
    if (!current(ticket)) return;
    let result: PublicationOutcome;
    try {
      if (!current(ticket)) return;
      result = await send(intent.input);
    } catch {
      result = { kind: 'unavailable' };
    }
    if (!current(ticket)) return;
    if (result.kind === 'saved') {
      saved(intent.input, structuredClone(intent.target), result.head);
      if (!current(ticket)) return;
    }
    const unknown = result.kind === 'unavailable';
    // Any definitive outcome consumes the preparation and the old command.
    if (!unknown) request = null;
    update({
      target:
        result.kind === 'denied'
          ? null
          : result.kind === 'saved'
            ? // Only the latest admitted label identifies this receipt. A reread already replaced
              // any concealed or unavailable presentation on the sealed request.
              {
                ...identity(intent.target),
                title: intent.target.title,
                labels: intent.target.labels,
                publicationId: result.head,
              }
            : identity(intent.target),
      ...(result.kind === 'saved' && destination?.state === 'available' ? { receiptRealm: destination.value } : {}),
      outcome: Object.freeze({ ...result }),
      busy: false,
      action: intent.input.action,
      preparation: null,
    });
  }
  function change(action: PublicationChange['action'], subject = state.target, ticket = serial) {
    if (!subject || locked(ticket)) return;
    if (subject.id !== state.target?.id) return choose(subject, ticket);
    const preparation = state.preparation;
    if (!preparation || state.preparationState !== 'ready') return;
    const command = admittedPublicationCommand(preparation, action);
    if (!command) return;
    const input: PublicationChange = Object.freeze({
      realmId,
      subjectId: preparation.subject.originalId,
      action,
      idempotencyKey: crypto.randomUUID(),
      ...(command.expectedHead === null ? {} : { expectedHead: command.expectedHead }),
      href: command.href,
      ifMatch: command.ifMatch,
    });
    return performIntent({ input, target: structuredClone(subject) }, ticket);
  }
  function retry(ticket = serial) {
    if (!current(ticket) || state.outcome?.kind !== 'unavailable' || !request) return;
    return performIntent(request, ticket);
  }
  function review(ticket = serial) {
    if (!current(ticket) || state.outcome?.kind !== 'conflict') return;
    return inspect(ticket);
  }
  function connect() {
    if (retired) return () => {};
    connected = true;
    serial++;
    stopWatching = binding?.watch?.(() => {
      if (!binding.current()) retire();
    });
    if (binding && !binding.current()) retire();
    else update({ ...state });
    let disconnected = false;
    return () => {
      if (disconnected) return;
      disconnected = true;
      connected = false;
      serial++;
      reading++;
      stopWatching?.();
      stopWatching = undefined;
      request = null;
      selected = null;
      update({ target: null, outcome: null, busy: false });
      queueMicrotask(() => {
        if (!connected) retire();
      });
    };
  }
  function bind() {
    const ticket = serial;
    return {
      choose: (next: Parameters<typeof choose>[0]) => choose(next, ticket),
      change: (action: PublicationChange['action'], subject = state.target) => change(action, subject, ticket),
      retry: () => retry(ticket),
      review: () => review(ticket),
      inspect: () => inspect(ticket),
    };
  }
  return {
    id,
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    choose,
    change,
    retry,
    review,
    inspect,
    bind,
    current: () => current(),
    connect,
    retire,
    activate() {
      if (!retired) active = true;
    },
  };
}
