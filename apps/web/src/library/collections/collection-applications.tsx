import { lookupSubjectPreviews } from '../../subject/preview-lookup';
import { identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { TagsIcon } from 'lucide-react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { subjectHref } from '../../subject/subject-href';
import { searchSubjectChoices } from '../../subject/choice-search';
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
  context,
  finalFocus,
}: {
  context: string;
  finalFocus: () => HTMLButtonElement | false;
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
    const controller = new AbortController();
    active.current = true;
    void readSubjectApplications({ data: targetRef.current }).then(
      (result) => {
        if (!current || !admission.current()) return;
        setIds(result);
        setFailed(result === null);
        if (result?.length)
          void lookupSubjectPreviews(result, controller.signal)
            .then((previews) => {
              if (!current || !admission.current()) return;
              setLabels((previous) => ({
                ...previous,
                ...Object.fromEntries(
                  result.flatMap((id) => {
                    const item = previews.get(id);
                    return item?.id === id ? [[id, item.title]] : [];
                  }),
                ),
              }));
            })
            .catch(() => {});
      },
      () => {
        if (current && admission.current()) setFailed(true);
      },
    );
    return () => {
      current = false;
      controller.abort();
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
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy && !attempt) onClose();
      }}
    >
      <DialogContent
        finalFocus={finalFocus}
        showCloseButton={!busy && !attempt}
        className="max-h-[85dvh] min-w-0 gap-3 overflow-y-auto wrap-anywhere"
      >
        <DialogTitle className="pe-8">{m.collection_applications()}</DialogTitle>
        <DialogDescription>{context}</DialogDescription>
        {ids?.length ? (
          <ul className="grid min-w-0 gap-2">
            {ids.map((id) => (
              <li key={id} className="flex min-w-0 flex-wrap items-center gap-2">
                <a
                  className="wrap-anywhere underline"
                  href={subjectHref({ id, label: labels[id] ?? '' }, getLocale()).href}
                >
                  {labels[id] || m.subject_value_unlabelled()}
                </a>
                {!labels[id] || ids.some((other) => other !== id && labels[other] === labels[id]) ? (
                  <ResourceIdentifier value={id} peers={ids} />
                ) : null}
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
          search={searchSubjectChoices}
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
      </DialogContent>
    </Dialog>
  );
}

type AppliedPage = Awaited<ReturnType<typeof readCollectionAppliedMembers>>;
type MemberVisit = { controls: HTMLElement; opener: HTMLButtonElement };
const actionClass = 'ui-control';

type FilterProps = {
  compact?: boolean;
  collectionId: string;
  titles: ReadonlyMap<string, string>;
  positions: ReadonlyMap<string, number>;
};

export function CollectionApplicationFilter(props: FilterProps) {
  return <ApplicationFilter key={props.collectionId} {...props} />;
}

function ApplicationFilter({ collectionId, titles, positions, compact }: FilterProps) {
  const filter = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [value, setValue] = useState<EntityPickerSubject[]>([]);
  const [visit, setVisit] = useState<MemberVisit>();
  const selected = value[0];
  const [picking, setPicking] = useState(false);
  function focusFilter() {
    setPicking(true);
  }
  return (
    <div
      ref={filter}
      className={selected && compact ? 'order-last grid min-w-0 basis-full gap-3' : 'grid min-w-0 gap-3'}
    >
      {!selected ? (
        <Button
          type="button"
          variant="outline"
          className={compact ? 'ui-touch-target justify-self-start' : 'ui-control justify-self-start'}
          size={compact ? 'icon' : 'default'}
          aria-label={m.collection_application_filter()}
          title={m.collection_application_filter()}
          ref={trigger}
          aria-haspopup="dialog"
          aria-expanded={picking}
          onClick={focusFilter}
        >
          {compact ? <TagsIcon aria-hidden="true" /> : m.collection_application_filter()}
        </Button>
      ) : null}
      <ResponsiveDialog
        open={picking}
        title={m.collection_application_filter()}
        description={m.library_collection_find_subject()}
        closeLabel={m.library_collection_cancel()}
        onOpenChange={setPicking}
        finalFocus={() =>
          trigger.current ?? filter.current?.querySelector<HTMLElement>('[data-application-matches]') ?? false
        }
      >
        <EntityPicker
          label={m.library_collection_find_subject()}
          placeholder={m.library_collection_find_subject()}
          search={searchSubjectChoices}
          preserveSelectionOnSearch
          value={value}
          onValueChange={(next) => {
            setVisit(undefined);
            setValue(next);
            if (next.length) {
              setPicking(false);
            }
          }}
          src={coverSrc}
        />
      </ResponsiveDialog>
      {selected ? (
        <CollectionApplicationResults
          key={selected.id}
          collectionId={collectionId}
          selected={selected}
          positions={positions}
          titles={titles}
          onVisit={setVisit}
          focusFilter={focusFilter}
          clear={() => {
            setVisit(undefined);
            setValue([]);
            requestAnimationFrame(() => trigger.current?.focus());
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
    </div>
  );
}

function CollectionApplicationResults({
  collectionId,
  selected,
  positions,
  titles,
  onVisit,
  focusFilter,
  clear,
}: {
  collectionId: string;
  selected: EntityPickerSubject;
  titles: ReadonlyMap<string, string>;
  positions: ReadonlyMap<string, number>;
  onVisit: (visit: MemberVisit | undefined) => void;
  focusFilter: () => void;
  clear: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const labelId = useId();
  const factsId = useId();
  const statusId = useId();
  const [path, setPath] = useState<string[]>([]);
  const [settled, setSettled] = useState<{ path: string[]; result: AppliedPage }>();
  const [missing, setMissing] = useState<string>();
  const appliedSubjectId = selected.id;
  // Retain the last admitted rows under their own page number only while this filter is reading.
  const pending = settled?.path !== path;
  const result = settled?.result;
  const displayed = settled?.path ?? path;
  const page = displayed.length + 1;
  useLoadingFeedback(pending);
  useEffect(() => {
    const controller = new AbortController();
    const cursor = path.at(-1);
    const settle = (result: AppliedPage) => {
      if (controller.signal.aborted) return;
      setSettled({ path, result });
    };
    void readCollectionAppliedMembers({
      data: { collectionId, appliedSubjectId, ...(cursor ? { cursor } : {}) },
      signal: controller.signal,
    }).then(settle, () => settle(null));
    return () => controller.abort();
  }, [collectionId, appliedSubjectId, path]);

  function move(nextPath: string[]) {
    if (pending) return;
    onVisit(undefined);
    setMissing(undefined);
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
  const rows = (result?.members ?? []).map((member) => ({
    ...member,
    title: titles.get(member.subjectId) || m.subject_value_unlabelled(),
  }));
  const peers = identityPeers(
    rows,
    (row) => row.id,
    (row) => [row.title, row.note, positions.get(row.id)],
  );
  return (
    <section aria-labelledby={labelId} className="grid min-w-0 gap-3 wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-auto">
          <h3
            data-application-matches
            id={labelId}
            ref={heading}
            tabIndex={-1}
            aria-describedby={factsId}
            className="scroll-mt-24 font-semibold"
          >
            {m.rwappdetails_matches({ title: selected.title })}
          </h3>
          <p id={factsId} className="text-sm text-muted-foreground">
            {[selected.typeLabel, selected.year].filter((part) => part != null && part !== '').join(' · ')}
          </p>
        </div>
        <Button type="button" className={actionClass} variant="outline" onClick={clear}>
          {m.collection_workbench_clear_selection()}
        </Button>
      </div>
      {result === null && !pending ? (
        <p id={statusId} role="alert" aria-describedby={`${labelId} ${factsId}`}>
          {m.collection_application_page_failed({ page })}
        </p>
      ) : (
        <div id={statusId} role="status" className="grid gap-1 text-sm empty:hidden">
          {pending && (
            <p>
              {m.library_bangumi_label_loading()} · {m.collection_application_page({ page: path.length + 1 })}
            </p>
          )}
          {result && (next || displayed.length > 0) ? (
            <p className="text-muted-foreground">{m.collection_application_page({ page })}</p>
          ) : null}
          {result && !rows.length && (
            <p>{next || displayed.length ? m.rwappdetails_sparse() : m.collection_application_empty()}</p>
          )}
        </div>
      )}
      {rows.length ? (
        <ul aria-busy={pending} className="grid min-w-0 divide-y divide-border border-y border-border">
          {rows.map((row, index) => {
            const { id, subjectId, note } = row;
            const title = row.title;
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
                  <span id={evidenceId} className="text-sm text-muted-foreground">
                    {position ? (
                      <span className="ms-2">{m.library_collection_position_on_page({ position })}</span>
                    ) : null}
                    {peers.has(id) || title === m.subject_value_unlabelled() ? (
                      <>
                        {' '}
                        <ResourceIdentifier value={id} peers={peers.get(id)} />
                      </>
                    ) : null}
                    {note ? <span className="mt-2 block border-s-2 ps-2 whitespace-pre-wrap">{note}</span> : null}
                  </span>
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
      <div
        role="group"
        aria-labelledby={labelId}
        aria-describedby={`${factsId} ${statusId}`}
        className="flex flex-wrap items-center gap-2"
      >
        {result === null ? (
          <Button
            type="button"
            className={actionClass}
            disabled={pending}
            aria-describedby={`${labelId} ${factsId}`}
            onClick={() => move([...path])}
          >
            {m.collection_application_retry({ page })}
          </Button>
        ) : null}
        {displayed.length > 1 ? (
          <Button type="button" className={actionClass} variant="outline" disabled={pending} onClick={() => move([])}>
            {m.collection_application_first()}
          </Button>
        ) : null}
        {displayed.length ? (
          <Button
            type="button"
            className={actionClass}
            variant="outline"
            disabled={pending}
            onClick={() => move(displayed.slice(0, -1))}
          >
            {m.collection_application_previous()}
          </Button>
        ) : null}
        {next ? (
          <Button
            type="button"
            className={actionClass}
            variant="outline"
            disabled={pending}
            onClick={() => move([...displayed, next])}
          >
            {m.collection_application_next()}
          </Button>
        ) : null}
        <Button type="button" className={actionClass} variant="link" onClick={focusFilter}>
          {m.rwappdetails_filter()}
        </Button>
      </div>
    </section>
  );
}
