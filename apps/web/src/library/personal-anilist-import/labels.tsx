import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../../search/visited-pages';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useEffect, useId, useRef, useState } from 'react';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../../paraglide/messages.js';
import type { AniListRow, AniListLabelSelection, AniListLabelTargetsResult, AniListRowMeta } from './contract';
import { ImportAction, ImportCheck } from '../../features/import-review/controls';
import { ImportTargetPicker } from '../personal-list-import/target-picker';
import { SUBJECT_ID } from './contract';
import { ImportDetails, ImportTarget } from '../personal-list-import/presentation';
import { AniListLabelResult } from './results';
import { Input } from '@rezics/ui/shadcn/input';

/** One retained row, one bounded target-search page; native evidence is never reconstructed from JSON. */
export function AniListLabelAdoption({
  row,
  meta,
  busy,
  cancelled,
  current,
  onChoose,
  onReview,
  onConfirm,
  onRead,
  onSearch,
}: {
  row: AniListRow;
  meta: AniListRowMeta;
  busy: boolean;
  cancelled: boolean;
  current: () => boolean;
  onChoose: (subjectId: string | null, selections: AniListLabelSelection[]) => void;
  onReview: () => void;
  onConfirm: () => void;
  onRead: () => void;
  onSearch: (query: string, cursor?: string) => Promise<AniListLabelTargetsResult>;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [targets, setTargets] = useState<
    (Extract<AniListLabelTargetsResult, { kind: 'label-targets' }> & { pages: CursorPage[] }) | null
  >(null);
  const [labelNames, remember] = useState(new Map<string, { name: string; revision: number }>());
  const [searching, setSearching] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [failedSearch, setFailedSearch] = useState<{ query: string; pages: CursorPage[] } | null>(null);
  const searchEpoch = useRef(0);
  const labels = meta.labels!;
  const searchContext = useRef({ row, subjectId: labels.subjectId });
  searchContext.current = { row, subjectId: labels.subjectId };
  const visitIsCurrent = current();
  useEffect(
    () => () => {
      searchEpoch.current += 1;
    },
    [],
  );
  useEffect(() => {
    searchEpoch.current += 1;
    setSearching(false);
    setSearchFailed(false);
    setFailedSearch(null);
  }, [row, labels.subjectId]);
  useEffect(() => {
    if (visitIsCurrent) return;
    remember(new Map());
    setTargets(null);
    searchEpoch.current += 1;
    setSearching(false);
    setSearchFailed(false);
    setFailedSearch(null);
  }, [visitIsCurrent]);
  const evidence = row.labelEvidence!;
  const selections = labels.selections;
  const reviewed = labels.review;
  function reviewedName(label: { id: string; revision: number }) {
    const known = labelNames.get(label.id);
    return known?.revision === label.revision ? known.name : undefined;
  }
  const unnamed = [
    ...selections.flatMap(({ target }) =>
      'labelId' in target && !labelNames.get(target.labelId)?.name ? [target.labelId] : [],
    ),
    ...(reviewed?.items.flatMap(({ target }) =>
      'label' in target && !reviewedName(target.label) ? [target.label.id] : [],
    ) ?? []),
  ];
  const unfinished = Object.values(row.labelWork ?? {}).some(
    (work) =>
      (work.createStarted || work.assignStarted) &&
      (!work.outcome || work.outcome.status === 'pending' || work.outcome.status === 'failed'),
  );
  const locked = busy || cancelled || unfinished;
  function select(key: string, value: string, member: boolean) {
    onChoose(
      labels.subjectId,
      member ? [...selections, { key, target: { name: value } }] : selections.filter((item) => item.key !== key),
    );
  }
  function target(key: string, next: AniListLabelSelection['target']) {
    onChoose(
      labels.subjectId,
      selections.map((item) => (item.key === key ? { key, target: next } : item)),
    );
  }
  async function search(pages: CursorPage[] = firstCursorPage(), requestedQuery = query) {
    if (!current() || locked || searching) return;
    const cursor = pages.at(-1)?.cursor;
    const epoch = ++searchEpoch.current;
    const requestedRow = row;
    const requestedSubject = labels.subjectId;
    const isCurrentRequest = () =>
      epoch === searchEpoch.current &&
      current() &&
      searchContext.current.row === requestedRow &&
      searchContext.current.subjectId === requestedSubject;
    const request = { query: requestedQuery, pages };
    setSearching(true);
    setSearchFailed(false);
    setFailedSearch(null);
    try {
      const response = await onSearch(requestedQuery, cursor);
      if (!isCurrentRequest()) return;
      if (response.kind === 'label-targets') {
        setTargets({ ...response, pages });
        remember((previous) => {
          const names = new Map(previous);
          for (const item of response.labels) names.set(item.id, { name: item.name, revision: item.revision });
          return names;
        });
        setSearchFailed(false);
        setFailedSearch(null);
      } else {
        setSearchFailed(true);
        setFailedSearch(request);
      }
    } catch {
      if (!isCurrentRequest()) return;
      setSearchFailed(true);
      setFailedSearch(request);
    } finally {
      if (isCurrentRequest()) setSearching(false);
    }
  }
  return (
    <section
      className="h-auto min-w-0 space-y-4 border-t border-border pt-4 [overflow-wrap:anywhere]"
      data-anilist-label-row={row.ordinal}
    >
      <header className="space-y-1">
        <h4 className="font-semibold">{m.library_import_labels()}</h4>
        <p>{m.library_anilist_labels_independent()}</p>
      </header>
      <ImportDetails>
        <dl className="space-y-1 text-sm" data-anilist-label-evidence>
          <dt>{m.library_anilist_labels_membership()}</dt>
          <dd>{evidence.membership}</dd>
          <dt>{m.library_anilist_group()}</dt>
          <dd>{evidence.grouping}</dd>
          <dt>{m.library_anilist_labels_tags()}</dt>
          <dd>
            {evidence.tagEvidence.entry} · {evidence.tagEvidence.media} · {evidence.tagEvidence.membership}
          </dd>
        </dl>
        <p className="text-sm">{evidence.reason}</p>
      </ImportDetails>
      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className="min-w-0 space-y-4">
          <section className="min-w-0 space-y-2" data-anilist-label-subject>
            <ImportTarget target={labels.subjectId} />
            <ImportTargetPicker
              help={m.library_anilist_target_help()}
              label={m.library_copy_edition()}
              validId={SUBJECT_ID}
              inputMarker="data-anilist-target"
              disabled={locked}
              value={labels.subjectId}
              onChange={(subjectId) => onChoose(subjectId, selections)}
            />
          </section>
          <section className="min-w-0 space-y-2" data-anilist-label-target-search>
            <label htmlFor={`${id}-search`}>{m.library_anilist_labels_search()}</label>
            <Input
              id={`${id}-search`}
              className="w-full"
              disabled={locked}
              value={query}
              onChange={(event) => {
                searchEpoch.current++;
                setSearching(false);
                setSearchFailed(false);
                setFailedSearch(null);
                setQuery(event.target.value);
                setTargets(null);
              }}
            />
            <div className="flex flex-wrap gap-2">
              <ImportAction
                type="button"
                variant="outline"
                disabled={locked || searching}
                onClick={() => void search()}
              >
                {m.library_anilist_labels_search()}
              </ImportAction>
              {searchFailed && failedSearch ? (
                <ImportAction
                  type="button"
                  variant="outline"
                  disabled={locked || searching}
                  onClick={() => void search(failedSearch.pages, failedSearch.query)}
                >
                  {m.library_import_page_retry()}
                </ImportAction>
              ) : null}
              {targets && (
                <VisitedPageNavigation
                  section={m.library_anilist_labels_search()}
                  busy={locked || searching}
                  {...cursorPageNavigation(
                    targets.pages,
                    searchFailed ? null : targets.next,
                    (pages) => void search(pages),
                  )}
                />
              )}
            </div>
            {searchFailed ? <p role="status">{m.library_anilist_labels_search_failed()}</p> : null}
            {targets ? (
              <p
                className="h-auto text-sm text-muted-foreground [overflow-wrap:anywhere]"
                data-anilist-label-search-provenance
              >
                {m.library_anilist_labels_search()} · {query}
              </p>
            ) : null}
          </section>
        </div>
        <section className="min-w-0 space-y-3" data-anilist-label-selections>
          <h5 className="font-medium">{m.library_anilist_labels_mapping()}</h5>
          <ul className="grid min-w-0 gap-3 sm:grid-cols-2">
            {evidence.values.map((value) => {
              const selection = selections.find((item) => item.key === value.key);
              const targetLabelId = selection && 'labelId' in selection.target ? selection.target.labelId : null;
              const selectable = evidence.selectable.some((item) => item.key === value.key);
              const labelTargetOptions = [
                { value: 'new', label: m.library_anilist_labels_new() },
                ...(targetLabelId && !targets?.labels.some((item) => item.id === targetLabelId)
                  ? [
                      {
                        value: targetLabelId,
                        label: labelNames.get(targetLabelId)?.name || shortenIdentifier(targetLabelId, unnamed),
                      },
                    ]
                  : []),
                ...(targets?.labels ?? []).map((label) => ({
                  value: label.id,
                  label: label.name,
                })),
              ];
              return (
                <li
                  key={value.key}
                  className="min-w-0 space-y-2 border-t border-border pt-3"
                  data-anilist-label-key={value.key}
                >
                  <p>{value.value}</p>
                  <ImportDetails>
                    <p>
                      {value.origin} · {String(value.member)}
                    </p>
                    <dl>
                      <IdentifierDetail label={m.library_anilist_labels_membership()} value={value.key} />
                    </dl>
                  </ImportDetails>
                  {selectable ? (
                    <>
                      <ImportCheck
                        id={`${id}-${value.key}`}
                        checked={!!selection}
                        disabled={locked || (!selection && selections.length >= 8)}
                        label={m.library_anilist_labels_select()}
                        onToggle={(checked) => select(value.key, value.value, checked)}
                      />
                      {selection ? (
                        <>
                          <Field>
                            <FieldLabel id={`${id}-${value.key}-target-label`} htmlFor={`${id}-${value.key}-target`}>
                              {m.library_anilist_labels_mapping()}
                            </FieldLabel>
                            <Select<string, false>
                              items={labelTargetOptions}
                              disabled={locked}
                              value={'name' in selection.target ? 'new' : selection.target.labelId}
                              onValueChange={(next) => {
                                if (next !== null)
                                  target(value.key, next === 'new' ? { name: value.value } : { labelId: next });
                              }}
                            >
                              <SelectTrigger
                                id={`${id}-${value.key}-target`}
                                aria-labelledby={`${id}-${value.key}-target-label`}
                                className="w-full"
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent alignItemWithTrigger={false}>
                                <SelectGroup>
                                  {labelTargetOptions.map(({ value, label, ...itemProps }) => (
                                    <SelectItem key={value ?? ''} value={value} {...itemProps}>
                                      {label}
                                    </SelectItem>
                                  ))}
                                </SelectGroup>
                              </SelectContent>
                            </Select>
                          </Field>
                          {'name' in selection.target ? (
                            <>
                              <label htmlFor={`${id}-${value.key}-name`}>{m.library_anilist_labels_new()}</label>
                              <Input
                                id={`${id}-${value.key}-name`}
                                className="w-full"
                                disabled={locked}
                                value={selection.target.name}
                                onChange={(event) => target(value.key, { name: event.target.value })}
                              />
                            </>
                          ) : null}
                        </>
                      ) : null}
                    </>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
      <ImportAction type="button" disabled={locked || !labels.subjectId || selections.length === 0} onClick={onReview}>
        {m.library_anilist_labels_review()}
      </ImportAction>
      {reviewed ? (
        <section className="min-w-0 space-y-3" data-anilist-label-review={reviewed.id}>
          <h4 className="font-medium">{m.library_anilist_labels_reviewed()}</h4>
          <ImportTarget target={reviewed.subjectId} />
          <ImportDetails>
            <dl className="space-y-2">
              <IdentifierDetail label={m.library_import_target()} value={reviewed.subjectId} />
              <IdentifierDetail label={m.library_import_review_reference()} value={reviewed.id} />
            </dl>
          </ImportDetails>
          <ol className="space-y-2">
            {reviewed.items.map((item) => (
              <li key={item.key}>
                <p>
                  {item.value} · {item.origin}
                </p>
                <p>
                  {'label' in item.target
                    ? reviewedName(item.target.label) || (
                        <ResourceIdentifier
                          label={m.library_anilist_labels_native_label()}
                          value={item.target.label.id}
                          peers={unnamed}
                        />
                      )
                    : item.target.name}
                </p>
              </li>
            ))}
          </ol>
          <p>{m.library_anilist_labels_collision()}</p>
          <ImportAction type="button" disabled={busy || labels.invalidated || cancelled} onClick={onConfirm}>
            {m.library_anilist_labels_confirm()}
          </ImportAction>
          <ImportAction type="button" variant="outline" disabled={busy} onClick={onRead}>
            {m.library_anilist_labels_read()}
          </ImportAction>
        </section>
      ) : null}
      <section className="min-w-0 space-y-3 border-t pt-4" data-anilist-label-result>
        <h5 className="font-medium">{m.library_import_results()}</h5>
        <AniListLabelResult row={row} labels={labels} />
      </section>
    </section>
  );
}
