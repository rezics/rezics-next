import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { DiscussionMeeting } from './reading-schedule';
import { calendarSelection, downloadAgenda, type AgendaMeeting } from './reading-schedule-copy-calendar';
import { useRealmPageLifetime } from './realm-page-lifetime';

type Props = {
  meetings?: readonly AgendaMeeting[] | undefined;
  text: string;
  preview: RefObject<HTMLTextAreaElement | null>;
  current: () => boolean;
  clear: () => void;
};

export function ReadingAgendaPreview({ text, meetings, preview, current, clear }: Props) {
  const lifetime = useRealmPageLifetime();
  const calendar =
    lifetime?.admission.credentialMode === 'session'
      ? calendarSelection(lifetime.admission.realmId, meetings)
      : undefined;
  const [downloadFailed, setDownloadFailed] = useState(false);

  function download() {
    if (!calendar || !preview.current || !current() || !lifetime?.current()) return;
    setDownloadFailed(false);
    try {
      downloadAgenda(calendar);
    } catch {
      setDownloadFailed(true);
    }
  }

  return (
    <ReadingTextPreview text={text} preview={preview} current={current} label={m.realm_reading_schedule_agenda()}>
      {calendar && (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-10 max-w-full py-2 whitespace-normal pointer-coarse:min-h-11"
          onClick={download}
        >
          {m.realm_reading_schedule_calendar()}
        </Button>
      )}
      <Button type="button" variant="ghost" className="pointer-coarse:min-h-11" onClick={clear}>
        {m.realm_publication_clear()}
      </Button>
      {calendar && downloadFailed && (
        <p role="alert" className="text-sm">
          {m.realm_reading_schedule_calendar_failed()}
        </p>
      )}
    </ReadingTextPreview>
  );
}

/** Mounted only inside the current, editable Realm composer. Nothing populates the draft. */
export function ReadingMeetingPreview({
  meeting,
  href,
  current,
}: {
  meeting: DiscussionMeeting;
  href: string;
  current: () => boolean;
}) {
  const preview = useRef<HTMLTextAreaElement>(null);
  if (typeof window === 'undefined') return null;
  const day = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(meeting.date));
  const link = new URL(href, window.location.origin).href;
  return (
    <ReadingTextPreview
      text={[day, meeting.title, meeting.reading, link].filter(Boolean).join('\n')}
      preview={preview}
      current={current}
      label={m.realm_reading_schedule_meeting()}
      notice={m.gapmeeting_notice()}
    />
  );
}

function ReadingTextPreview({
  text,
  preview,
  current,
  label,
  notice,
  children,
}: Pick<Props, 'text' | 'preview' | 'current'> & { label: string; notice?: string; children?: ReactNode }) {
  const id = useId();
  const [result, setResult] = useState<'pending' | 'copied' | 'manual' | null>(null);
  const copyButton = useRef<HTMLButtonElement>(null);
  const busy = result === 'pending';

  async function copy() {
    const field = preview.current;
    if (!field || busy || !current()) return;
    setResult('pending');
    try {
      await navigator.clipboard.writeText(text);
      if (current() && preview.current === field) setResult('copied');
    } catch {
      if (!current() || preview.current !== field) return;
      setResult('manual');
      if (field.ownerDocument.activeElement === copyButton.current) {
        field.focus();
        field.select();
      }
    }
  }

  return (
    <div className="min-w-0 space-y-2 border-t pt-3">
      <label className="font-medium" htmlFor={id}>
        {label}
      </label>
      {notice && (
        <p id={id + '-notice'} className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      <Textarea
        id={id}
        ref={preview}
        className="min-h-36 max-h-72 scroll-mt-24"
        readOnly
        spellCheck={false}
        value={text}
        aria-describedby={notice ? `${id}-notice ${id}-status` : id + '-status'}
        onCopy={(event) => {
          if (!current()) event.preventDefault();
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          ref={copyButton}
          type="button"
          variant={notice ? 'outline' : 'default'}
          aria-describedby={notice ? id + '-notice' : undefined}
          className="pointer-coarse:min-h-11"
          aria-busy={busy}
          disabled={busy}
          focusableWhenDisabled
          onClick={copy}
        >
          {m.thread_draft_copy()}
        </Button>
        {children}
        <span id={id + '-status'} role="status" className="text-sm text-muted-foreground">
          {result === 'copied' ? m.following_reading_copied() : result === 'manual' ? m.thread_portable_error_copy() : null}
        </span>
      </div>
    </div>
  );
}
