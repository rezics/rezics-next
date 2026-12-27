import { Button } from '@rezics/ui/shadcn/button';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { downloadLocalBlob } from '../../../../shell/local-download';
import { foldContentLine, summaryLine } from '../../../calendar-lines';

type Reading = { collectionId: string; memberId: string; href: string; title: string; day: string; chapter: string };

/** A private all-day snapshot. Only the occurrence link resolves later changes. */
export function ReadingDownload({ collectionId, memberId, href, title, day, chapter }: Reading) {
  const [failed, setFailed] = useState(false);
  function download() {
    try {
      const stamp = new Date()
        .toISOString()
        .replace(/[-:]/g, '')
        .replace(/\.\d{3}Z$/, 'Z');
      const link = new URL(href, window.location.origin);
      link.search = '';
      const text = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//REZICS//Collection reading//EN',
        'BEGIN:VEVENT',
        foldContentLine(`UID:collection-reading-${collectionId}-${memberId}@rezics.com`),
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${day.replaceAll('-', '')}`,
        summaryLine(`${title} · ${chapter}`),
        foldContentLine('URL:' + link.href),
        'CLASS:PRIVATE',
        'TRANSP:TRANSPARENT',
        'END:VEVENT',
        'END:VCALENDAR',
        '',
      ].join('\r\n');
      downloadLocalBlob(new Blob([text], { type: 'text/calendar;charset=utf-8' }), `reading-${day}.ics`);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  return (
    <div className="min-w-0 space-y-1">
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
