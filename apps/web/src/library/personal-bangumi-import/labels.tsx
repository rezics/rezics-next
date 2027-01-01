import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../../search/visited-pages';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { ImportLabelReferences, ImportDetails, ImportTarget } from '../personal-list-import/presentation';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePageResultFocus } from '@rezics/ui/hooks/use-page-result-focus';
import { m } from '../../paraglide/messages.js';
import type {
  BangumiCommand,
  BangumiFailure,
  BangumiImportPort,
  BangumiLabelApplyData,
  BangumiLabelPanelState,
  BangumiLabelState,
} from './contract';
import { newCommandKey } from './contract';
import { ImportAction } from '../../features/import-review/controls';
import { bangumiFailureLabel } from './meaning';
import type { BangumiVisit } from './visit';
import { Input } from '@rezics/ui/shadcn/input';

export function emptyBangumiLabelPanel(rowRevision: string | null): BangumiLabelPanelState {
  return {
    rowRevision,
    pages: [],
    pageIndex: 0,
    custody: null,
    mappings: {},
    reviewedMappings: null,
    newNames: {},
    queries: {},
    options: {},
    selectedLabels: {},
    searchState: {},
    labels: null,
    result: null,
    assignments: null,
    assignmentState: 'idle',
    command: null,
    notice: null,
    busy: false,
  };
}

function textValue(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value)!;
}

function tagNumber(sourceIndex: number) {
  return sourceIndex + 1;
}

function evidenceLabel(evidence: string): string {
  if (evidence === 'missing') return m.library_bangumi_label_evidence_missing();
  if (evidence === 'empty') return m.library_bangumi_label_evidence_empty();
  if (evidence === 'known') return m.library_bangumi_label_evidence_known();
  if (evidence === 'invalid') return m.library_bangumi_label_evidence_invalid();
  return m.library_bangumi_label_evidence_unknown();
}

function outcomeLabel(status: string): string {
  if (status === 'assigned') return m.library_bangumi_label_outcome_assigned();
  if (status === 'unchanged') return m.library_bangumi_label_outcome_unchanged();
  if (status === 'duplicate') return m.library_bangumi_label_outcome_duplicate();
  if (status === 'invalid') return m.library_bangumi_label_outcome_invalid();
  if (status === 'stale') return m.library_bangumi_label_outcome_stale();
  if (status === 'capacity') return m.library_bangumi_label_outcome_capacity();
  if (status === 'conflict') return m.library_bangumi_label_outcome_conflict();
  if (status === 'limit') return m.library_bangumi_label_outcome_limit();
  return m.library_bangumi_label_outcome_failed();
}

function reviewItemLabel(status: string): string {
  if (status === 'ready') return m.library_bangumi_label_item_ready();
  if (status === 'duplicate') return m.library_bangumi_label_item_duplicate();
  return m.library_bangumi_label_item_invalid();
}

function outcomeSummary(result: BangumiLabelApplyData | null, labels: BangumiLabelState | null) {
  return result?.outcomes ?? labels?.outcomes ?? [];
}

export function BangumiLabelAdoption({
  uploadId,
  ordinal,
  rowRevision,
  port,
  visit,
  panel,
  onChange,
  disabled,
}: {
  uploadId: string;
  ordinal: number;
  rowRevision: string | null;
  port: BangumiImportPort;
  visit: BangumiVisit;
  panel: BangumiLabelPanelState | undefined;
  onChange: (update: (previous: BangumiLabelPanelState | undefined) => BangumiLabelPanelState) => void;
  disabled: boolean;
}) {
  const current = rowRevision
    ? panel?.rowRevision === rowRevision
      ? panel
      : {
          ...emptyBangumiLabelPanel(rowRevision),
          ...(panel?.command ? { command: panel.command } : {}),
          ...(panel?.custody ? { custody: panel.custody } : {}),
        }
    : null;
  const mounted = useRef(true);
  const tagReadEpoch = useRef(0);
  const searchEpoch = useRef(0);
  const searchFocus = usePageResultFocus(visit);
  const [searchIndex, setSearchIndex] = useState<number>();
  const searchResult = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!current?.busy) searchFocus.settle(visit.current() && !disabled ? searchResult.current : null);
  }, [current, disabled, visit]);
  const assignmentEpoch = useRef(0);
  const [tagReadRetry, setTagReadRetry] = useState<{
    rowRevision: string;
    after: number;
    readFailure: boolean;
  } | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const subjectId = current?.labels?.review.subject?.subjectId ?? null;
  const latest = useRef({ rowRevision, visit, subjectId });
  latest.current = { rowRevision, visit, subjectId };
  useEffect(() => {
    tagReadEpoch.current++;
    searchEpoch.current++;
    assignmentEpoch.current++;
  }, [rowRevision, subjectId, visit]);
  useEffect(() => {
    if (rowRevision && panel?.rowRevision !== rowRevision && !panel?.command)
      onChange(() => emptyBangumiLabelPanel(rowRevision));
  }, [onChange, panel?.command, panel?.rowRevision, rowRevision]);

  function isCurrent(expectedRevision: string | null): boolean {
    return (
      mounted.current &&
      latest.current.rowRevision === expectedRevision &&
      latest.current.visit.current() &&
      !latest.current.visit.controller.signal.aborted
    );
  }

  function update(fn: (state: BangumiLabelPanelState) => BangumiLabelPanelState) {
    if (!current) return;
    onChange((previous) =>
      fn(
        !previous || previous.rowRevision !== current.rowRevision
          ? emptyBangumiLabelPanel(current.rowRevision)
          : previous,
      ),
    );
  }

  async function loadTags(after = -1, retryCommand?: Extract<BangumiCommand, { kind: 'tags' }>) {
    if (!current || !rowRevision || disabled || current.busy || (current.command && !retryCommand) || !visit.current())
      return;
    const expectedVisit = latest.current.visit;
    const expectedSubjectId = latest.current.subjectId;
    const request = ++tagReadEpoch.current;
    const isCurrentRead = () =>
      request === tagReadEpoch.current &&
      latest.current.visit === expectedVisit &&
      latest.current.subjectId === expectedSubjectId &&
      isCurrent(rowRevision);
    const command: Extract<BangumiCommand, { kind: 'tags' }> = retryCommand ?? {
      kind: 'tags',
      uploadId,
      ordinal,
      after,
      ...(current.custody ? { custody: current.custody } : {}),
    };
    setTagReadRetry(null);
    update((state) => ({ ...state, busy: true, notice: null }));
    try {
      const response = await port.tags(command);
      if (!isCurrentRead()) return;
      if (response.kind === 'unknown') {
        update((state) => ({
          ...state,
          busy: false,
          command: response.command as Extract<BangumiCommand, { kind: 'tags' }>,
        }));
        return;
      }
      if (response.kind !== 'tags') {
        if (response.kind === 'conflict') {
          setTagReadRetry({ rowRevision, after: command.after, readFailure: false });
          update((state) => ({ ...state, busy: false, notice: response }));
        } else {
          setTagReadRetry({ rowRevision, after: command.after, readFailure: true });
          update((state) => ({ ...state, busy: false, notice: null }));
        }
        return;
      }
      if (response.page.rowRevision !== rowRevision) {
        setTagReadRetry({ rowRevision, after: command.after, readFailure: false });
        update((state) => ({ ...state, busy: false, notice: { kind: 'conflict' } }));
        return;
      }
      const index =
        command.after === -1 ? 0 : current.pages.findIndex((previous) => previous.next === command.after) + 1;
      if (command.after !== -1 && !index) {
        update((state) => ({ ...state, busy: false, command: null, notice: { kind: 'conflict' } }));
        return;
      }
      setTagReadRetry(null);
      update((state) => {
        // A changed continuation invalidates the retained suffix, even on an empty page.
        const pages = state.pages[index]?.next === response.page.next ? [...state.pages] : state.pages.slice(0, index);
        pages[index] = response.page;
        return {
          ...state,
          busy: false,
          command: null,
          custody: response.custody ?? state.custody,
          pages,
          pageIndex: index,
          labels: response.page.labels,
          reviewedMappings: null,
          notice: null,
        };
      });
    } catch {
      if (!isCurrentRead()) return;
      setTagReadRetry({ rowRevision, after: command.after, readFailure: true });
      update((state) => ({ ...state, busy: false, notice: null }));
    }
  }

  async function search(index: number, fallback: string, source: HTMLElement, pages: CursorPage[] = firstCursorPage()) {
    const cursor = pages.at(-1)?.cursor;
    if (!current || disabled || current.busy || current.command || !visit.current()) return;
    searchFocus.capture(source);
    setSearchIndex(index);
    const expectedVisit = latest.current.visit;
    const expectedSubjectId = latest.current.subjectId;
    const request = ++searchEpoch.current;
    const query = current.queries[index] ?? fallback;
    const isCurrentSearch = () =>
      request === searchEpoch.current &&
      latest.current.visit === expectedVisit &&
      latest.current.subjectId === expectedSubjectId &&
      isCurrent(rowRevision);
    update((state) => ({
      ...state,
      busy: true,
      queries: { ...state.queries, [index]: query },
      searchState: { ...state.searchState, [index]: 'idle' },
      notice: null,
    }));
    try {
      const response = await port.searchLabels(query, cursor);
      if (!isCurrentSearch()) return;
      if (response.kind !== 'label-options' || (cursor && response.next === cursor))
        throw new Error('Unavailable label page');
      update((state) => ({
        ...state,
        busy: false,
        options: { ...state.options, [index]: { labels: response.labels, next: response.next, pages } },
        searchState: { ...state.searchState, [index]: 'loaded' },
        notice: null,
      }));
    } catch {
      if (!isCurrentSearch()) return;
      update((state) => ({
        ...state,
        busy: false,
        options:
          cursor && state.options[index]
            ? { ...state.options, [index]: { ...state.options[index], retry: pages } }
            : state.options,
        searchState: { ...state.searchState, [index]: cursor ? 'next-unavailable' : 'unavailable' },
        notice: null,
      }));
    }
  }

  async function reviewLabels() {
    if (!current || !rowRevision || !current.custody || disabled || current.busy || current.command || !visit.current())
      return;
    const mappings = Object.entries(current.mappings)
      .map(([index, target]) => ({ index: Number(index), target }))
      .sort((left, right) => left.index - right.index);
    if (!mappings.length || mappings.length > 16) return;
    const command: Extract<BangumiCommand, { kind: 'review-labels' }> = {
      kind: 'review-labels',
      uploadId,
      ordinal,
      rowRevision,
      mappings,
      key: newCommandKey(),
      custody: current.custody,
    };
    tagReadEpoch.current++;
    setTagReadRetry(null);
    update((state) => ({ ...state, busy: true, command, notice: null, labels: null, result: null, assignments: null }));
    const response = await port.reviewLabels(command);
    if (!isCurrent(rowRevision)) return;
    if (response.kind === 'unknown') {
      update((state) => ({
        ...state,
        busy: false,
        command: response.command as Extract<BangumiCommand, { kind: 'review-labels' }>,
      }));
      return;
    }
    if (response.kind !== 'labels-reviewed') {
      update((state) => ({ ...state, busy: false, command: null, notice: response as BangumiFailure }));
      return;
    }
    update((state) => ({
      ...state,
      busy: false,
      command: null,
      labels: response.labels,
      reviewedMappings: command.mappings,
      result: null,
      assignments: null,
      assignmentState: 'idle',
      notice: null,
    }));
  }

  async function readAssignments(subjectId: string, expectedRevision: string | null) {
    if (!isCurrent(expectedRevision) || latest.current.subjectId !== subjectId) return;
    const expectedVisit = latest.current.visit;
    const request = ++assignmentEpoch.current;
    const isCurrentAssignmentRead = () =>
      request === assignmentEpoch.current &&
      latest.current.visit === expectedVisit &&
      latest.current.subjectId === subjectId &&
      isCurrent(expectedRevision);
    update((state) => ({ ...state, assignmentState: 'loading' }));
    try {
      const response = await port.readAssignments(subjectId);
      if (!isCurrentAssignmentRead()) return;
      if (response.kind !== 'assignments' || response.subjectId !== subjectId) {
        update((state) => ({ ...state, assignmentState: 'unavailable' }));
        return;
      }
      update((state) => ({ ...state, assignments: response.assignments, assignmentState: 'loaded' }));
    } catch {
      if (!isCurrentAssignmentRead()) return;
      update((state) => ({ ...state, assignmentState: 'unavailable' }));
    }
  }

  async function applyLabels(command?: Extract<BangumiCommand, { kind: 'apply-labels' }>, retry = false) {
    if (!current || !rowRevision || disabled || current.busy || (!retry && current.command) || !visit.current()) return;
    const review = current.labels?.review;
    const canRetry =
      current.labels?.confirmed &&
      (current.labels.outcomes.some((outcome) => outcome.status === 'failed') ||
        (current.result?.remaining.length ?? 0) > 0);
    if (!command && (!review || !current.custody || (current.labels?.confirmed && !canRetry))) return;
    const exact: Extract<BangumiCommand, { kind: 'apply-labels' }> = command ?? {
      kind: 'apply-labels',
      uploadId,
      ordinal,
      reviewToken: review!.token,
      custody: current.custody!,
    };
    tagReadEpoch.current++;
    setTagReadRetry(null);
    update((state) => ({ ...state, busy: true, command: exact, notice: null }));
    const response = await port.applyLabels(exact);
    if (!isCurrent(rowRevision)) return;
    if (response.kind === 'unknown') {
      update((state) => ({
        ...state,
        busy: false,
        command: response.command as Extract<BangumiCommand, { kind: 'apply-labels' }>,
      }));
      return;
    }
    if (response.kind !== 'labels-applied') {
      update((state) => ({ ...state, busy: false, command: null, notice: response as BangumiFailure }));
      return;
    }
    update((state) => ({ ...state, busy: false, command: null, result: response.result, notice: null }));
    await loadTagsForReadback(exact, rowRevision);
    if (review?.subject) await readAssignments(review.subject.subjectId, rowRevision);
  }

  async function loadTagsForReadback(
    command: Extract<BangumiCommand, { kind: 'apply-labels' }>,
    expectedRevision: string,
  ) {
    if (!isCurrent(expectedRevision)) return;
    const expectedVisit = latest.current.visit;
    const expectedSubjectId = latest.current.subjectId;
    const request = ++tagReadEpoch.current;
    const isCurrentReadback = () =>
      request === tagReadEpoch.current &&
      latest.current.visit === expectedVisit &&
      latest.current.subjectId === expectedSubjectId &&
      isCurrent(expectedRevision);
    const tagsCommand: Extract<BangumiCommand, { kind: 'tags' }> = {
      kind: 'tags',
      uploadId: command.uploadId,
      ordinal: command.ordinal,
      after: -1,
      custody: command.custody,
    };
    try {
      const response = await port.tags(tagsCommand);
      if (!isCurrentReadback()) return;
      if (response.kind === 'unknown') {
        update((state) =>
          state.command
            ? state
            : {
                ...state,
                command: response.command as Extract<BangumiCommand, { kind: 'tags' }>,
                notice: null,
              },
        );
        return;
      }
      if (response.kind === 'tags' && response.page.rowRevision === expectedRevision) {
        setTagReadRetry(null);
        update((state) =>
          state.command
            ? state
            : {
                ...state,
                pages: [response.page],
                pageIndex: 0,
                labels: response.page.labels,
                custody: response.custody ?? state.custody,
              },
        );
        return;
      }
      const conflict = response.kind === 'conflict' || response.kind === 'tags';
      setTagReadRetry({ rowRevision: expectedRevision, after: tagsCommand.after, readFailure: !conflict });
      update((state) => ({
        ...state,
        notice: conflict ? { kind: 'conflict' } : null,
      }));
    } catch {
      if (!isCurrentReadback()) return;
      setTagReadRetry({ rowRevision: expectedRevision, after: tagsCommand.after, readFailure: true });
    }
  }

  async function retry() {
    const command = current?.command;
    if (!command || !current || !rowRevision || disabled || current.busy || !visit.current()) return;
    if (command.kind === 'tags') return loadTags(command.after, command);
    if (command.kind === 'review-labels') {
      update((state) => ({ ...state, busy: true, notice: null }));
      const response = await port.reviewLabels(command);
      if (!isCurrent(rowRevision)) return;
      if (response.kind === 'unknown') {
        update((state) => ({
          ...state,
          busy: false,
          command: response.command as Extract<BangumiCommand, { kind: 'review-labels' }>,
        }));
      } else if (response.kind === 'labels-reviewed') {
        update((state) => ({
          ...state,
          busy: false,
          command: null,
          labels: response.labels,
          reviewedMappings: command.mappings,
          notice: null,
        }));
      } else {
        update((state) => ({ ...state, busy: false, command: null, notice: response as BangumiFailure }));
      }
      return;
    }
    await applyLabels(command, true);
  }

  if (!rowRevision || !current) {
    return (
      <section className="min-w-0 space-y-2 border-t border-border pt-3" data-bangumi-labels={ordinal}>
        <h4 className="font-medium">{m.library_bangumi_label_adoption()}</h4>
        <p className="text-sm text-muted-foreground">{m.library_bangumi_label_needs_subject_review()}</p>
      </section>
    );
  }

  const page = current.pages[current.pageIndex];
  const failedTagRead = tagReadRetry?.rowRevision === rowRevision ? tagReadRetry : null;
  const nextTag = current.pages.at(-1)?.next;
  const moreTags =
    nextTag != null &&
    nextTag >= 0 &&
    failedTagRead?.after !== nextTag &&
    !current.pages.slice(0, -1).some((previous) => previous.next === nextTag);
  const selectedCount = Object.keys(current.mappings).length;
  const selectedMappings = Object.entries(current.mappings)
    .map(([index, target]) => ({ index: Number(index), target }))
    .sort((left, right) => left.index - right.index);
  const unnamed = [...selectedMappings, ...(current.labels?.review.items ?? [])].flatMap(({ target }) =>
    'labelId' in target && !labelName(current, target.labelId) ? [target.labelId] : [],
  );
  const exactSelection =
    current.reviewedMappings === null
      ? selectedMappings.length === 0
      : JSON.stringify(selectedMappings) === JSON.stringify(current.reviewedMappings);
  const held = !!current.command;
  const retryableResults =
    current.labels?.confirmed &&
    (current.labels.outcomes.some((outcome) => outcome.status === 'failed') ||
      (current.result?.remaining.length ?? 0) > 0);
  const staleCommand =
    current.command &&
    current.command.kind !== 'tags' &&
    (current.command.kind === 'apply-labels' || current.command.rowRevision !== rowRevision);

  return (
    <details className="min-w-0 border-t border-border pt-3" data-bangumi-labels={ordinal}>
      <LibraryDisclosureSummary className="py-2">{m.library_bangumi_label_adoption()}</LibraryDisclosureSummary>
      <div className="space-y-4 pt-3">
        {staleCommand ? <p role="status">{m.library_bangumi_label_prior_command_pending()}</p> : null}
        {!current.pages.length ? <p className="text-sm">{m.library_bangumi_label_not_loaded()}</p> : null}
        <div className="flex flex-wrap gap-3">
          {!current.pages.length ? (
            <ImportAction
              type="button"
              disabled={disabled || current.busy || held}
              onClick={() => void loadTags(failedTagRead?.after ?? -1)}
            >
              {current.busy
                ? m.library_bangumi_label_loading()
                : failedTagRead
                  ? m.library_import_page_retry()
                  : m.library_bangumi_label_load_tags()}
            </ImportAction>
          ) : (
            <ImportAction
              type="button"
              variant="outline"
              disabled={disabled || current.busy || held}
              onClick={() => void loadTags(failedTagRead?.after === -1 ? failedTagRead.after : -1)}
            >
              {failedTagRead?.after === -1 ? m.library_import_page_retry() : m.library_bangumi_label_refresh_tags()}
            </ImportAction>
          )}
          {failedTagRead && failedTagRead.after !== -1 ? (
            <ImportAction
              type="button"
              variant="outline"
              disabled={disabled || current.busy || held}
              onClick={() => void loadTags(failedTagRead.after)}
            >
              {m.library_import_page_retry()}
            </ImportAction>
          ) : null}
          {page && (current.pages.length > 1 || moreTags) && (
            <CataloguePageNavigation
              page={current.pageIndex + 1}
              pages={current.pages.length + Number(moreTags)}
              labels={{
                navigation: m.library_bangumi_label_adoption(),
                page: (page) => m.library_window_number({ page }),
              }}
              disabled={disabled || current.busy || held}
              onPageChange={(target) => {
                if (!isCurrent(rowRevision) || disabled || current.busy || held) return;
                if (target === current.pages.length + 1 && moreTags) void loadTags(nextTag);
                else if (target >= 1 && target <= current.pages.length)
                  update((state) => ({ ...state, pageIndex: target - 1 }));
              }}
            />
          )}
          {held ? (
            <ImportAction type="button" disabled={disabled || current.busy} onClick={() => void retry()}>
              {m.library_bangumi_label_retry_original()}
            </ImportAction>
          ) : null}
        </div>
        {failedTagRead?.readFailure ? <p role="status">{m.library_import_page_read_failed()}</p> : null}
        {current.notice ? (
          <p role="status">
            {current.notice.kind === 'conflict'
              ? m.library_bangumi_label_conflict_help()
              : bangumiFailureLabel(current.notice.kind, current.notice.detail)}
          </p>
        ) : null}
        {page ? (
          <div className="space-y-3">
            <p role="status">{evidenceLabel(page.evidence)}</p>
            {page.tags.length ? (
              <ul role="list" className="divide-y divide-border">
                {page.tags.map((tag) => {
                  const target = current.mappings[tag.index];
                  const chosen = target && ('labelId' in target ? labelName(current, target.labelId) : target.name);
                  const options = current.options[tag.index];
                  const status = current.searchState[tag.index];
                  const resultRef =
                    tag.index === searchIndex
                      ? (element: HTMLElement | null) => {
                          searchResult.current = element;
                        }
                      : undefined;
                  const query = current.queries[tag.index] ?? tag.proposedName ?? textValue(tag.value);
                  return (
                    <li key={tag.index} className="min-w-0 space-y-3 py-3" data-bangumi-tag-index={tag.index}>
                      <p className="text-sm font-medium">
                        {m.library_bangumi_label_tag_index({ index: tagNumber(tag.index) })}
                      </p>
                      <p className="h-auto break-words">
                        <span className="font-medium">{m.library_bangumi_label_source_text()}</span>{' '}
                        {textValue(tag.value)}
                      </p>
                      {tag.proposedName ? (
                        <p className="h-auto break-words">
                          <span className="font-medium">{m.library_bangumi_label_proposed_name()}</span>{' '}
                          {tag.proposedName}
                        </p>
                      ) : null}
                      {target ? (
                        <p role="status" className="h-auto break-words" data-bangumi-label-target={tag.index}>
                          {'labelId' in target && !chosen ? (
                            <>
                              {m.library_anilist_labels_native_label()}{' '}
                              <ResourceIdentifier
                                label={m.library_anilist_labels_native_label()}
                                value={target.labelId}
                                peers={unnamed}
                              />
                            </>
                          ) : (
                            m.library_bangumi_label_mapping_selected({ target: chosen ?? '' })
                          )}
                        </p>
                      ) : null}
                      {tag.status === 'supported' ? (
                        <div className="space-y-2">
                          <label
                            className="block text-sm font-medium"
                            htmlFor={`bangumi-new-label-${ordinal}-${tag.index}`}
                          >
                            {m.library_bangumi_label_new_name_input()}
                          </label>
                          <Input
                            id={`bangumi-new-label-${ordinal}-${tag.index}`}
                            className="w-full"
                            value={current.newNames[tag.index] ?? tag.proposedName ?? ''}
                            disabled={disabled || current.busy || held}
                            onChange={(event) =>
                              update((state) => ({
                                ...state,
                                newNames: { ...state.newNames, [tag.index]: event.target.value },
                              }))
                            }
                          />
                          <ImportAction
                            type="button"
                            variant="outline"
                            disabled={
                              disabled ||
                              current.busy ||
                              held ||
                              !(current.newNames[tag.index] ?? tag.proposedName ?? '').length ||
                              (selectedCount >= 16 && !target)
                            }
                            onClick={() =>
                              update((state) => ({
                                ...state,
                                mappings: {
                                  ...state.mappings,
                                  [tag.index]: { name: state.newNames[tag.index] ?? tag.proposedName ?? '' },
                                },
                              }))
                            }
                          >
                            {m.library_bangumi_label_use_new_name({
                              name: current.newNames[tag.index] ?? tag.proposedName ?? '',
                            })}
                          </ImportAction>
                          <label
                            className="block text-sm font-medium"
                            htmlFor={`bangumi-label-query-${ordinal}-${tag.index}`}
                          >
                            {m.library_bangumi_label_search_query()}
                          </label>
                          <Input
                            id={`bangumi-label-query-${ordinal}-${tag.index}`}
                            className="w-full"
                            value={query}
                            disabled={disabled || current.busy || held}
                            onChange={(event) => {
                              searchEpoch.current++;
                              update((state) => ({
                                ...state,
                                queries: { ...state.queries, [tag.index]: event.target.value },
                                options: { ...state.options, [tag.index]: { labels: [], next: null } },
                                searchState: { ...state.searchState, [tag.index]: 'idle' },
                                notice: null,
                              }));
                            }}
                          />
                          <ImportAction
                            type="button"
                            variant="outline"
                            disabled={disabled || current.busy || held || (selectedCount >= 16 && !target)}
                            ref={status === 'unavailable' ? resultRef : undefined}
                            onClick={(event) => void search(tag.index, query, event.currentTarget)}
                          >
                            {current.searchState[tag.index] === 'unavailable'
                              ? m.library_import_page_retry()
                              : m.library_bangumi_label_search_owned()}
                          </ImportAction>
                          {status === 'loaded' && options?.labels.length === 0 && !options.next ? (
                            <p ref={resultRef} tabIndex={-1}>
                              {m.library_bangumi_label_no_owned_labels()}
                            </p>
                          ) : null}
                          {options?.labels.length ? (
                            <ul className="space-y-2">
                              {options.labels.map((label, index) => (
                                <li key={label.id}>
                                  <ImportAction
                                    type="button"
                                    variant="outline"
                                    ref={status === 'loaded' && index === 0 ? resultRef : undefined}
                                    disabled={disabled || current.busy || held || (selectedCount >= 16 && !target)}
                                    onClick={() =>
                                      update((state) => ({
                                        ...state,
                                        mappings: { ...state.mappings, [tag.index]: { labelId: label.id } },
                                        selectedLabels: { ...state.selectedLabels, [tag.index]: label },
                                      }))
                                    }
                                  >
                                    {m.library_bangumi_label_use_existing({
                                      name: label.name,
                                    })}
                                  </ImportAction>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {status === 'next-unavailable' && options?.retry && (
                            <ImportAction
                              type="button"
                              variant="outline"
                              disabled={disabled || current.busy || held || (selectedCount >= 16 && !target)}
                              ref={resultRef}
                              onClick={(event) => void search(tag.index, query, event.currentTarget, options.retry)}
                            >
                              {m.library_import_page_retry()}
                            </ImportAction>
                          )}
                          {options && (
                            <div
                              ref={
                                status === 'loaded' && !options.labels.length && options.next ? resultRef : undefined
                              }
                              tabIndex={-1}
                            >
                              <VisitedPageNavigation
                                section={m.library_bangumi_label_search_owned()}
                                busy={disabled || current.busy || held || (selectedCount >= 16 && !target)}
                                {...cursorPageNavigation(
                                  options.pages ?? firstCursorPage(),
                                  status === 'next-unavailable' ? null : options.next,
                                  (pages, trigger) => void search(tag.index, query, trigger, pages),
                                )}
                              />
                            </div>
                          )}
                          {status === 'unavailable' || status === 'next-unavailable' ? (
                            <p role="status">{m.library_bangumi_label_search_unavailable()}</p>
                          ) : null}
                        </div>
                      ) : (
                        <p>
                          {tag.status === 'invalid'
                            ? m.library_bangumi_label_tag_invalid()
                            : m.library_bangumi_label_tag_unknown()}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : null}
            <p>{m.library_bangumi_label_selection_count({ selected: selectedCount, maximum: 16 })}</p>
          </div>
        ) : null}
        {current.mappings && Object.keys(current.mappings).length ? (
          <ImportAction
            type="button"
            disabled={disabled || current.busy || held || !current.custody}
            onClick={() => void reviewLabels()}
          >
            {current.busy ? m.library_bangumi_label_reviewing() : m.library_bangumi_label_review_mapping()}
          </ImportAction>
        ) : null}
        {current.labels ? (
          <section className="space-y-3 rounded-md border p-3" aria-labelledby={`bangumi-label-review-${ordinal}`}>
            <h5 id={`bangumi-label-review-${ordinal}`} className="font-medium">
              {m.library_bangumi_label_exact_review()}
            </h5>
            {subjectId ? <ImportTarget target={subjectId} /> : null}
            <ImportDetails>
              <dl className="space-y-2">
                <IdentifierDetail
                  label={m.library_bangumi_label_row_revision()}
                  value={current.labels.review.rowRevision}
                />
                <IdentifierDetail label={m.library_import_review_reference()} value={current.labels.review.token} />
                {current.labels.review.subject ? (
                  <>
                    <IdentifierDetail
                      label={m.library_import_target()}
                      value={current.labels.review.subject.subjectId}
                    />
                    <div>
                      <dt className="text-muted-foreground">{m.library_entry_history_pin_accepting_type()}</dt>
                      <dd className="wrap-anywhere">{current.labels.review.subject.acceptingType}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{m.library_import_identity_version()}</dt>
                      <dd className="wrap-anywhere">{current.labels.review.subject.identityEpoch}</dd>
                    </div>
                    {current.labels.review.subject.releaseDigest ? (
                      <IdentifierDetail
                        label={m.library_entry_history_pin_release_digest()}
                        value={current.labels.review.subject.releaseDigest}
                      />
                    ) : (
                      <div>
                        <dt className="text-muted-foreground">{m.library_entry_history_pin_release_digest()}</dt>
                        <dd>{m.library_bangumi_label_profile_absent()}</dd>
                      </div>
                    )}
                  </>
                ) : null}
              </dl>
            </ImportDetails>
            {!subjectId ? <p>{m.library_bangumi_label_subject_unavailable()}</p> : null}
            <ul role="list" className="divide-y divide-border">
              {current.labels.review.items.map((item) => (
                <li key={item.index} className="min-w-0 py-2" data-bangumi-label-review-index={item.index}>
                  <p>
                    {m.library_bangumi_label_tag_index({ index: tagNumber(item.index) })}: {textValue(item.source)}
                  </p>
                  <p className="h-auto break-words">
                    {'labelId' in item.target
                      ? labelName(current, item.target.labelId) || (
                          <ResourceIdentifier
                            label={m.library_anilist_labels_native_label()}
                            value={item.target.labelId}
                            peers={unnamed}
                          />
                        )
                      : m.library_bangumi_label_review_new({ name: item.target.name })}
                  </p>
                  <p>{reviewItemLabel(item.status)}</p>
                </li>
              ))}
            </ul>
            <p>
              {current.labels.confirmed
                ? m.library_bangumi_label_confirmed()
                : m.library_bangumi_label_confirmation_needed()}
            </p>
            {!exactSelection && !current.labels.confirmed ? (
              <p role="status">{m.library_bangumi_label_mapping_changed_needs_review()}</p>
            ) : null}
            {!current.labels.confirmed ? (
              <ImportAction
                type="button"
                disabled={disabled || current.busy || held || !current.labels.review.subject || !exactSelection}
                onClick={() => void applyLabels()}
              >
                {current.busy ? m.library_bangumi_label_applying() : m.library_bangumi_label_confirm_exact()}
              </ImportAction>
            ) : null}
            {current.labels.confirmed && retryableResults ? (
              <ImportAction
                type="button"
                disabled={disabled || current.busy || held}
                onClick={() => void applyLabels(undefined, true)}
              >
                {current.busy ? m.library_bangumi_label_applying() : m.library_bangumi_label_retry_failed()}
              </ImportAction>
            ) : null}
          </section>
        ) : null}
        <BangumiLabelOutcomes panel={current} />
        {current.labels?.review.subject ? (
          <section className="min-w-0 space-y-2 border-t border-border pt-3">
            <h5 className="font-medium">{m.library_bangumi_label_current_assignments()}</h5>
            <ImportAction
              type="button"
              variant="outline"
              disabled={disabled || current.busy || held || current.assignmentState === 'loading'}
              onClick={() => void readAssignments(current.labels!.review.subject!.subjectId, rowRevision)}
            >
              {current.assignmentState === 'loading'
                ? m.library_bangumi_label_assignments_loading()
                : current.assignmentState === 'unavailable'
                  ? m.library_import_page_retry()
                  : m.library_bangumi_label_read_assignments()}
            </ImportAction>
            {current.assignmentState === 'unavailable' ? (
              <p role="status">{m.library_bangumi_label_assignments_unavailable()}</p>
            ) : null}
            {current.assignments ? (
              current.assignments.length ? (
                <ul className="space-y-1">
                  {current.assignments.map((assignment) => (
                    <li key={assignment.id} className="break-all">
                      {assignment.name}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{m.library_bangumi_label_no_current_assignments()}</p>
              )
            ) : null}
          </section>
        ) : null}
      </div>
    </details>
  );
}

function labelName(panel: BangumiLabelPanelState, id: string) {
  return (
    panel.assignments?.find((row) => row.labelId === id)?.name ??
    Object.values(panel.selectedLabels).find((option) => option.id === id)?.name ??
    Object.values(panel.options)
      .flatMap((page) => page.labels)
      .find((option) => option?.id === id)?.name
  );
}

/** Supplied acknowledgements only; mounting this summary never reads or writes native state. */
export function BangumiLabelOutcomes({ panel }: { panel: BangumiLabelPanelState }) {
  const outcomes = outcomeSummary(panel.result, panel.labels);
  return outcomes.length ? (
    <section className="space-y-3" aria-label={m.library_bangumi_label_results()}>
      <h5 className="font-medium">{m.library_bangumi_label_results()}</h5>
      <ul role="list" className="divide-y divide-border">
        {outcomes.map((outcome) => {
          const source = panel.labels?.review.items.find((item) => item.index === outcome.index);
          const name = outcome.label && labelName(panel, outcome.label.id);
          return (
            <li key={outcome.index} className="min-w-0 space-y-1 py-3" data-bangumi-label-outcome={outcome.status}>
              <p>
                {m.library_bangumi_label_tag_index({ index: tagNumber(outcome.index) })}: {outcomeLabel(outcome.status)}
              </p>
              <p>
                {m.library_bangumi_label_created({
                  created: outcome.created ? m.library_bangumi_label_yes() : m.library_bangumi_label_no(),
                })}
              </p>
              {name ? (
                <p className="font-medium wrap-anywhere">{name}</p>
              ) : source ? (
                <p className="wrap-anywhere">
                  {m.library_bangumi_label_source_text()} {textValue(source.source)}
                </p>
              ) : null}
              <ImportLabelReferences label={outcome.label} assignment={outcome.assignment} />
              {outcome.created && !outcome.assignment ? (
                <p role="status">{m.library_bangumi_label_incomplete_adoption()}</p>
              ) : null}
            </li>
          );
        })}
      </ul>
      {panel.result?.remaining.length ? (
        <p>{m.library_bangumi_label_remaining({ indices: panel.result.remaining.map(tagNumber).join(', ') })}</p>
      ) : null}
    </section>
  ) : null;
}
