import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { ProductHeading } from '../../shell/page-heading';
import { readerSessionSource } from '../../reader/lifetime';
import { useSession } from '../../session/query';
import { websiteSignInHref } from '../../session/return-target';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../../threads/authoring-departure';
import { usePrivateNoteEntry } from '../note-entry';
import { KnowledgePrivatePage, type KnowledgeInitialDraft } from '../private-page';
import { publicPasteOrigin } from '../reference-paste';
import { knowledgeActionLink, knowledgeControl } from '../workspace';
import { ReferenceTrail } from './reference-trail';
import { citationRoles, type CitationOrigin } from './citation-check';
import { sameKnowledgeRequest, knowledgePublicDisclosure, type KnowledgeReadRequest } from '../public-read';
import { sharedSourceLimit } from '../public-reference';
import { selectionFallbackFocus, usePublicSelectionDeparture } from '../public-selection';
import {
  checkSource,
  checkVersions,
  duplicate,
  exactSource,
  pendingSource,
  publicSource,
  researchHref,
  sharedSources,
  sourceHref,
  type Source,
  type VersionCheck,
} from './evidence';
import { CitationList } from './citation-list';
import { reviewedCitations } from './citations';
import { EvidenceReport } from './report';
import { researchDraft, researchTextLimits } from './draft';
import { ReplacementReview, confirmReplacement, type Replacement } from './replacement';
import { SectionPicker } from './section-picker';
import { useSectionAccess, type ReviewedSection, type SectionArrival } from './section-access';
import { sectionLabels } from './section-labels';
import { additionLabels } from './addition-labels';
import type { Addition } from './working-addition';
import { ProjectReview, publicationStatus } from './project-review';
import { projectReviewLabels } from './project-review-labels';
import { ProjectShelf, ProjectStatus } from './project-shelf';
import { AccountSync } from '../../account-sync';
import { useResearchProject } from './project-save';
import { projectLabels, syncedLabels } from './project-labels';
import { WorkingCopy } from './working-copy';
import { workingLabels } from './working-labels';
import type { WorkingComparison } from './working-file';
import { SourceLookup } from './lookup';
import { findingLabels, ResearchSource } from './source';

function reassess(rows: Source[], next: Source[]) {
  let changed = -1;
  for (const [i, row] of next.entries()) {
    const before = rows[i]?.document;
    if (
      row.document &&
      before &&
      row.document !== before &&
      knowledgePublicDisclosure(before) !== knowledgePublicDisclosure(row.document)
    ) {
      if (changed === -1) changed = i;
      delete row.finding;
    }
  }
  return changed;
}

type Entry = { evidence: string | undefined };

export function ResearchWorkspace({ evidence }: Entry) {
  const source = readerSessionSource(useQueryClient());
  const generation = useSyncExternalStore(source.subscribe, source.publicReadSnapshot, source.serverSnapshot);
  const [departed, setDeparted] = useState(false);
  const locale = getLocale();
  useLayoutEffect(() => {
    const hide = () => flushSync(() => setDeparted(true));
    const restore = () => setDeparted(false);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, []);
  if (departed) return null;
  return (
    <AuthoringDepartureBoundary
      fallbackFocus={selectionFallbackFocus}
      navigationContext={({ pathname, search }) => JSON.stringify([pathname, search.evidence])}
      navigationMessages={{
        title: m.research_leave_title(),
        unsaved: m.research_leave_unsaved(),
        pending: m.knowledge_note_leave_pending(),
      }}
    >
      <ResearchVisit key={locale + generation} evidence={evidence} />
    </AuthoringDepartureBoundary>
  );
}

function ResearchVisit({ evidence }: Entry) {
  const [note, setNote] = useState<KnowledgeInitialDraft | null>(null);
  const [section, setSection] = useState<{
    address: { kind: 'resume'; notebookId: string; documentId: string };
    initial?: SectionArrival;
  }>();
  const [failed, setFailed] = useState(0);
  function stage(review: ReviewedSection) {
    const { notebookId, documentId } = review.destination.head;
    const address = { kind: 'resume' as const, notebookId, documentId };
    function finish(accepted: boolean) {
      setSection(accepted ? { address } : undefined);
      if (!accepted) setFailed((n) => n + 1);
    }
    setSection({ address, initial: { ...review, finish } });
  }
  if (note) return <KnowledgePrivatePage address={{ kind: 'create', subjectId: note.subjectId }} initialDraft={note} />;
  // Keep the comparison until the ordinary owner read has admitted the exact reviewed head.
  return (
    <>
      {(!section || section.initial) && (
        <div className={section ? 'hidden' : 'contents'}>
          <Workbench evidence={evidence} onContinue={setNote} onAppend={stage} failed={failed} />
        </div>
      )}
      {section?.initial && (
        <div className="flex items-center justify-center gap-2 p-4 text-sm">
          <p role="status">{m.knowledge_private_preparing()}</p>
          <Button type="button" className={knowledgeControl} variant="outline" onClick={() => setSection(undefined)}>
            {m.editor_cancel()}
          </Button>
        </div>
      )}
      {section && (
        <div className={section.initial ? 'hidden' : 'contents'}>
          <KnowledgePrivatePage address={section.address} initialSection={section.initial} />
        </div>
      )}
    </>
  );
}

function Workbench({
  evidence,
  onContinue,
  onAppend,
  failed,
}: Entry & {
  onContinue: (draft: KnowledgeInitialDraft) => void;
  onAppend: (review: ReviewedSection) => void;
  failed: number;
}) {
  const locale = getLocale();
  const session = useSession();
  const admitted = usePrivateNoteEntry();
  const sectionAccess = useSectionAccess();
  const writable =
    session.state === 'signed-in' && !!session.subject && !!session.csrfToken && (admitted || !!sectionAccess);
  const initial = useMemo(() => sharedSources(evidence, locale), [evidence, locale]);
  const [sources, setSources] = useState<Source[]>(initial ?? []);
  const [addedCount, setAddedCount] = useState(0);
  const [removed, setRemoved] = useState<{ source: Source; index: number } | null>(null);
  const [busy, setBusy] = useState(!!initial?.length);
  const [notice, setNotice] = useState(initial === null ? m.research_broken() : '');
  const [claim, setClaim] = useState('');
  const [conclusion, setConclusion] = useState('');
  const [review, setReview] = useState<{
    versions: VersionCheck[];
    checkedAt: string;
    projectStatus?: string[];
  } | null>(null);

  const [replacement, setReplacement] = useState<Replacement | null>(null);
  const [failedSwitch, setFailedSwitch] = useState<number>();
  const [opening, setOpening] = useState(0);
  const [tracing, setTracing] = useState(false);
  const [selection, setSelection] = useState<string[] | null>(null);
  const comparisonData = { claim, conclusion, sources };
  const project = useResearchProject(session, comparisonData, busy);
  const projectPrivacy = project.adapter ? syncedLabels[locale].private : projectLabels[locale].device;
  const canAnnotate = writable || !!project.active;
  const keepSources = usePublicSelectionDeparture(sources, project.saved ? sources : initial);
  const visit = useRef(0);
  const panel = useRef<HTMLElement>(null);
  const target = useRef<string | null>(null);
  function focus(selector: string) {
    const node =
      panel.current?.querySelector<HTMLElement>(selector) ??
      (selector === '[data-claim]' ? panel.current?.querySelector<HTMLElement>('[data-projects]') : null);
    node?.focus({ preventScroll: true });
    node?.scrollIntoView({ block: 'center' });
  }
  useLayoutEffect(() => {
    if (!target.current) return;
    focus(target.current);
    target.current = null;
  });

  useLayoutEffect(() => {
    if (failed) {
      setNotice(sectionLabels[locale].changed);
      target.current = '[data-notice]';
    }
  }, [failed, locale]);

  const writing = [
    claim,
    conclusion,
    ...sources.flatMap((row) => [
      row.comment,
      row.finding,
      row.previousFinding,
      row.prior?.comment,
      row.prior?.previousFinding,
    ]),
    removed?.source.comment,
    removed?.source.finding,
    removed?.source.previousFinding,
    removed?.source.prior?.comment,
    removed?.source.prior?.previousFinding,
  ];
  const history = !!removed || sources.some((row) => !!row.prior);
  useAuthoringDeparture(
    project.active ? !project.saved || history : writing.some(Boolean),
    project.saving,
    JSON.stringify([project.active?.head.version, writing]),
  );
  const full = sources.length >= sharedSourceLimit;
  const partial = sources.some((row) => !!row.failure);
  const checked = !busy && !!sources.length && sources.every((row) => !!row.document);
  const returnLink = checked
    ? researchHref(
        locale,
        sources.map((source) => source.request),
      )
    : null;
  const citations = review ? reviewedCitations(sources) : [];
  const selected = citations.filter((row) => selection === null || selection.includes(row.path));
  const canContinue =
    checked &&
    writable &&
    (!project.active || project.saved) &&
    !!claim.trim() &&
    !!conclusion.trim() &&
    sources.every((row) => row.finding);
  const revisionPeers = sources.flatMap((s) => (s.document ? [s.document.revisionId] : []));
  for (const version of review?.versions ?? [])
    if (version.state === 'different') revisionPeers.push(version.request.revisionId!);

  useLayoutEffect(() => {
    const id = ++visit.current;
    if (initial?.length)
      queueMicrotask(async () => {
        if (visit.current !== id) return;
        const rows = await Promise.all(initial.map(checkSource));
        if (visit.current !== id) return;
        setSources(rows);
        setBusy(false);
      });
    return () => {
      visit.current++;
    };
  }, [initial]);

  function change(next: Source[]) {
    setAddedCount(0);
    setFailedSwitch(undefined);
    setSources(next);
    setReview(null);
    setNotice('');
  }

  function resume(comparison: WorkingComparison) {
    change(comparison.sources);
    setClaim(comparison.claim);
    setConclusion(comparison.conclusion);
    setRemoved(null);
    setSelection([]);
    setOpening((n) => n + 1);
    const missing = comparison.sources.findIndex((row) => row.failure);
    target.current = missing < 0 ? '[data-claim]' : '[data-source="' + (missing + 1) + '"]';
  }

  function addFromFile({ existing, added }: Addition) {
    if (busy || !writable || existing.length !== sources.length || existing.length + added.length > sharedSourceLimit)
      return;
    change([...existing, ...added]);
    // Only explicit public choices for retained readings can survive this private operation.
    const retained = reviewedCitations(existing).map((row) => row.path);
    setSelection(added.length ? (selection ?? []).filter((path) => retained.includes(path)) : []);
    if (!added.length) {
      setNotice(additionLabels[locale].failed);
      target.current = '[data-notice]';
      return;
    }
    setAddedCount(added.length);
    target.current = '[data-source="' + (existing.length + 1) + '"]';
  }

  async function check(rows: Source[], index?: number, projectReview = false) {
    const id = ++visit.current;
    const reviewing = index === undefined;
    setBusy(true);
    const pending = rows.map((row, i) => (reviewing || index === i ? pendingSource(row) : row));
    change(pending);
    const versions = reviewing ? await checkVersions(rows) : null;
    if (visit.current !== id) return;
    const next = await Promise.all(
      pending.map((row, i) => {
        const version = versions?.[i];
        if (version?.state === 'current') return { ...row, document: version.document };
        return reviewing || index === i ? checkSource(row) : row;
      }),
    );
    if (visit.current !== id) return;
    // A refusal can also change the disclosure of a citing source we already display.
    // Re-admit only affected parents once, without following any new references.
    const missing = index === undefined ? undefined : next[index];
    if (missing?.failure === 'missing') {
      const parents = next.flatMap((row, i) =>
        row.document?.references?.some(
          ({ target }) =>
            target?.kind === 'revision' &&
            target.documentId === missing.request.documentId &&
            target.revisionId === missing.request.revisionId,
        )
          ? [i]
          : [],
      );
      if (parents.length) {
        for (const i of parents) next[i] = { ...next[i]! };
        for (const i of parents) delete next[i]!.document;
        setSources([...next]);
        const fresh = await Promise.all(parents.map((i) => checkSource(next[i]!)));
        if (visit.current !== id) return;
        parents.forEach((i, j) => {
          next[i] = fresh[j]!;
        });
      }
    }
    const failed = next.findIndex((row) => !row.document);
    const changed = reassess(rows, next);
    setBusy(false);
    if (
      index !== undefined &&
      next[index]?.document &&
      duplicate(
        next.filter((_, i) => i !== index),
        next[index]!.request,
      )
    ) {
      setSources(rows.filter((_, i) => i !== index));
      setNotice(m.research_duplicate());
      return;
    }
    setSources(next);
    // A previously interrupted live link may resolve to a revision already selected.
    // Leave the assessments visible for correction, but never issue an unusable set.
    if (reviewing && next.some((row, i) => row.document && duplicate(next.slice(0, i), row.request))) {
      setNotice(m.research_duplicate());
      return;
    }
    if (changed !== -1) setNotice(m.research_changed());
    if (reviewing && changed === -1 && (projectReview || next.some((row) => row.document))) {
      // A refusal never silently converts a requested set into a smaller public one.
      if (failed !== -1) setSelection([]);
      setReview({
        versions: versions!,
        checkedAt: new Date().toISOString(),
        ...(projectReview ? { projectStatus: next.map((row, i) => publicationStatus(row, versions![i]!)) } : {}),
      });
      if (failed === -1) setRemoved(null);
      target.current = '[data-review]';
    } else {
      target.current = '[data-source="' + ((index ?? (failed !== -1 ? failed : changed)) + 1) + '"]';
    }
  }

  // On return, replace the comparison's public projections without resetting its
  // input controls or turning a failed live lookup into a new source.
  async function refreshComparison() {
    const id = ++visit.current;
    const next = await Promise.all(sources.map((row) => (row.document ? checkSource(row) : row)));
    if (visit.current !== id) return;
    if (reassess(sources, next) !== -1) setNotice(m.research_changed());
    setSources(next);
    return next;
  }

  async function leaveTrail(request?: KnowledgeReadRequest, origin?: CitationOrigin) {
    setBusy(true);
    if (origin) setNotice('');
    // Recheck both ends before changing the selection. A reference may have
    // disappeared even when both publications can still be read separately.
    const id = ++visit.current;
    const additions =
      origin && request
        ? await Promise.all(
            [origin.request, request]
              .filter((pin) => !duplicate(sources, pin))
              .map((pin) => checkSource({ request: pin, comment: '' })),
          )
        : [];
    if (id !== visit.current) return;
    const next = await refreshComparison();
    if (!next) return;
    setTracing(false);
    if (origin && request) {
      setBusy(false);
      const combined = [...next, ...additions];
      const from = combined.find((row) => sameKnowledgeRequest(row.request, origin.request));
      const to = combined.find((row) => sameKnowledgeRequest(row.request, request));
      if (!from || !to || !citationRoles(from, to).has(origin.role) || combined.length > sharedSourceLimit) {
        setNotice(m.research_pair_failed());
        target.current = '[data-notice]';
        return;
      }
      change(combined);
      target.current = '[data-source="' + (next.length + 1) + '"]';
    } else if (request && next.length < sharedSourceLimit && !duplicate(next, request)) {
      void check([...next, { request, comment: '' }], next.length);
    } else {
      setBusy(false);
      target.current = next.some((row) => row.document) ? '[data-trace-start]' : '[data-source="1"]';
    }
  }

  function add(link: string, reject: (message: string) => void = setNotice) {
    if (busy || full) return false;
    const request = publicSource(link, publicPasteOrigin(link), locale);
    if (!request || duplicate(sources, request)) {
      reject(request ? m.research_duplicate() : m.research_invalid());
      return false;
    }
    void check([...sources, { request, comment: '' }], sources.length);
    return true;
  }

  function update(i: number, row: Source) {
    if (row.finding) delete row.previousFinding;
    const rows = sources.map((item, index) => (index === i ? row : item));
    // Writing about a checked project source leaves the public addresses unchanged.
    if (review?.projectStatus) setSources(rows);
    else change(rows);
  }
  function select(i: number, block: string) {
    const row = sources[i]!;
    if ((row.request.citation?.blockId ?? '') === block) return;
    const request = exactSource(row.document!, locale, block);
    if (
      duplicate(
        sources.filter((_, index) => index !== i),
        request,
      )
    ) {
      setNotice(m.research_duplicate());
      return;
    }
    update(i, { request, document: row.document!, comment: row.comment, ...(row.prior ? { prior: row.prior } : {}) });
  }
  function compareVersion(index: number, trigger: HTMLButtonElement, restore = false) {
    if (busy) return;
    const offer = review?.versions[index];
    const candidate = restore
      ? sources[index]?.prior
      : offer?.state === 'different'
        ? { request: offer.request, comment: '' }
        : null;
    if (candidate)
      setReplacement({ index, target: candidate, restore, trigger, choosePassage: !!review?.projectStatus });
  }

  async function finishReplacement(result: Source | 'refused' | null) {
    setReplacement(null);
    if (!replacement || result === null || busy) return;
    const { index } = replacement;
    const id = ++visit.current;
    setBusy(true);
    if (!review?.projectStatus) setReview(null);
    setNotice('');
    const fresh = result === 'refused' ? null : await confirmReplacement(replacement, result, sources);
    if (visit.current !== id) return;
    if (fresh) {
      const rows = sources.map((source, i) => (i === index ? fresh : source));
      if (review?.projectStatus && fresh.document) {
        // Confirmation also verified that the chosen publication is still current.
        // Keep the other checks at their original observation time.
        const versions = review.versions.slice();
        versions[index] = { state: 'current', document: fresh.document };
        setSources(rows);
        const projectStatus = review.projectStatus.slice();
        projectStatus[index] = projectReviewLabels[locale].adopted;
        setReview({ ...review, versions, projectStatus });
      } else change(rows);
      // Consent to include the old pin in public output does not transfer to its replacement.
      const paths = selection ?? reviewedCitations(sources).map((row) => row.path);
      setSelection(
        paths.filter((path) => path !== sourceHref(sources[index]!.request) && path !== sourceHref(fresh.request)),
      );
    } else {
      setReview(null);
      // The refused publication may also be cited by an active source.
      setSources(sources.map(pendingSource));
      if (!(await refreshComparison())) return;
      setSelection([]);
      setFailedSwitch(index);
    }
    target.current = fresh && review?.projectStatus ? '[data-project-reading]' : '[data-source="' + (index + 1) + '"]';
    setBusy(false);
  }

  function remove(index: number) {
    setRemoved({ source: pendingSource(sources[index]!), index });
    change(sources.filter((_, i) => i !== index));
    target.current = '[data-undo]';
  }
  function undo() {
    if (!removed || busy || full) return;
    if (duplicate(sources, removed.source.request)) {
      setNotice(m.research_duplicate());
      return;
    }
    const next = sources.slice();
    next.splice(removed.index, 0, removed.source);
    setRemoved(null);
    void check(next, removed.index);
  }
  function verifySection(fresh: Source[]) {
    const changed = reassess(sources, fresh);
    const missing = fresh.findIndex((row) => !row.document);
    if (changed === -1 && missing === -1) return true;
    change(fresh);
    setSelection([]);
    if (changed !== -1) setNotice(m.research_changed());
    target.current = '[data-source="' + ((missing === -1 ? changed : missing) + 1) + '"]';
    return false;
  }
  function continueWriting() {
    if (!review || !canContinue || !session.subject || !session.csrfToken) return;
    const prepared = researchDraft(
      { claim, conclusion, sources },
      { ...findingLabels(), passage: m.knowledge_public_compare_passage(), whole: m.knowledge_reference_whole() },
    );
    if (!prepared) {
      setNotice(m.knowledge_private_invalid());
      return;
    }
    onContinue({
      viewer: session.subject,
      csrfToken: session.csrfToken,
      subjectId: prepared.subjectId,
      draft: prepared.draft,
    });
  }

  const replacementDialog = (
    <ReplacementReview
      choice={replacement}
      sources={sources}
      writable={canAnnotate}
      close={(result) => void finishReplacement(result)}
    />
  );
  if (project.active && review?.projectStatus) {
    return (
      <section ref={panel} className="mx-auto w-full min-w-0 max-w-5xl space-y-4 [overflow-wrap:anywhere]">
        <ProductHeading product="research" />
        {busy ? <p role="status">{m.knowledge_reference_loading()}</p> : <ProjectStatus save={project} />}
        <div inert={busy}>
          <ProjectReview
            {...comparisonData}
            versions={review.versions}
            checkedAt={review.checkedAt}
            peers={revisionPeers}
            status={review.projectStatus}
            edit={() => {
              setReview(null);
              target.current = '[data-project-review]';
            }}
            refresh={() => void check(sources, undefined, true)}
            review={() => void check(sources)}
            compare={compareVersion}
            update={update}
            conclude={setConclusion}
          />
        </div>
        {replacementDialog}
      </section>
    );
  }

  const signIn = websiteSignInHref(returnLink ?? '/' + locale + '/knowledge/research');
  const comparison = (
    <section
      hidden={tracing}
      ref={panel}
      className="mx-auto w-full min-w-0 max-w-5xl space-y-6 [overflow-wrap:anywhere]"
    >
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ProductHeading product="research" />
          {project.adapter && (
            <AccountSync
              key={project.adapter.owner}
              adapter={project.adapter}
              onApplied={project.applied}
              explain={syncedLabels[locale].scope}
            />
          )}
          {!busy && (
            <ProjectShelf
              save={project}
              comparison={comparisonData}
              undoable={history}
              enter={(active, comparison) => {
                project.enter(active);
                if (comparison) resume(comparison);
                else if (project.active?.head.id !== active?.head.id) setSelection([]);
              }}
            />
          )}
          {writable && !busy && (
            <WorkingCopy
              saving={project.saving}
              claim={claim}
              conclusion={conclusion}
              sources={sources}
              undoable={!!removed}
              replace={(comparison) => {
                // Replacing from a file starts a separate visit. Never overwrite the named project.
                project.enter();
                resume(comparison);
              }}
              add={addFromFile}
            />
          )}
          {session.state === 'signed-in' && (
            <a className={knowledgeActionLink + ' text-sm'} href={'/' + locale + '/knowledge?view=notebooks'}>
              {m.rw_knowledge_notebooks()}
            </a>
          )}
        </div>
        {!busy && project.active && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ProjectStatus save={project} />
            {!review && sources.length > 0 && (
              <Button
                data-project-review
                className={knowledgeControl}
                variant="outline"
                disabled={!project.saved}
                onClick={() => void check(sources, undefined, true)}
              >
                {projectReviewLabels[locale].start}
              </Button>
            )}
          </div>
        )}
        {!review && !sources.length && (
          <p className="max-w-2xl leading-relaxed text-muted-foreground">{m.research_intro()}</p>
        )}
      </header>
      {!review && canAnnotate && (
        <label className="grid gap-1.5 font-medium">
          <span className="flex flex-wrap items-baseline justify-between gap-1">
            {m.research_claim()}
            <span id="research-private" aria-hidden="true" className="text-sm font-normal text-muted-foreground">
              {project.active ? projectPrivacy : m.research_private()}
            </span>
          </span>
          <Input
            data-claim
            aria-describedby="research-private"
            value={claim}
            autoComplete="off"
            maxLength={researchTextLimits.claim}
            onChange={(event) => setClaim(event.target.value)}
            className="font-normal"
          />
        </label>
      )}

      {partial && !busy && (
        <p role="alert" className="font-medium">
          {m.research_incomplete()}
        </p>
      )}
      {review && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 data-review tabIndex={-1} className="text-xl font-semibold">
              {m.research_checked()}
            </h2>
            <div className="flex flex-wrap gap-2">
              <Button
                className={knowledgeControl}
                variant="outline"
                onClick={() => {
                  setReview(null);
                  target.current = '[data-source="1"]';
                }}
              >
                {m.research_edit()}
              </Button>
              <Button className={knowledgeControl} variant="outline" onClick={() => void check(sources)}>
                {m.knowledge_restore_review_again()}
              </Button>
            </div>
          </div>
          {canAnnotate && claim && (
            <p dir="auto" className="text-lg font-medium">
              {claim}
            </p>
          )}
        </div>
      )}
      {(sources.length > 0 || removed) && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">
              {m.research_sources()}{' '}
              <span className="text-sm font-normal tabular-nums text-muted-foreground">
                {sources.length} / {sharedSourceLimit}
              </span>
            </h2>
            {!review && sources.some((row) => row.document) && (
              <Button
                type="button"
                data-trace-start
                variant="outline"
                className={knowledgeControl}
                disabled={busy}
                onClick={() => setTracing(true)}
              >
                {m.research_trace_title()}
              </Button>
            )}
            {writable && addedCount > 0 && !review && (
              <Button
                variant="ghost"
                className={knowledgeControl}
                disabled={busy}
                onClick={() => {
                  change(sources.slice(0, -addedCount));
                  target.current = '[data-claim]';
                }}
              >
                {additionLabels[locale].undo}
              </Button>
            )}
            {removed && !full && !review && !duplicate(sources, removed.source.request) && (
              <Button variant="ghost" className={knowledgeControl} data-undo disabled={busy} onClick={undo}>
                {m.research_undo()}
              </Button>
            )}
          </div>
          {busy && (
            <p role="status" className="text-sm">
              {m.knowledge_reference_loading()}
            </p>
          )}
          <div
            inert={busy}
            className={sources.length > 1 ? 'grid min-w-0 gap-6 lg:grid-cols-2 lg:gap-10' : 'max-w-2xl'}
          >
            {sources.map((source, i) => (
              <ResearchSource
                key={JSON.stringify([opening, i, source.request.documentId, source.request.revisionId])}
                number={i + 1}
                revisionPeers={revisionPeers}
                sources={sources}
                onJump={(number) => focus('[data-source="' + number + '"]')}
                version={review?.versions[i]}
                writable={canAnnotate}
                onRemove={() => remove(i)}
                onRetry={() => void check(sources, i)}
                onAdd={!full ? add : undefined}
                failedSwitch={failedSwitch === i}
                onSwitch={(trigger, restore) => compareVersion(i, trigger, restore)}
                onSelect={(block) => select(i, block)}
                onComment={(comment) => update(i, { ...source, comment })}
                onAssess={(finding) => update(i, { ...source, finding })}
              />
            ))}
          </div>
        </div>
      )}
      {!review && !full && <SourceLookup key={opening} onAdd={add} busy={busy} comparison={sources} />}
      {notice && (
        <p role="alert" data-notice tabIndex={-1}>
          {notice}
        </p>
      )}
      {review && citations.length > 0 && (
        <CitationList
          rows={citations}
          selected={selected}
          onSelect={setSelection}
          onCopied={selected.length === sources.length ? keepSources : undefined}
        />
      )}
      {review && selected.length > 0 && (
        <EvidenceReport
          key={JSON.stringify(selected.map((row) => row.path))}
          checkedAt={review.checkedAt}
          rows={selected.map((row) => {
            const source = sources[row.number - 1]!;
            return {
              ...row,
              version: review.versions[row.number - 1]!.state,
              observation:
                writable && !source.previousFinding
                  ? [source.finding && findingLabels()[source.finding], source.comment.trim()]
                      .filter(Boolean)
                      .join(' · ')
                  : '',
            };
          })}
          excluded={sources.flatMap((row, i) => (row.failure ? [{ number: i + 1, failure: row.failure }] : []))}
          claim={writable ? claim.trim() : ''}
          conclusion={writable && selected.length === sources.length ? conclusion.trim() : ''}
        />
      )}
      {canAnnotate && (!!sources.length || !!conclusion) && (
        <section className="space-y-2 border-t border-border pt-5">
          {review && <h2 className="font-semibold">{project.active ? projectPrivacy : m.research_private()}</h2>}
          {review ? (
            <p dir="auto" className="whitespace-pre-wrap">
              {conclusion}
            </p>
          ) : (
            <label className="grid gap-2 text-sm font-medium">
              {m.research_conclusion()}
              <Textarea
                maxLength={researchTextLimits.conclusion}
                rows={4}
                value={conclusion}
                className="font-normal"
                onChange={(event) => setConclusion(event.target.value)}
              />
            </label>
          )}
          {writable && (!review || (!canContinue && !partial)) && (
            <p className="text-sm text-muted-foreground">{m.research_explain()}</p>
          )}
          {canContinue && review && (
            <div className="flex flex-wrap gap-2">
              {admitted && (
                <Button type="button" className={knowledgeControl} onClick={continueWriting}>
                  {m.research_continue()}
                </Button>
              )}
              {sectionAccess && (
                <SectionPicker
                  key={sectionAccess.key}
                  access={sectionAccess}
                  sources={sources}
                  claim={claim}
                  conclusion={conclusion}
                  verify={verifySection}
                  append={onAppend}
                />
              )}
            </div>
          )}
        </section>
      )}
      {!review && sources.length > 0 && (
        <Button type="button" className={knowledgeControl} disabled={busy} onClick={() => void check(sources)}>
          {m.research_review()}
        </Button>
      )}
      {!writable && !project.active && project.store && (
        <p className="text-sm text-muted-foreground">
          {project.adapter ? (
            <>
              {syncedLabels[locale].projects} →{' '}
              {sources.length || claim || conclusion ? projectLabels[locale].keep : projectLabels[locale].create}
            </>
          ) : (
            projectLabels[locale].hint
          )}
        </p>
      )}
      {!writable && session.state !== 'unknown' && (
        <p className="text-sm text-muted-foreground">{workingLabels[locale].access}</p>
      )}
      {session.state === 'signed-out' && (
        <p className="text-sm text-muted-foreground">
          {m.knowledge_private_signed_out()}{' '}
          <a href={signIn} className={knowledgeActionLink}>
            {m.account_sign_in()}
          </a>
        </p>
      )}
      {session.state === 'signed-in' && !admitted && !sectionAccess && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.knowledge_lifecycle_unavailable()}
        </p>
      )}
    </section>
  );
  return (
    <>
      {comparison}
      {replacementDialog}
      {tracing && (
        <div className="mx-auto w-full min-w-0 max-w-5xl [overflow-wrap:anywhere]">
          <ProductHeading product="research" />
          {busy ? (
            <p role="status">{m.knowledge_reference_loading()}</p>
          ) : (
            <ReferenceTrail
              sources={sources}
              refresh={async () => {
                await refreshComparison();
              }}
              close={leaveTrail}
            />
          )}
        </div>
      )}
    </>
  );
}
