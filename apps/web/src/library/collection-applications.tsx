import { useSelectionIdentity } from './selection-identity';
import { LibraryDisclosureSummary } from './disclosure-summary';
import { EntityPicker, type EntityPickerSearch, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { subjectHref } from '../subject/subject-href';
import { searchContentSubjects } from '../threads/content-subject-search';
import {
  readCollectionAppliedMembers,
  readSubjectApplications,
  updateSubjectApplication,
  type SubjectApplicationTarget,
} from './collection-application-actions';

type Attempt = { appliedSubjectId: string; present: boolean; key: string };

export function SubjectApplicationsEditor({
  target,
  csrf,
  onClose,
  onSaved,
}: {
  target: SubjectApplicationTarget;
  csrf: () => string | null;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [ids, setIds] = useState<string[] | null>(null);
  const [selection, setSelection] = useState<EntityPickerSubject[]>([]);
  const [labels, setLabels] = useState<Readonly<Record<string, string>>>({});
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const active = useRef(false);
  const sending = useRef(false);
  const admission = useRef(csrf);
  admission.current = csrf;
  const targetRef = useRef(target);
  targetRef.current = target;
  const targetKey = JSON.stringify(target);

  useEffect(() => {
    let current = true;
    active.current = true;
    void readSubjectApplications({ data: targetRef.current }).then(
      (result) => {
        if (!current || !admission.current()) return;
        setIds(result);
        setFailed(result === null);
      },
      () => {
        if (current && admission.current()) setFailed(true);
      },
    );
    return () => {
      current = false;
      active.current = false;
    };
  }, [targetKey, reload]);

  async function send(intent: Attempt) {
    const credential = admission.current();
    if (!credential || sending.current || !active.current) return;
    sending.current = true;
    setAttempt(intent);
    setBusy(true);
    setFailed(false);
    try {
      const result = await updateSubjectApplication({
        headers: { 'X-CSRF-Token': credential },
        data: { target, ...intent },
      });
      if (!active.current || admission.current() !== credential) return;
      if (result.state === 'saved') {
        onSaved?.();
        setAttempt(null);
        setSelection([]);
        setIds(null);
        setReload((value) => value + 1);
      } else {
        if (result.state === 'refused') setAttempt(null);
        setFailed(true);
      }
    } catch {
      if (active.current && admission.current() === credential) setFailed(true);
    } finally {
      sending.current = false;
      if (active.current && admission.current() === credential) setBusy(false);
    }
  }

  return (
    <section className="grid w-full min-w-0 gap-3" aria-label={m.collection_applications()}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-medium">{m.collection_applications()}</h3>
        <Button
          className="ui-control"
          type="button"
          variant="ghost"
          disabled={busy || attempt !== null}
          onClick={onClose}
        >
          {m.library_destination_close()}
        </Button>
      </div>
      {ids?.length ? (
        <ul className="grid min-w-0 gap-2">
          {ids.map((id) => (
            <li key={id} className="flex min-w-0 flex-wrap items-center gap-2">
              <a className="break-all underline" href={subjectHref({ id, label: labels[id] ?? id }, getLocale()).href}>
                {labels[id] ?? id}
              </a>
              <Button
                className="ui-control-sm"
                size="sm"
                type="button"
                variant="outline"
                disabled={attempt !== null || busy}
                onClick={() => void send({ appliedSubjectId: id, present: false, key: crypto.randomUUID() })}
              >
                {m.collection_application_remove()}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <EntityPicker
        label={m.library_collection_find_subject()}
        search={searchContentSubjects}
        value={selection}
        onValueChange={setSelection}
        src={coverSrc}
        disabled={busy || attempt !== null || ids === null || ids.length >= 32}
      />
      <Button
        className="ui-control"
        type="button"
        disabled={!selection[0] || ids === null || ids.includes(selection[0].id) || busy || attempt !== null}
        onClick={() => {
          const subject = selection[0];
          if (!subject) return;
          setLabels((current) => ({ ...current, [subject.id]: subject.title }));
          void send({ appliedSubjectId: subject.id, present: true, key: crypto.randomUUID() });
        }}
      >
        {m.collection_application_apply()}
      </Button>
      {failed ? (
        <div role="alert">
          <p>{m.error_message()}</p>
          {attempt || ids === null ? (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => {
                if (attempt) void send(attempt);
                else setReload((value) => value + 1);
              }}
            >
              {m.collection_discovery_retry()}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

type AppliedPage = Awaited<ReturnType<typeof readCollectionAppliedMembers>>;
type MemberVisit = { controls: HTMLElement; opener: HTMLButtonElement };
type ReadMatches = (
  data: { collectionId: string; appliedSubjectId: string; cursor?: string },
  signal: AbortSignal,
) => Promise<AppliedPage>;
const readMatches: ReadMatches = (data, signal) => readCollectionAppliedMembers({ data, signal });
const actionClass = 'ui-control';

type FilterProps = {
  collectionId: string;
  titles: ReadonlyMap<string, string>;
  positions: ReadonlyMap<string, number>;
  search?: EntityPickerSearch;
  readPage?: ReadMatches;
};

export function CollectionApplicationFilter(props: FilterProps) {
  return <ApplicationFilter key={props.collectionId} {...props} />;
}

function ApplicationFilter({
  collectionId,
  titles,
  positions,
  search = searchContentSubjects,
  readPage = readMatches,
}: FilterProps) {
  const filter = useRef<HTMLDetailsElement>(null);
  const [value, setValue] = useState<EntityPickerSubject[]>([]);
  const [visit, setVisit] = useState<MemberVisit>();
  const selected = value[0];
  const [picking, setPicking] = useState(true);
  const focusAfterChange = useRef<'query' | 'matches' | undefined>(undefined);
  function focusFilter() {
    if (picking) {
      filter.current?.querySelector<HTMLInputElement>('input[role="combobox"]')?.focus();
      return;
    }
    focusAfterChange.current = 'query';
    setPicking(true);
  }
  useLayoutEffect(() => {
    const target = focusAfterChange.current;
    focusAfterChange.current = undefined;
    if (!target || !filter.current?.open) return;
    if (target === 'matches') {
      filter.current.querySelector<HTMLElement>('[data-application-matches]')?.focus();
      return;
    }
    const query = filter.current.querySelector<HTMLInputElement>('input[role="combobox"]');
    query?.focus();
    query?.select();
  }, [picking]);
  return (
    <details
      ref={filter}
      className="grid min-w-0 space-y-3 border-t border-border pt-3"
      onToggle={(event) => {
        if (!event.currentTarget.open) setVisit(undefined);
      }}
    >
      <LibraryDisclosureSummary>{m.collection_application_filter()}</LibraryDisclosureSummary>
      <div hidden={!picking}>
        <EntityPicker
          label={m.library_collection_find_subject()}
          placeholder={m.library_collection_find_subject()}
          search={search}
          preserveSelectionOnSearch
          value={value}
          onValueChange={(next) => {
            setVisit(undefined);
            setValue(next);
            if (next.length) {
              focusAfterChange.current = 'matches';
              setPicking(false);
            }
          }}
          src={coverSrc}
        />
      </div>
      {selected ? (
        <CollectionApplicationResults
          key={selected.id}
          collectionId={collectionId}
          selected={selected}
          positions={positions}
          titles={titles}
          readPage={readPage}
          onVisit={setVisit}
          focusFilter={focusFilter}
          clear={() => {
            setVisit(undefined);
            setValue([]);
            focusFilter();
          }}
        />
      ) : null}
      {visit
        ? createPortal(
            <Button
              type="button"
              variant="outline"
              className={actionClass}
              onClick={() => {
                setVisit(undefined);
                if (visit.opener.isConnected) {
                  visit.opener.focus({ preventScroll: true });
                  visit.opener.scrollIntoView?.({ block: 'center' });
                } else focusFilter();
              }}
            >
              {m.rwappdetails_back()}
            </Button>,
            visit.controls,
          )
        : null}
    </details>
  );
}

function CollectionApplicationResults({
  collectionId,
  selected,
  positions,
  titles,
  readPage,
  onVisit,
  focusFilter,
  clear,
}: {
  collectionId: string;
  selected: EntityPickerSubject;
  titles: ReadonlyMap<string, string>;
  positions: ReadonlyMap<string, number>;
  readPage: ReadMatches;
  onVisit: (visit: MemberVisit | undefined) => void;
  focusFilter: () => void;
  clear: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const labelId = useId();
  const [path, setPath] = useState<string[]>([]);
  const [result, setResult] = useState<AppliedPage>();
  const [pending, setPending] = useState(true);
  const [missing, setMissing] = useState<string>();
  const appliedSubjectId = selected.id;
  useLoadingFeedback(pending);
  useEffect(() => {
    const controller = new AbortController();
    const cursor = path.at(-1);
    const settle = (page: AppliedPage) => {
      if (controller.signal.aborted) return;
      setResult(page);
      setPending(false);
    };
    void readPage({ collectionId, appliedSubjectId, ...(cursor ? { cursor } : {}) }, controller.signal).then(
      settle,
      () => settle(null),
    );
    return () => controller.abort();
  }, [collectionId, appliedSubjectId, path, readPage]);

  function move(nextPath: string[]) {
    onVisit(undefined);
    setMissing(undefined);
    setPending(true);
    setPath(nextPath);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'start' });
  }

  function locate(id: string, opener: HTMLButtonElement) {
    // A title can be known from a sibling occurrence even when this exact row is off the page.
    const members = opener
      .closest('article')
      ?.querySelectorAll<HTMLElement>('[data-collection-member-canvas] [data-collection-member-id]');
    const row = Array.from(members ?? []).find((item) => item.dataset.collectionMemberId === id);
    // Keep the return action beside Inspect, inside the measured card in grid layout.
    const controls = row?.querySelector('[data-collection-detail-opener]')?.parentElement;
    if (
      !controls ||
      row?.dataset.collectionOccurrenceAvailability !== 'available' ||
      row.closest('[hidden], [inert]')
    ) {
      onVisit(undefined);
      setMissing(id);
      return;
    }
    setMissing(undefined);
    onVisit({ controls, opener });
    row.focus({ preventScroll: true });
    row.scrollIntoView?.({ block: 'center' });
  }

  const next = result?.next;
  const subject = { subjectId: selected.id, title: selected.title };
  const rows = (pending ? [] : (result?.members ?? [])).map((member) => ({
    ...member,
    title: titles.get(member.subjectId) ?? '',
  }));
  const identity = useSelectionIdentity([subject, ...rows]);
  return (
    <section id={identity.id} aria-labelledby={labelId} className="grid min-w-0 gap-3 wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-auto">
          <h3 data-application-matches id={labelId} ref={heading} tabIndex={-1} className="scroll-mt-24 font-semibold">
            {m.rwappdetails_matches({ title: selected.title })}
          </h3>
          <p className="text-sm text-muted-foreground">
            {[selected.typeLabel, selected.year, identity.showId(subject) ? selected.id : null]
              .filter((part) => part != null && part !== '')
              .join(' · ')}
          </p>
        </div>
        {identity.toggle}
        <Button type="button" className={actionClass} variant="outline" onClick={clear}>
          {m.collection_workbench_clear_selection()}
        </Button>
      </div>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {pending
          ? m.library_bangumi_label_loading()
          : result && (next || path.length)
            ? m.subject_connections_page_status({ page: path.length + 1 })
            : null}
      </p>
      {result === null && !pending ? <p role="alert">{m.error_message()}</p> : null}
      {result && !result.members.length && !pending ? (
        <p role="status">{next || path.length ? m.rwappdetails_sparse() : m.collection_application_empty()}</p>
      ) : null}
      {rows.length ? (
        <ul aria-busy={pending} className="grid min-w-0 divide-y divide-border border-y border-border">
          {rows.map((row, index) => {
            const { id, subjectId, note } = row;
            const title = row.title || subjectId;
            const position = positions.get(id);
            const evidenceId = `${labelId}-match-${index}`;
            return (
              <li key={id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <a
                    className="font-medium underline underline-offset-4"
                    aria-describedby={evidenceId}
                    href={subjectHref({ id: subjectId, label: title }, getLocale()).href}
                    referrerPolicy="no-referrer"
                  >
                    {title}
                  </a>
                  {position ? (
                    <span className="ms-2 text-sm text-muted-foreground">
                      {m.library_collection_position_on_page({ position })}
                    </span>
                  ) : null}
                  {note ? <p className="mt-2 border-s-2 ps-2 text-sm whitespace-pre-wrap">{note}</p> : null}
                  <p
                    id={evidenceId}
                    className={identity.showId(row) ? 'mt-1 text-xs leading-5 text-muted-foreground' : 'sr-only'}
                  >
                    {m.rwappdetails_occurrence({ id })}
                  </p>
                </div>
                {position && titles.has(subjectId) ? (
                  <Button
                    type="button"
                    className={actionClass}
                    variant="outline"
                    disabled={pending}
                    aria-describedby={evidenceId}
                    onClick={(event) => locate(id, event.currentTarget)}
                  >
                    {m.rwappdetails_find()}
                  </Button>
                ) : null}
                {!position || missing === id ? (
                  <p className="basis-full text-sm" role="status">
                    {m.library_collection_return_missing_occurrence()}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {result === null ? (
          <Button type="button" className={actionClass} disabled={pending} onClick={() => move([...path])}>
            {m.collection_discovery_retry()}
          </Button>
        ) : null}
        {path.length > 1 ? (
          <Button type="button" className={actionClass} variant="outline" disabled={pending} onClick={() => move([])}>
            {m.library_collections_first_page()}
          </Button>
        ) : null}
        {path.length ? (
          <Button
            type="button"
            className={actionClass}
            variant="outline"
            disabled={pending}
            onClick={() => move(path.slice(0, -1))}
          >
            {m.library_label_previous_page()}
          </Button>
        ) : null}
        {next ? (
          <Button
            type="button"
            className={actionClass}
            variant="outline"
            disabled={pending}
            onClick={() => move([...path, next])}
          >
            {m.library_next_page()}
          </Button>
        ) : null}
        <Button type="button" className={actionClass} variant="link" onClick={focusFilter}>
          {m.rwappdetails_filter()}
        </Button>
      </div>
    </section>
  );
}
