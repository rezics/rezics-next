import type { LinkedDiscussionPage } from './linked-subject-address';
import { pickText } from '@rezics/composition';
import { useLayoutEffect, useState } from 'react';
import { readWithin } from '../../kernel/read-deadline';
import { m } from '../../paraglide/messages.js';
import { loadGlobalHeaderSuggestions, readHeaderSuggestions } from '../../search/header-search/suggestions';
import { searchReadTimeout } from '../../search/search-read-timeout';
import { validSuggestionText } from '../../search/contracts/suggestion-prefix';
import { isSubjectId } from './linked-subject-address';
import { useSubjectFilter } from './linked-subject-filter';

type Choice = { id: string; name: string; language: string | null };
type Lookup = {
  page: LinkedDiscussionPage;
  current: () => boolean;
  controller: AbortController;
  result: 'pending' | 'unavailable' | Choice[];
};

function feedback(tooLong: boolean, result: Lookup['result'] | undefined) {
  if (tooLong) return m.realm_linked_lookup_limit();
  if (result === 'pending') return m.header_search_loading();
  if (result === 'unavailable') return m.realm_linked_lookup_unavailable();
  if (result) return result.length ? m.realm_linked_lookup_suggestions() : m.realm_linked_lookup_empty();
  return null;
}

export type DirectoryFilter = { query: string; change: (text: string) => void };

export function useSubjectLookup(
  page: LinkedDiscussionPage,
  subjectType: string | undefined,
  locale: string,
  current: () => boolean,
  filter?: DirectoryFilter,
) {
  const [local, setLocal] = useState('');
  const [lookup, setLookup] = useState<Lookup>();
  const controller = lookup?.controller;
  const admitted = current();
  // The page can be refreshed at the same address. An earlier submission cannot supply its choices.
  useLayoutEffect(() => () => controller?.abort(), [controller, page, admitted]);
  const { matches, control, query } = useSubjectFilter(page.subjects, (subject) => subject.name, locale, {
    directory: true,
    active: !!subjectType && !page.selection,
    current,
    query: filter?.query ?? local,
    change(text) {
      setLookup(undefined);
      if (filter) filter.change(text);
      else setLocal(text);
    },
  });
  const text = query.trim();
  const meaningful = /[\p{L}\p{N}\p{S}]/u.test(text);
  const tooLong = meaningful && !validSuggestionText(text);
  const enabled = meaningful && !tooLong && admitted;
  const result =
    enabled && lookup?.page === page && !lookup.controller.signal.aborted && lookup.current()
      ? lookup.result
      : undefined;

  async function find() {
    if (!enabled || result === 'pending' || !current()) return;
    const request: Lookup = { page, current, controller: new AbortController(), result: 'pending' };
    setLookup(request);
    function finish(outcome: 'unavailable' | Choice[]) {
      if (request.controller.signal.aborted) return;
      const next: Lookup | undefined = current() ? { ...request, result: outcome } : undefined;
      setLookup((active) => (active === request ? next : active));
    }
    try {
      const suggestions = await readWithin(
        (signal) => readHeaderSuggestions(loadGlobalHeaderSuggestions, text, locale, signal),
        request.controller.signal,
        searchReadTimeout,
      );
      // A suggestion can match an alias even when the Subject’s displayed name did not match the local filter.
      const shown = new Set(matches.map((subject) => subject.id));
      const choices: Choice[] = [];
      for (const subject of suggestions.subjects) {
        const id = subject.id.toLowerCase();
        if (subject.type !== subjectType || !isSubjectId(id) || shown.has(id)) continue;
        shown.add(id);
        const label = pickText(subject.labels, locale);
        const summary = subject.summary?.label;
        const name = label.text.trim();
        if (name) choices.push({ id, name, language: label.lang });
        else if (summary?.value.trim()) choices.push({ id, name: summary.value.trim(), language: summary.language });
      }
      finish(choices);
    } catch {
      finish('unavailable');
    }
  }

  return {
    matches,
    control,
    text,
    enabled,
    pending: result === 'pending',
    status: feedback(tooLong, result),
    choices: Array.isArray(result) ? result : [],
    find,
  };
}
