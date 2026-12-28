import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { DownloadIcon, Share2Icon } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { m } from '../paraglide/messages.js';
import { downloadLocalBlob } from '../shell/local-download';
import type { LibraryStateChoice } from './profiles';
import { readingStatusFile } from './reading-status-file';
import type { SlotLifetime } from './subject-library-current-origin';
import type { SubjectReference } from './subject-ref';
import type { SubjectSlotEntry } from './subject-slot-contract';

const filename = 'rezics-reading-status.json';
function shareable(json: string) {
  try {
    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return null;
    const file = new File([json], filename, { type: 'application/json' });
    return navigator.canShare({ files: [file] }) ? file : null;
  } catch {
    return null;
  }
}

type Props = {
  subject: SubjectReference;
  entry: SubjectSlotEntry;
  choices: readonly LibraryStateChoice[];
  lifetime: SlotLifetime;
};

export function ReadingStatusTransfer({ subject, entry, choices, lifetime }: Props) {
  const file = readingStatusFile(subject, entry, choices);
  if (!file || !lifetime.current('library_entry.get')) return null;
  return (
    <Review key={JSON.stringify([entry.revision, entry.incarnationId, file.json])} file={file} lifetime={lifetime} />
  );
}

function Review({
  file,
  lifetime,
}: {
  file: NonNullable<ReturnType<typeof readingStatusFile>>;
  lifetime: SlotLifetime;
}) {
  const { record, json } = file;
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<'offered' | 'failed' | 'sharing' | 'shareFailed' | null>(null);
  const [shareFile, setShareFile] = useState<File | null>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const attempt = useRef(0);
  const current = () => details.current?.open && lifetime.current('library_entry.get');

  useLayoutEffect(() => {
    function hide() {
      attempt.current++;
      if (details.current) details.current.open = false;
      flushSync(() => {
        setOpen(false);
        setOutcome(null);
        setShareFile(null);
      });
    }
    window.addEventListener('pagehide', hide);
    return () => {
      attempt.current++;
      window.removeEventListener('pagehide', hide);
    };
  }, [lifetime]);

  function download() {
    if (!current() || outcome === 'sharing') return;
    try {
      downloadLocalBlob(new Blob([json], { type: 'application/json' }), filename);
      setOutcome('offered');
    } catch {
      setOutcome('failed');
    }
  }

  async function share() {
    if (!current() || !shareFile || outcome === 'sharing') return;
    const id = ++attempt.current;
    setOutcome('sharing');
    try {
      await navigator.share({ files: [shareFile] });
      if (attempt.current === id && current()) setOutcome(null);
    } catch (error) {
      if (attempt.current === id && current())
        setOutcome(error instanceof Error && error.name === 'AbortError' ? null : 'shareFailed');
    }
  }

  return (
    <NativeDisclosure
      ref={details}
      label={m.library_reading_status_file()}
      className="w-full"
      onToggle={(event) => {
        if (event.target !== event.currentTarget) return;
        attempt.current++;
        const show = event.currentTarget.open && lifetime.current('library_entry.get');
        setOpen(show);
        setOutcome(null);
        setShareFile(show ? shareable(json) : null);
      }}
    >
      {open ? (
        <div className="grid min-w-0 gap-3 rounded-xl border bg-card p-3 text-card-foreground wrap-anywhere">
          <div className="grid gap-1">
            <bdi className="font-medium">{record.title}</bdi>
            <bdi lang={record.language} className="text-primary">
              {record.state_label}
            </bdi>
          </div>
          <p className="text-muted-foreground">{m.library_reading_status_scope()}</p>
          <NativeDisclosure label={m.library_reading_status_contents()}>
            <pre className="select-all text-xs/relaxed whitespace-pre-wrap wrap-anywhere" dir="ltr">
              {json}
            </pre>
          </NativeDisclosure>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="ui-control"
              variant="outline"
              onClick={download}
              disabled={outcome === 'sharing'}
            >
              <DownloadIcon data-icon="inline-start" />
              {m.library_export_download()}
            </Button>
            {shareFile ? (
              <Button
                type="button"
                className="ui-control"
                variant="outline"
                disabled={outcome === 'sharing'}
                onClick={() => void share()}
              >
                <Share2Icon data-icon="inline-start" />
                {m.library_reading_status_share()}
              </Button>
            ) : null}
          </div>
          {outcome === 'offered' ? <p role="status">{m.library_export_downloaded()}</p> : null}
          {outcome === 'failed' ? <p role="alert">{m.library_export_save_failed()}</p> : null}
          {outcome === 'shareFailed' ? <p role="alert">{m.library_reading_status_failed()}</p> : null}
        </div>
      ) : null}
    </NativeDisclosure>
  );
}
