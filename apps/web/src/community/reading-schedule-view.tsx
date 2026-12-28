import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { EntityPicker, type EntityPickerSearch, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Link, useRouter } from '@tanstack/react-router';
import { editionReadingFragment } from '../books/reader/book-link';
import { HostedBookSubjectReaderLink } from '../books/reader/link';
import { subjectVisitReturnHref } from '../features/pages/subject-visit-navigation';
import { CalendarDayField } from '../library/calendar-day-field';
import { m } from '../paraglide/messages.js';
import { mapPicker } from '../search/picker-suggestions';
import { conditionEntityPicker } from '../search/condition-entity';
import type { CommunityVisitApplication } from './contract/visit';
import {
  isRealmReadingScheduleHash,
  realmReadingMeetingAnchor,
  realmReadingReturn,
  realmReadingScheduleHeading,
} from './realm-reading-return';
import { ReadingAgendaPreview } from './reading-schedule-copy-preview';
import { RepeatMeetings } from './reading-schedule-repeat';
import { saveRealmReadingSchedule } from './reading-schedule-action';
import {
  maxReadingAssignment,
  maxReadingMeetings,
  validReadingAssignment,
  type ReadingSchedule,
  type ReadingScheduleCommand,
  type ReadingScheduleEntry,
  type ReadingScheduleSave,
} from './reading-schedule';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { useRealmPageLifetime } from './realm-page-lifetime';

export function ReadingScheduleView({
  schedule,
  locale,
  currentHref,
  discussion,
}: {
  schedule: ReadingSchedule;
  locale: string;
  currentHref: string;
  discussion?: { realmId: string; current: () => boolean } | null;
}) {
  const router = useRouter({ warn: false });
  const lifetime = useRealmPageLifetime();
  const heading = useRef<HTMLHeadingElement>(null);
  const meeting = useRef<HTMLLIElement>(null);
  const path = currentHref.split(/[?#]/u, 1)[0];
  const preview = useRef<HTMLTextAreaElement>(null);
  const owner = useMemo(() => Symbol(), [schedule, lifetime, locale, path]);
  const [selection, setSelection] = useState<{ owner: symbol; ids: string[] }>({ owner, ids: [] });
  // Never carry selected IDs into a replacement schedule, even when the meetings have the same IDs.
  if (selection.owner !== owner) setSelection({ owner, ids: [] });
  const included = selection.owner === owner ? selection.ids : [];
  const current = () => lifetime?.current() ?? true;
  const hash = realmReadingReturn(currentHref, locale)?.split('#')[1];
  const selected = schedule?.find(({ id }) => realmReadingMeetingAnchor(id) === hash)?.id;
  useEffect(() => {
    if (!hash || !isRealmReadingScheduleHash(`#${hash}`)) return;
    const target = selected ? meeting.current : heading.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  }, [hash, selected]);

  function guard(event: MouseEvent<HTMLAnchorElement>) {
    if (lifetime && !lifetime.current()) event.preventDefault();
  }

  function guardDiscussion(event: MouseEvent<HTMLAnchorElement>) {
    if (discussion?.current() && lifetime?.current() && lifetime.admission.realmId === discussion.realmId) return;
    event.preventDefault();
    event.stopPropagation();
  }

  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });
  const dates = schedule?.map(({ date }) => date).sort();
  const first = dates?.at(0);
  const last = dates?.at(-1);
  const missing = schedule !== null && hash?.startsWith(`${realmReadingScheduleHeading}-`) && !selected;
  if (schedule?.length === 0 && !missing) return null;
  const rows = schedule?.map(({ id, date, edition, reading }) => {
    const anchor = realmReadingMeetingAnchor(id);
    const meetingHref = realmReadingReturn(`${path}#${anchor}`, locale);
    const editionHref = edition
      ? subjectVisitReturnHref({ id: edition.id, label: edition.label ?? '' }, locale, `${path}#${anchor}`)
      : undefined;
    const title = edition
      ? edition.label || m.realm_reading_schedule_edition()
      : m.realm_reading_schedule_edition_unavailable();
    return { id, date, edition, reading, anchor, meetingHref, editionHref, title, day: format.format(new Date(date)) };
  });
  const agenda = rows?.flatMap(({ id, day, title, reading, meetingHref }) => {
    if (!included.includes(id) || !meetingHref) return [];
    const link = new URL(meetingHref, window.location.origin).href;
    return [[day, title, reading, link].filter(Boolean).join('\n')];
  });
  return (
    <section aria-labelledby={realmReadingScheduleHeading} className="min-w-0 space-y-3">
      <h2
        ref={heading}
        id={realmReadingScheduleHeading}
        tabIndex={-1}
        className="scroll-mt-24 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        {m.realm_reading_schedule_heading()}
      </h2>
      {first && last && first !== last && (
        <p className="text-sm text-muted-foreground">{format.formatRange(new Date(first), new Date(last))}</p>
      )}
      {missing && (
        <p role="status">
          {schedule?.length ? m.realm_reading_schedule_missing() : m.realm_reading_schedule_last_meeting_removed()}
        </p>
      )}
      {schedule === null ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.realm_reading_schedule_unavailable()}
        </p>
      ) : rows?.length ? (
        <ul className="divide-y">
          {rows.map(({ id, date, edition, reading, anchor, meetingHref, editionHref, title, day }) => {
            const checked = included.includes(id);
            return (
              <li
                key={id}
                id={anchor}
                ref={id === selected ? meeting : undefined}
                tabIndex={-1}
                className="grid min-w-0 scroll-mt-24 gap-x-4 gap-y-1 py-3 focus-visible:outline-2 focus-visible:outline-ring sm:grid-cols-[11rem_1fr]"
              >
                <div className="flex flex-col items-start gap-1 text-sm font-medium">
                  {id === selected && <span className="text-primary">{m.realm_reading_schedule_selected()}</span>}
                  <a
                    href={meetingHref}
                    aria-current={id === selected ? 'location' : undefined}
                    aria-describedby={`${anchor}-assignment`}
                    className="ui-touch-target inline-flex min-h-10 items-center underline underline-offset-4"
                    onAuxClick={guard}
                    onContextMenu={guard}
                    onClick={(event) => {
                      guard(event);
                      if (!router || !meetingHref || event.defaultPrevented || event.button) return;
                      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
                      event.preventDefault();
                      void router.navigate({ href: meetingHref });
                    }}
                  >
                    <time dateTime={date}>{day}</time>
                  </a>
                  {meetingHref && (
                    <label className="flex min-h-10 cursor-pointer items-center gap-2 pointer-coarse:min-h-11">
                      <Checkbox
                        checked={checked}
                        aria-describedby={anchor + '-assignment'}
                        onCheckedChange={(value) => {
                          if (!current()) return;
                          setSelection({
                            owner,
                            ids: value ? [...included, id] : included.filter((key) => key !== id),
                          });
                        }}
                      />
                      <span>
                        {m.realm_reading_schedule_include()}
                        <span className="sr-only"> {day}</span>
                      </span>
                    </label>
                  )}
                  {checked && (
                    <Button
                      type="button"
                      variant="link"
                      className="ui-control px-0"
                      onClick={() => {
                        if (current()) preview.current?.focus();
                      }}
                    >
                      {m.rw_knowledge_preview()}
                    </Button>
                  )}
                </div>
                <div className="grid min-w-0 justify-items-start gap-1 wrap-anywhere">
                  <div id={`${anchor}-assignment`} className="grid min-w-0 justify-items-start gap-1">
                    {edition && editionHref ? (
                      <a className="font-medium text-primary underline underline-offset-4" href={editionHref}>
                        {title}
                      </a>
                    ) : (
                      <span className="text-sm text-muted-foreground">{title}</span>
                    )}
                    {reading ? (
                      <p id={`${anchor}-reading`} className="whitespace-pre-wrap text-sm text-muted-foreground">
                        {reading}
                      </p>
                    ) : null}
                  </div>
                  {meetingHref && discussion && lifetime?.admission.realmId === discussion.realmId && (
                    <Link
                      to="/discussions/new/$placeId"
                      params={{ placeId: discussion.realmId }}
                      search={{ meeting: id }}
                      preload={false}
                      aria-describedby={reading ? `${anchor}-reading` : undefined}
                      className="ui-touch-target inline-flex min-h-10 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
                      onClick={guardDiscussion}
                      onAuxClick={guardDiscussion}
                      onContextMenu={guardDiscussion}
                    >
                      {m.gapmeeting_discuss()}
                      <span className="sr-only">
                        {' '}
                        {day} · {title}
                      </span>
                    </Link>
                  )}
                  {edition && editionHref ? (
                    <HostedBookSubjectReaderLink
                      subjectId={edition.id}
                      locale={locale}
                      workReturn={editionHref + editionReadingFragment}
                    />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      {agenda?.length ? (
        <ReadingAgendaPreview
          key={included.join(',')}
          preview={preview}
          meetings={rows?.filter(({ id, meetingHref }) => meetingHref && included.includes(id))}
          text={agenda.join('\n\n')}
          current={current}
          clear={() => {
            setSelection({ owner, ids: [] });
            heading.current?.focus();
          }}
        />
      ) : null}
    </section>
  );
}

type MeetingDraft = {
  id: string;
  date: string;
  reading: string;
  edition: EntityPickerSubject | null;
};

function meetingDraft({ id, date, edition, reading }: ReadingScheduleEntry): MeetingDraft {
  return {
    id,
    date,
    reading,
    edition: edition
      ? {
          id: edition.id,
          title: edition.label || m.realm_reading_schedule_edition(),
          types: ['bf:Instance'],
          typeLabel: '',
          cover: null,
        }
      : null,
  };
}

const feedback = {
  saved: m.realm_reading_schedule_saved,
  invalid: m.realm_reading_schedule_invalid,
  conflict: m.realm_reading_schedule_conflict,
  denied: m.realm_reading_schedule_denied,
  unavailable: m.realm_reading_schedule_unknown,
} satisfies Record<ReadingScheduleSave, () => string>;

type ScheduleEditorProps = {
  application: CommunityVisitApplication;
  realmId: string;
  head: string;
  schedule: ReadingScheduleEntry[];
};

export function ReadingScheduleEditor(props: ScheduleEditorProps) {
  const lifetime = useRealmPageLifetime();
  const owner = [lifetime?.scopeKey, props.realmId, props.head, props.application.session.subject];
  return <ScheduleForm key={JSON.stringify(owner)} {...props} />;
}

function ScheduleForm({ application, realmId, head, schedule }: ScheduleEditorProps) {
  const heading = useId();
  const lifetime = useRealmPageLifetime();
  const router = useRouter();
  const { subject, csrfToken } = application.session;
  const { locale } = application;
  const format = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }), [locale]);
  // Keep removed rows in position but exclude them from validation, dirty checks and delivery.
  const [rows, setRows] = useState(() => schedule.map(meetingDraft));
  const [removed, setRemoved] = useState<string[]>([]);
  const draft = rows.filter((row) => !removed.includes(row.id));
  const full = draft.length >= maxReadingMeetings;
  const [notice, setNotice] = useState('');
  const focusTarget = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReadingScheduleSave | null>(null);
  const mounted = useRef(false);
  const writing = useRef(false);
  const refreshing = useRef(false);
  const [readback, setReadback] = useState<'idle' | 'loading' | 'failed'>('idle');
  const pending = useRef<ReadingScheduleCommand | null>(null);
  const search = useMemo<EntityPickerSearch>(
    () =>
      mapPicker(conditionEntityPicker(['bf:Instance'], { locale, available: true }), (items) =>
        items.filter((item) => item.types[0] === 'bf:Instance'),
      ),
    [locale],
  );

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const locked = busy || result === 'conflict' || result === 'saved' || result === 'denied' || result === 'unavailable';
  const ready = draft.every(({ date, edition, reading }) => date && edition && validReadingAssignment(reading));
  const changed =
    draft.length !== schedule.length ||
    draft.some(({ id, date, edition, reading }, index) => {
      const original = schedule[index];
      return (
        !original ||
        original.id !== id ||
        original.date !== date ||
        original.edition?.id !== edition?.id ||
        original.reading !== reading
      );
    });
  useAuthoringDeparture(
    changed && result !== 'saved' && result !== 'denied',
    busy || result === 'unavailable',
    JSON.stringify([realmId, head, subject]),
    undefined,
    () => {
      mounted.current = false;
    },
    undefined,
    {
      title: m.rw_realm_leave_schedule(),
      unsaved: m.realm_setup_leave_unsaved(),
      pending: m.rw_realm_pending_schedule(),
    },
  );

  function change(id: string, fields: Partial<Pick<MeetingDraft, 'date' | 'reading' | 'edition'>>) {
    if (!editable()) return;
    setRows((rows) => rows.map((row) => (row.id === id ? { ...row, ...fields } : row)));
    setResult(null);
  }

  const current = () => mounted.current && (lifetime?.current() ?? true);

  const editable = () => current() && !locked && !writing.current && !pending.current && !refreshing.current;

  useEffect(() => {
    const target = focusTarget.current;
    focusTarget.current = null;
    if (!target || !mounted.current || (lifetime && !lifetime.current())) return;
    const control = document.getElementById(target);
    control?.focus({ preventScroll: true });
    control?.scrollIntoView({ block: 'center' });
  }, [rows, removed, lifetime]);

  function announce(target: string, message: string) {
    focusTarget.current = target;
    setNotice(message);
    setResult(null);
  }

  function add() {
    if (!editable() || full) return;
    const id = crypto.randomUUID();
    if (rows.some((row) => row.id === id)) return;
    setRows([...rows, { id, date: '', reading: '', edition: null }]);
    announce(`${heading}-date-${id}`, m.rm_edit_added());
  }

  function repeat(edition: EntityPickerSubject, dates: string[]) {
    if (!editable() || !dates.length || draft.length + dates.length > maxReadingMeetings) return;
    const additions = dates.map((date) => ({ id: crypto.randomUUID(), date, edition, reading: '' }));
    const next = [...rows, ...additions];
    if (new Set(next.map((row) => row.id)).size !== next.length) return;
    setRows(next);
    announce(`${heading}-reading-${additions[0]!.id}`, m.rm_edit_repeat_added({ count: additions.length }));
  }

  function remove(id: string) {
    if (!editable() || !draft.some((row) => row.id === id)) return;
    // Bound recovery even when the same slot is repeatedly filled and cleared.
    const recent = [...removed, id].slice(-maxReadingMeetings);
    setRows(rows.filter((row) => !removed.includes(row.id) || recent.includes(row.id)));
    setRemoved(recent);
    announce(`${heading}-undo-${id}`, m.rm_edit_removed());
  }

  function undo(id: string) {
    if (!editable() || full || !removed.includes(id)) return;
    setRemoved(removed.filter((key) => key !== id));
    announce(`${heading}-date-${id}`, m.rm_edit_restored());
  }

  async function refresh() {
    if (refreshing.current || writing.current || pending.current || !current()) return;
    refreshing.current = true;
    setReadback('loading');
    try {
      // The management loader already forces a fresh admitted read, including any named Realm redirect.
      const ownsRead = (data: unknown) =>
        !!data && typeof data === 'object' && 'admission' in data && data.admission === lifetime?.admission;
      const previous = router.state.matches.find(
        (match) => match.routeId === '/realms/$id_/manage' && ownsRead(match.loaderData),
      );
      if (previous) {
        await router.invalidate({ sync: true, filter: (match) => match.id === previous.id });
        if (!current()) return;
        // A resolved invalidation can leave the original loader data in place.
        const next = router.state.matches.find((match) => match.id === previous.id);
        if (next?.status === 'success' && next.loaderData && !ownsRead(next.loaderData)) return;
      }
    } catch {
      // Keep the write outcome and the draft while this visit still owns the editor.
    } finally {
      refreshing.current = false;
    }
    if (current()) setReadback('failed');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (writing.current || refreshing.current || !current() || !csrfToken || !subject) return;
    let command = pending.current;
    if (!command) {
      if (locked || !ready || !changed) return;
      command = {
        realmId,
        head,
        key: crypto.randomUUID(),
        subject,
        readingSchedule: draft.map(({ id, date, reading, edition }) => ({ id, date, reading, editionId: edition!.id })),
      };
      pending.current = command;
    }
    setNotice('');
    writing.current = true;
    setBusy(true);
    let outcome: ReadingScheduleSave = 'unavailable';
    try {
      outcome = await saveRealmReadingSchedule({ data: command, headers: { 'X-CSRF-Token': csrfToken } });
    } catch {
      // A retry repeats the original command key and body.
    } finally {
      writing.current = false;
    }
    if (!current()) return;
    if (outcome !== 'unavailable') pending.current = null;
    // A rejected edit can still be corrected, including after a retry of an uncertain save.
    if (outcome === 'saved' || outcome === 'denied' || outcome === 'conflict') {
      setRows(draft);
      setRemoved([]);
    }
    setBusy(false);
    setResult(outcome);
    if (outcome === 'saved') void refresh();
  }

  return (
    <form aria-labelledby={heading} className="min-w-0 space-y-4" onSubmit={save}>
      <h2 id={heading} className="font-semibold">
        {m.realm_reading_schedule_edit()}
      </h2>
      <p role="status" aria-atomic="true" className="sr-only">
        {notice && `${notice} ${draft.length}/${maxReadingMeetings}`}{' '}
        {full && !locked ? m.rm_edit_full({ limit: maxReadingMeetings }) : null}
      </p>
      {rows.map(({ id, date, reading, edition }) =>
        removed.includes(id) ? (
          <div key={id} className="flex flex-wrap items-center gap-2 border-t py-3 text-sm">
            <span id={`${heading}-removed-${id}`} className="min-w-0 wrap-anywhere">
              {m.rm_edit_removed()} {date && <time dateTime={date}>{format.format(new Date(date))}</time>}{' '}
              {edition?.title || m.realm_reading_schedule_meeting()}
              {reading && <span className="block whitespace-pre-wrap">{reading}</span>}
            </span>
            <Button
              id={`${heading}-undo-${id}`}
              type="button"
              variant="outline"
              className="ui-control"
              aria-describedby={`${heading}-removed-${id}`}
              disabled={locked || full}
              onClick={() => undo(id)}
            >
              {m.rm_edit_undo()}
            </Button>
            {full && <span>{m.rm_edit_full({ limit: maxReadingMeetings })}</span>}
          </div>
        ) : (
          <fieldset
            key={id}
            className="grid min-w-0 gap-3 border-t border-border py-3 sm:grid-cols-2"
            disabled={locked}
          >
            <legend className="max-w-full pe-2 text-sm font-medium wrap-anywhere">
              {edition?.title || m.realm_reading_schedule_meeting()}
            </legend>
            {!edition && schedule.some((entry) => entry.id === id && !entry.edition) && (
              <p className="text-sm sm:col-span-2">{m.realm_reading_schedule_edition_unavailable()}</p>
            )}
            {date && (
              <time id={`${heading}-day-${id}`} dateTime={date} className="sr-only">
                {format.format(new Date(date))}
              </time>
            )}
            <CalendarDayField
              describedBy={date ? `${heading}-day-${id}` : undefined}
              id={`${heading}-date-${id}`}
              label={m.realm_reading_schedule_date()}
              value={date}
              disabled={locked}
              required
              onChange={(value) => change(id, { date: value })}
            />
            <EntityPicker
              label={m.realm_reading_schedule_choose()}
              search={search}
              src={application.coverSrc}
              value={edition ? [edition] : []}
              preserveSelectionOnSearch
              disabled={locked}
              onValueChange={(items) => change(id, { edition: items[0] ?? null })}
            />
            <ReadingAssignment
              id={`${heading}-reading-${id}`}
              value={reading}
              onChange={(reading) => change(id, { reading })}
            />
            {!locked && !full && date && edition && (
              <RepeatMeetings
                key={date + edition.id}
                locale={locale}
                date={date}
                editionId={edition.id}
                rows={rows}
                remaining={maxReadingMeetings - draft.length}
                onAdd={(dates) => repeat(edition, dates)}
              />
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ui-control-sm justify-self-start"
              onClick={() => remove(id)}
            >
              {m.realm_reading_schedule_remove()}
            </Button>
          </fieldset>
        ),
      )}
      {full && !locked && <p className="text-sm">{m.rm_edit_full({ limit: maxReadingMeetings })}</p>}
      {result ? (
        <p role="status" className="text-sm">
          {feedback[result]()}
          {readback === 'loading' ? ` ${m.rm_calendar_loading()}` : null}
          {readback === 'failed' ? ` ${m.rm_calendar_failed()}` : null}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {result === 'conflict' || result === 'saved' ? (
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={readback === 'loading'}
            onClick={() => void refresh()}
          >
            {result === 'conflict' ? m.rm_calendar_discard_reload() : m.realm_reading_schedule_reload()}
          </Button>
        ) : (
          <>
            <Button type="button" variant="outline" className="ui-control" disabled={locked || full} onClick={add}>
              {m.realm_reading_schedule_add()}
            </Button>
            <Button
              className="ui-control"
              type="submit"
              disabled={busy || !csrfToken || !subject || (result !== 'unavailable' && (locked || !changed || !ready))}
            >
              {result === 'unavailable' ? m.realm_reading_schedule_retry() : m.realm_reading_schedule_save()}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

function ReadingAssignment({ id, value, onChange }: { id: string; value: string; onChange: (text: string) => void }) {
  const invalid = !validReadingAssignment(value);
  return (
    <div className="grid min-w-0 gap-1.5 text-sm sm:col-span-2">
      <label htmlFor={id}>{m.realm_reading_schedule_reading()}</label>
      <Textarea
        id={id}
        className="max-h-56"
        value={value}
        aria-invalid={invalid}
        aria-describedby={invalid ? id + '-issue' : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {invalid && (
        <p id={id + '-issue'} role="alert" className="text-destructive">
          {value.includes('\0')
            ? m.library_collection_text_input_nul()
            : m.realm_reading_schedule_shorten({ limit: maxReadingAssignment })}
        </p>
      )}
    </div>
  );
}
