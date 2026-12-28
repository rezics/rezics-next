import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSyncEnabled } from '../../account-sync';
import { getLocale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import type { BrowserSession } from '../../session/browser-state';
import { ProjectError, projectData, projectStore, researchProjects, type Project } from './project-store';
import type { WorkingComparison } from './working-file';

export function projectFailure(error: unknown): ProjectError['reason'] | 'unavailable' {
  return error instanceof ProjectError ? error.reason : 'unavailable';
}

// Workbench retires on session replacement. Require a settled, matching observation before
// enabling local actions, including the visitor shelf. Unknown identity never means visitor.
export function useResearchProject(session: BrowserSession, comparison: WorkingComparison, busy: boolean) {
  const observed = readerSessionSource(useQueryClient()).read();
  const owner =
    !observed || observed.state !== session.state || observed.subject !== session.subject
      ? null
      : session.state === 'signed-in' && session.subject
        ? 'account:' + session.subject
        : session.state === 'signed-out'
          ? 'visitor'
          : null;
  const store = useMemo(() => (owner ? projectStore(owner) : null), [owner]);
  const adapter = useMemo(
    () => (owner?.startsWith('account:') ? researchProjects(owner.slice('account:'.length)) : null),
    [owner],
  );
  const enabled = useSyncEnabled(adapter?.owner, 'research-projects');
  const [generation, setGeneration] = useState(0);
  const applied = useCallback(() => setGeneration((n) => n + 1), []);
  const seen = useRef(0);
  const [active, setActive] = useState<Project>();
  const [error, setError] = useState<ReturnType<typeof projectFailure>>();
  const [writing, setWriting] = useState(false);
  const flight = useRef<AbortController | null>(null);
  const locale = getLocale();
  const { claim, conclusion, sources } = comparison;
  const data = useMemo(
    () => (active && !busy ? projectData({ claim, conclusion, sources }, locale, active.data.paths) : null),
    [active, busy, claim, conclusion, sources, locale],
  );
  const changed = !!active && data?.text !== active.data.text;
  useLayoutEffect(
    () => () => {
      flight.current?.abort();
      flight.current = null;
    },
    [store],
  );

  // An incoming revision must not replace a sentence being typed, restore publication reads
  // without an explicit open, or let a later autosave resurrect a removed project.
  useEffect(() => {
    if (seen.current === generation || !store || writing) return;
    if (!active || error) {
      seen.current = generation;
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const review = async () => {
      const entries = await store.list(signal);
      if (signal.aborted) return;
      const current = entries.find((item) => item.id === active.head.id);
      if (!current) throw new ProjectError('removed');
      if (current.version !== active.head.version) {
        // A rename alone is safe to take without disturbing the live comparison or its undo stack.
        const { project } = await store.open(current, locale, signal);
        if (signal.aborted) return;
        if (project.data.text !== active.data.text) throw new ProjectError('conflict');
        setActive(project);
      }
      seen.current = generation;
    };
    void review().catch((cause) => {
      if (!signal.aborted) {
        seen.current = generation;
        setError(projectFailure(cause));
      }
    });
    return () => controller.abort();
  }, [generation, active, store, writing, error, locale]);

  // As in the table editor, keep a single write in flight and coalesce intervening edits.
  useEffect(() => {
    if (!store || !active || busy || !data || !changed || error || flight.current) return;
    const controller = new AbortController();
    flight.current = controller;
    setWriting(true);
    const { signal } = controller;
    void store.save(active.head.name, data, signal, active.head).then(
      (project) => {
        if (signal.aborted) return;
        flight.current = null;
        setWriting(false);
        setActive(project);
      },
      (cause) => {
        if (signal.aborted) return;
        flight.current = null;
        setWriting(false);
        setError(projectFailure(cause));
      },
    );
  }, [store, active, data, changed, error, busy]);

  const issue = error ?? (active && !busy && !data ? 'unverified' : undefined);
  return {
    adapter,
    enabled,
    generation,
    applied,
    store,
    active,
    issue,
    visitor: owner === 'visitor',
    saved: !!active && !changed && !writing && !error,
    saving: writing || (!!active && changed && !issue),
    retry: () => setError(undefined),
    enter(project?: Project) {
      setActive(project);
      setError(undefined);
    },
  };
}

export type ProjectSave = ReturnType<typeof useResearchProject>;
