import { serializeDocument } from '@rezics/document';
import { useLayoutEffect, useRef, useState } from 'react';
import { chapterPermission, clearTabChapters, useChapterPermission } from '../editor/browser-writing-preference';
import { chapterTab, type TabText } from './chapter-tab';
import { sameHostedViewer, type HostedOwnedBook } from './hosted-contract';
import type { ManuscriptInput } from './manuscript-contract';
import { manuscriptReaderCurrent, type ManuscriptBinding, type ManuscriptEditorVisit } from './manuscript-editor-visit';

type State = ReturnType<ManuscriptEditorVisit['snapshot']>;
type Tab = ReturnType<typeof chapterTab>;
export type ChapterProblem =
  | 'unavailable'
  | {
      copy: TabText;
      current: () => boolean;
      resolve: () => void;
    };

function equalText(a: ManuscriptInput, b: TabText['writing']) {
  return a.title === b.title && serializeDocument(a.body) === serializeDocument(b.body);
}

/** Observe every transition, even a save and receipt in the same render. Never issue an account command. */
export function protectChapter(
  visit: ManuscriptEditorVisit,
  tab: Tab | undefined,
  resume: boolean,
  report: (problem?: ChapterProblem) => void,
) {
  const first = visit.snapshot();
  const saved = first.saved;
  let retired = false;
  let timer: number | undefined;
  const release = tab?.mount();
  let pending = tab?.copy;
  let restored: ManuscriptInput | undefined;
  let last: ManuscriptInput | undefined;
  let uncertain = false;
  let incomplete = false;
  const cancel = () => {
    window.clearTimeout(timer);
    timer = undefined;
  };
  const current = () => !retired && visit.isCurrent() && visit.snapshot().saved === saved;
  function clear() {
    cancel();
    last = undefined;
    try {
      tab?.clear();
      report();
    } catch {
      report('unavailable');
    }
  }
  function flush() {
    cancel();
    if (!current() || pending) return;
    const state = visit.snapshot();
    const { working, phase, snapshot, dirty } = state;
    if (!dirty) return clear();
    const sending = phase === 'sending' || phase === 'uncertain';
    if (
      last === working &&
      !incomplete &&
      uncertain === sending &&
      !state.uploading &&
      snapshot === 'ready' &&
      tab?.owns()
    )
      return;
    try {
      if (
        snapshot === 'ready' &&
        !state.copiedFrom &&
        !state.uploading &&
        working.licence === (saved?.licence ?? 'LicenseRef-rezics-terms') &&
        JSON.stringify(working.subjectIds) === JSON.stringify(saved?.subjectIds ?? []) &&
        tab?.keep(working, sending)
      ) {
        last = working;
        uncertain = sending;
        incomplete = false;
        report();
        return;
      }
    } catch {
      // Denied storage and unsupported editor snapshots leave the normal departure protection in place.
    }
    incomplete = true;
    try {
      tab?.markIncomplete();
    } catch {
      // The storage provider can also reject replacing an earlier copy.
    }
    if (snapshot !== 'pending') report('unavailable');
  }
  const changed = () => {
    cancel();
    if (retired || !visit.isCurrent() || pending) return;
    const { dirty, phase, saved: next } = visit.snapshot();
    if (saved !== next) {
      // A reviewed merge or its Undo replaces our own baseline. A separate unresolved copy
      // never reaches this branch and clear() still compares the exact stored bytes.
      if (
        last &&
        dirty &&
        phase === 'editing' &&
        saved &&
        next &&
        saved.catalogueId === next.catalogueId &&
        saved.documentId === next.documentId
      )
        clear();
      return;
    }
    if (!dirty) return clear();
    if (phase === 'sending' || phase === 'uncertain') flush();
    else timer = window.setTimeout(flush, 750);
  };
  if (pending && tab) {
    if (!tab.owns()) {
      report('unavailable');
    } else if (equalText(first.working, pending.writing)) {
      pending = undefined;
      if (!first.dirty) clear();
    } else if (
      resume &&
      pending.same &&
      !pending.uncertain &&
      !first.dirty &&
      !first.error &&
      !first.acknowledged &&
      !first.uploading &&
      first.snapshot === 'ready' &&
      first.phase === 'editing' &&
      (saved || visit.canStartFromFile()) &&
      current()
    ) {
      visit.edit(pending.writing, 'ready');
      restored = last = visit.snapshot().working;
      pending = undefined;
    } else {
      report({
        copy: pending,
        current: () => current() && tab.owns(),
        resolve: () => {
          if (!current()) return;
          pending = undefined;
          clear();
          flush();
        },
      });
    }
  }
  const unsubscribe = visit.subscribe(changed);
  const hide = () => {
    if (document.visibilityState === 'hidden') flush();
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', hide);
  if (first.dirty) flush();
  return {
    restored,
    discard() {
      if (current() && !pending) clear();
      retired = true;
      release?.();
    },
    dispose() {
      retired = true;
      release?.();
      cancel();
      unsubscribe();
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', hide);
    },
  };
}

export function useChapterRecovery(
  visit: ManuscriptEditorVisit,
  binding: ManuscriptBinding,
  owner: HostedOwnedBook | undefined,
  state: State,
  targeted: boolean,
) {
  const permission = useChapterPermission();
  const active = useRef<ReturnType<typeof protectChapter>>(undefined);
  const [problem, report] = useState<ChapterProblem>();
  const { selection } = visit;
  const { saved } = state;
  const admitted =
    selection.kind === 'chapter' &&
    owner?.item.threadId === null &&
    owner.item.catalogueId === selection.catalogueId &&
    sameHostedViewer(owner.viewer, binding.viewer) &&
    (saved !== null || !selection.documentId);
  const resume =
    admitted && !targeted && (!selection.placement || selection.placement.revisionId === owner.item.headRevisionId);

  useLayoutEffect(() => {
    report(undefined);
    if (permission === null && chapterPermission() === null) clearTabChapters();
    if (selection.kind !== 'chapter' || !admitted || permission === null || !visit.isCurrent()) return;
    const sameReader = manuscriptReaderCurrent(binding);
    const retire = () => {
      if (!sameReader()) clearTabChapters();
    };
    visit.signal.addEventListener('abort', retire, { once: true });
    let tab: Tab | undefined;
    try {
      if (permission && chapterPermission() === permission)
        tab = chapterTab(binding.viewer, selection, saved, permission, window.sessionStorage);
    } catch {
      // Announce a failure only if there is actually writing to protect.
    }
    const current = protectChapter(visit, tab, resume, report);
    active.current = current;
    return () => {
      visit.signal.removeEventListener('abort', retire);
      current.dispose();
      active.current = undefined;
    };
  }, [visit, binding, selection, saved, admitted, resume, permission]);
  return {
    problem: admitted && permission !== null ? problem : undefined,
    canResume: () => active.current?.restored === state.working,
    discard: () => active.current?.discard(),
  };
}
