import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { EntityPicker, type EntityPickerSearch, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Menu } from '@rezics/ui/menu';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Link, useRouter } from '@tanstack/react-router';
import { editionReadingFragment } from '../books/reader/book-link';
import { HostedBookSubjectReaderLink } from '../books/reader/link';
import { subjectVisitReturnHref } from '../features/pages/subject-visit-navigation';
import { useMeetingPlan } from '../library/reading-plan';
import { CalendarDayField } from '../library/calendar-day-field';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { mapPicker } from '../search/picker-suggestions';
import { conditionEntityPicker } from '../search/condition-entity';
import { collectionSharedMemberAddress } from '../subject/collection-return';
import type { CommunityVisitApplication } from './contract/visit';
import {
  isRealmReadingScheduleHash,
  realmReadingMeetingAnchor,
  realmReadingReturn,
  realmReadingScheduleHeading,
} from './realm-reading-return';
import { ReadingAgendaPreview } from './reading-schedule-copy-preview';
import { useRealmEditorCheck, RealmEditorComparison } from './realm-management/editor-recovery';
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
import { RealmMembersLink } from './members/entry';
import { realmClubLabels } from './realm-club-labels';
import { guideAddress, guideFromLink, threadFromLink } from './realm-club-links';
import { CopyRealmLink } from './realm-community/discovery-reference';
import { pollDirectoryHref } from './realm-community/polls-address';
import { threadLocation } from '../threads/thread-href';

export function ReadingScheduleView({
  schedule,
  locale,
  currentHref,
  discussion,
  manage = false,
  polls = false,
}: {
  schedule: ReadingSchedule;
  locale: string;
  currentHref: string;
  discussion?: { realmId: string; current: () => boolean } | null;
  manage?: boolean;
  polls?: boolean;
}) {
  const router = useRouter({ warn: false });
  const lifetime = useRealmPageLifetime();
  const realmId = lifetime?.admission.realmId;
  const labels = realmClubLabels();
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
  if (schedule?.length === 0 && !missing && !manage) return null;
  const rows = schedule?.map(({ id, date, edition, reading, guide, pollThreadId, discussionThreadId }) => {
    const anchor = realmReadingMeetingAnchor(id);
    const meetingHref = realmReadingReturn(`${path}#${anchor}`, locale);
    const editionHref = edition
      ? subjectVisitReturnHref({ id: edition.id, label: edition.label ?? '' }, locale, `${path}#${anchor}`)
      : undefined;
    const title = edition
      ? edition.label || m.realm_reading_schedule_edition()
      : m.realm_reading_schedule_edition_unavailable();
    const guideHref =
      guide && collectionSharedMemberAddress(`/${locale}/collections/${guide.collectionId}`, guide.memberId);
    const threadHref = (threadId?: string) =>
      threadId && realmId
        ? threadLocation(
            locale,
            { id: threadId },
            undefined,
            undefined,
            undefined,
            `/${locale}/realms/${realmId}#${anchor}`,
          )
        : undefined;
    return {
      id,
      date,
      edition,
      reading,
      links: [
        { label: labels.guide, href: guideHref },
        { label: labels.discussion, href: threadHref(discussionThreadId) },
        { label: labels.vote, href: threadHref(pollThreadId) },
      ].filter(({ href }) => href),
      anchor,
      meetingHref,
      editionHref,
      title,
      day: format.format(new Date(date)),
    };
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
      {realmId && schedule && (
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          <Menu
            key={realmId}
            title={labels.invite}
            trigger={
              <Button type="button" variant="link" className="ui-control px-0">
                {labels.invite}
              </Button>
            }
            content={
              <div className="min-w-0 space-y-2 text-sm wrap-anywhere">
                <p className="max-w-prose text-muted-foreground">{labels.inviteHint}</p>
                <CopyRealmLink
                  href={`/${locale}/realms/${realmId}#${realmReadingScheduleHeading}`}
                  current={current}
                  label={labels.invite}
                />
              </div>
            }
          />
          {discussion?.realmId === realmId && (
            <Link
              className={buttonVariants({
                variant: 'outline',
                className: 'ui-control h-auto max-w-full py-2 whitespace-normal',
              })}
              to="/discussions/new/$placeId"
              params={{ placeId: realmId }}
              search={{ bookPoll: 'next' }}
              preload={false}
              onClick={guardDiscussion}
              onAuxClick={guardDiscussion}
              onContextMenu={guardDiscussion}
            >
              {labels.create}
            </Link>
          )}
          {polls && (
            <a
              className="ui-control inline-flex items-center text-sm text-primary underline"
              href={pollDirectoryHref(`/${locale}/realms/${realmId}`, { status: 'open' })}
              onClick={guard}
            >
              {m.realm_view_polls()}
            </a>
          )}
          {manage && (
            <>
              <Link
                className={buttonVariants({
                  variant: 'outline',
                  className: 'ui-control h-auto max-w-full py-2 whitespace-normal',
                })}
                to="/realms/$id/manage"
                params={{ id: realmId }}
                search={{ section: 'schedule', from: `/${locale}/realms/${realmId}#${realmReadingScheduleHeading}` }}
                preload={false}
                onClick={guard}
              >
                {schedule.length ? m.realm_reading_schedule_edit() : m.realm_reading_schedule_add()}
              </Link>
              <RealmMembersLink realmId={realmId} label={m.realm_members_heading()} />
            </>
          )}
        </div>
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
          {rows.map(({ id, date, edition, reading, links, anchor, meetingHref, editionHref, title, day }) => {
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
                  {links.length > 0 && (
                    <div className="flex flex-wrap gap-x-4 text-sm font-medium text-primary underline-offset-4">
                      {links.map(({ label, href }) => (
                        <a
                          key={label}
                          href={href}
                          className="ui-touch-target inline-flex min-h-10 items-center underline"
                          aria-describedby={reading ? `${anchor}-reading` : undefined}
                          onClick={guard}
                        >
                          {label}
                          <span className="sr-only">
                            {' '}
                            {day} · {title}
                          </span>
                        </a>
                      ))}
                    </div>
                  )}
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

const linkFields = ['guideLink', 'discussionLink', 'pollLink'] as const;
const emptyLinks = { guideLink: '', discussionLink: '', pollLink: '' };

type MeetingDraft = {
  id: string;
  date: string;
  reading: string;
  edition: EntityPickerSubject | null;
} & typeof emptyLinks;

function meetingDraft({
  id,
  date,
  edition,
  reading,
  guide,
  pollThreadId,
  discussionThreadId,
}: ReadingScheduleEntry): MeetingDraft {
  return {
    id,
    date,
    reading,
    guideLink: guide ? guideAddress(guide) : '',
    discussionLink: discussionThreadId ? `/threads/${discussionThreadId}` : '',
    pollLink: pollThreadId ? `/threads/${pollThreadId}` : '',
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
  conflict: m.realm_appearance_conflict,
  denied: m.realm_reading_schedule_denied,
  unavailable: m.realm_reading_schedule_unknown,
} satisfies Record<ReadingScheduleSave, () => string>;

type ScheduleEditorProps = {
  active: boolean;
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

function ScheduleForm({
  active,
  application,
  realmId,
  head: initialHead,
  schedule: initialSchedule,
}: ScheduleEditorProps) {
  const [{ head, schedule }, setBase] = useState({ head: initialHead, schedule: initialSchedule });
  const heading = useId();
  const lifetime = useRealmPageLifetime();
  const router = useRouter();
  const { subject, csrfToken } = application.session;
  const { locale } = application;
  const labels = realmClubLabels();
  const format = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }), [locale]);
  const plan = useMeetingPlan(realmId, subject, locale);
  const detailList = useMemo(() => new Intl.ListFormat(locale), [locale]);
  // Keep removed rows in position but exclude them from validation, dirty checks and delivery.
  const [rows, setRows] = useState(() => schedule.map(meetingDraft));
  const [removed, setRemoved] = useState<string[]>([]);
  const origin = typeof window === 'undefined' ? 'https://rezics.com' : window.location.origin;
  const savedById = new Map(schedule.map((meeting) => [meeting.id, meeting]));
  const entries = rows.map((row) => {
    const guide = guideFromLink(row.guideLink, origin);
    const discussionThreadId = threadFromLink(row.discussionLink, origin);
    const pollThreadId = threadFromLink(row.pollLink, origin);
    // Compare the saved destinations even if the organizer pasted a different URL for the same entry.
    const saved = savedById.get(row.id);
    const review: string[] = [];
    if (saved?.edition && row.edition && saved.edition.id !== row.edition.id) {
      if (saved.reading && validReadingAssignment(row.reading) && row.reading.trim() === saved.reading)
        review.push(m.realm_reading_schedule_review_assignment());
      if (guide && guide.collectionId === saved.guide?.collectionId && guide.memberId === saved.guide?.memberId)
        review.push(m.realm_reading_schedule_review_guide());
      if (discussionThreadId && discussionThreadId === saved.discussionThreadId)
        review.push(m.realm_reading_schedule_review_discussion());
      if (pollThreadId && pollThreadId === saved.pollThreadId) review.push(m.realm_reading_schedule_review_poll());
    }
    return {
      ...row,
      review,
      links: {
        ...(guide ? { guide } : {}),
        ...(discussionThreadId ? { discussionThreadId } : {}),
        ...(pollThreadId ? { pollThreadId } : {}),
      },
      references: { guideLink: guide?.memberId, discussionLink: discussionThreadId, pollLink: pollThreadId },
    };
  });
  const draft = entries.filter((row) => !removed.includes(row.id));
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

  const current = () => mounted.current && (lifetime?.current() ?? true);
  const recovery = useRealmEditorCheck('schedule', realmId, subject, active, current);
  const observed = recovery.observation;
  const latest = observed?.kind === 'schedule' ? observed : undefined;
  const denied = result === 'denied' || observed?.kind === 'denied';
  const locked = busy || result === 'conflict' || result === 'saved' || denied || result === 'unavailable';
  const ready = draft.every(
    (row) =>
      row.date &&
      row.edition &&
      validReadingAssignment(row.reading) &&
      linkFields.every((field) => !row[field].trim() || row.references[field]),
  );
  const differs = (schedule: ReadingScheduleEntry[]) =>
    draft.length !== schedule.length ||
    draft.some((row, index) => {
      const original = schedule[index] && meetingDraft(schedule[index]);
      return (
        !original ||
        original.id !== row.id ||
        original.date !== row.date ||
        original.edition?.id !== row.edition?.id ||
        original.reading !== row.reading ||
        linkFields.some((field) => row[field] !== original[field])
      );
    });
  const changed = differs(schedule);
  useAuthoringDeparture(
    changed && result !== 'saved' && !denied,
    !denied && (busy || result === 'unavailable'),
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

  function change(id: string, fields: Partial<Omit<MeetingDraft, 'id'>>) {
    if (!editable()) return;
    setRows((rows) => rows.map((row) => (row.id === id ? { ...row, ...fields } : row)));
    setResult(null);
  }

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

  function add(edition?: { id: string; label: string }) {
    if (!editable() || full) return;
    const id = crypto.randomUUID();
    if (rows.some((row) => row.id === id)) return;
    const entry = meetingDraft({
      id,
      date: '',
      reading: edition && plan ? plan.assignment : '',
      edition: edition ?? null,
    });
    setRows([...rows, entry]);
    announce(`${heading}-date-${id}`, m.rm_edit_added());
  }

  function repeat(edition: EntityPickerSubject, dates: string[]) {
    if (!editable() || !dates.length || draft.length + dates.length > maxReadingMeetings) return;
    const additions = dates.map((date) => ({
      id: crypto.randomUUID(),
      date,
      edition,
      reading: '',
      ...emptyLinks,
    }));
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
    if (!active || denied || writing.current || refreshing.current || !current() || !csrfToken || !subject) return;
    let command = pending.current;
    if (!command) {
      if (locked || !ready || !changed) return;
      command = {
        realmId,
        head,
        key: crypto.randomUUID(),
        subject,
        readingSchedule: draft.map(({ id, date, reading, edition, links }) => ({
          id,
          date,
          reading,
          editionId: edition!.id,
          ...links,
        })),
      };
      pending.current = command;
    }
    recovery.reset();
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
    if (outcome === 'conflict' || outcome === 'unavailable') recovery.check();
  }

  function resolve(keep: boolean) {
    if (!latest || !active || !current() || pending.current || writing.current || result !== 'conflict') return;
    setBase({ head: latest.head, schedule: latest.schedule });
    if (!keep) {
      setRows(latest.schedule.map(meetingDraft));
      setRemoved([]);
    }
    setResult(null);
    recovery.reset();
    document.getElementById(heading)?.focus();
  }

  if (denied) return <p role="alert">{m.access_denied()}</p>;

  return (
    <form aria-labelledby={heading} className="min-w-0 space-y-4" onSubmit={save}>
      <h2 id={heading} tabIndex={-1} className="font-semibold">
        {m.realm_reading_schedule_edit()}
      </h2>
      <p role="status" aria-atomic="true" className="sr-only">
        {notice && `${notice} ${draft.length}/${maxReadingMeetings}`}{' '}
        {full && !locked ? m.rm_edit_full({ limit: maxReadingMeetings }) : null}
      </p>
      {plan && !locked && (
        <section className="grid min-w-0 gap-2 border-s-2 border-primary/50 ps-3 text-sm">
          <h3 className="font-medium">{m.subject_compare_chapter_plan_club()}</h3>
          <p dir="auto" className="wrap-anywhere">
            {plan.assignment}
          </p>
          <div className="flex flex-wrap gap-2">
            {plan.editions.map((edition) => (
              <Button
                type="button"
                variant="outline"
                key={edition.id}
                className="ui-control h-auto max-w-full py-2 whitespace-normal"
                disabled={full}
                onClick={() => add(edition)}
              >
                <span className="wrap-anywhere">
                  {m.realm_reading_schedule_add()} · <bdi>{edition.label}</bdi>
                  {(!edition.label ||
                    plan.editions.some((other) => other.id !== edition.id && other.label === edition.label)) && (
                    <>
                      {' '}
                      · <bdi>{edition.id}</bdi>
                    </>
                  )}
                </span>
              </Button>
            ))}
          </div>
          {full && <p>{m.rm_edit_full({ limit: maxReadingMeetings })}</p>}
        </section>
      )}
      {rows.length > 0 && <p className="text-sm text-muted-foreground">{labels.audience}</p>}
      {entries.map(({ id, date, reading, edition, references, review, ...addresses }) =>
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
            {!edition && savedById.get(id)?.edition === null && (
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
            <p
              role="status"
              aria-atomic="true"
              className="border-s-2 border-primary/50 ps-3 text-sm text-pretty empty:sr-only sm:col-span-2"
            >
              {!locked && review.length > 0 && m.realm_reading_schedule_review({ details: detailList.format(review) })}
            </p>
            <ReadingAssignment
              id={`${heading}-reading-${id}`}
              value={reading}
              onChange={(reading) => change(id, { reading })}
            />
            {linkFields.map((field) => {
              const link = addresses[field];
              const reference = references[field];
              const invalid = link.trim() !== '' && !reference;
              const control = `${heading}-${field}-${id}`;
              return (
                <div
                  key={field}
                  className={`grid min-w-0 content-start gap-1.5 text-sm ${field === 'guideLink' ? 'sm:col-span-2' : ''}`}
                >
                  <label htmlFor={control}>{labels[field]}</label>
                  <Input
                    id={control}
                    value={link}
                    inputMode="url"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={8192}
                    aria-invalid={invalid}
                    aria-describedby={invalid ? `${control}-error` : undefined}
                    onChange={(event) => change(id, { [field]: event.currentTarget.value })}
                  />
                  {invalid && (
                    <span id={`${control}-error`} className="text-destructive">
                      {labels.invalid}
                    </span>
                  )}
                  {reference && (
                    <ResourceIdentifier
                      value={reference}
                      label={labels[field]}
                      locale={locale}
                      peers={draft.flatMap((entry) => entry.references[field] ?? [])}
                    />
                  )}
                </div>
              );
            })}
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
        <RealmEditorComparison
          state={observed}
          check={recovery.check}
          matches={!!latest && !differs(latest.schedule)}
          resolve={result === 'conflict' ? resolve : undefined}
        >
          {latest && (
            <ol className="space-y-2">
              {latest.schedule.length === 0 && <li>{m.realm_reading_schedule_meeting()} · 0</li>}
              {latest.schedule.map(meetingDraft).map(({ id, date, edition, reading, ...links }) => (
                <li key={id}>
                  <time dateTime={date}>{format.format(new Date(date + 'T12:00:00Z'))}</time> ·{' '}
                  <bdi>{edition?.title ?? m.realm_reading_schedule_edition_unavailable()}</bdi>
                  {edition && <ResourceIdentifier value={edition.id} />}
                  {reading && <p className="whitespace-pre-wrap">{reading}</p>}
                  {linkFields.map((field) =>
                    links[field] ? (
                      <p key={field}>
                        <bdi>{links[field]}</bdi>
                      </p>
                    ) : null,
                  )}
                </li>
              ))}
            </ol>
          )}
        </RealmEditorComparison>
        {result === 'saved' && readback === 'failed' ? (
          <Button className="ui-control" type="button" variant="outline" onClick={() => void refresh()}>
            {m.realm_reading_schedule_reload()}
          </Button>
        ) : (
          result !== 'conflict' &&
          result !== 'saved' && (
            <>
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={locked || full}
                onClick={() => add()}
              >
                {m.realm_reading_schedule_add()}
              </Button>
              <Button
                className="ui-control"
                type="submit"
                disabled={
                  busy || !csrfToken || !subject || (result !== 'unavailable' && (locked || !changed || !ready))
                }
              >
                {result === 'unavailable' ? m.realm_reading_schedule_retry() : m.realm_reading_schedule_save()}
              </Button>
            </>
          )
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
