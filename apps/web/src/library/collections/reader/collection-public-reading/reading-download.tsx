import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { reminderLabel } from '../../../calendar-reminder-label';
import { Button } from '@rezics/ui/shadcn/button';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { downloadLocalBlob } from '../../../../shell/local-download';
import { readingCalendarFile, type Reading } from './reading-calendar-file';

export function downloadReadings(readings: Reading[], remind = false) {
  const text = readingCalendarFile(
    readings,
    window.location.origin,
    remind ? m.collection_lists_reading_schedule() : undefined,
  );
  downloadLocalBlob(new Blob([text], { type: 'text/calendar;charset=utf-8' }), `reading-${readings[0]!.day}.ics`);
}

export function ReadingReminder({
  remind,
  change,
  disabled = false,
}: {
  remind: boolean;
  change: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="ui-control flex cursor-pointer items-center gap-3 text-sm">
      <Checkbox checked={remind} onCheckedChange={change} disabled={disabled} />
      {reminderLabel()}
    </label>
  );
}

export function ReadingDownload(reading: Reading) {
  const [remind, setRemind] = useState(false);
  const [failed, setFailed] = useState(false);
  function download() {
    try {
      downloadReadings([reading], remind);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  return (
    <div className="min-w-0 space-y-1">
      <ReadingReminder remind={remind} change={setRemind} />
      <Button
        variant="link"
        type="button"
        onClick={download}
        className="ui-control h-auto max-w-full px-0 whitespace-normal"
      >
        <Download aria-hidden />
        {m.collection_lists_agenda_download()}
      </Button>
      <p className="max-w-prose text-sm text-muted-foreground">{m.collection_lists_agenda_snapshot()}</p>
      {failed && (
        <p className="text-sm text-destructive" role="alert">
          {m.library_export_save_failed()}
        </p>
      )}
    </div>
  );
}
