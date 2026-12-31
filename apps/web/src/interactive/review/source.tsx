import type { InteractiveLaunch, InteractiveSubmission } from '@rezics/operations/interactive-post';
import { ChoiceField } from '@rezics/ui/choice-field';
import { DisclosureSection } from '@rezics/ui/native-disclosure';
import { PageButton, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { Button } from '@rezics/ui/shadcn/button';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { downloadLocalBlob } from '../../shell/local-download';
import { interactiveSize } from '../size';
import { useReview, useReviewRead } from './session';

export type Preview = Exclude<InteractiveLaunch, { purpose: 'read' }>;
type Props = { launch: Preview; submission: InteractiveSubmission };
const block = 32 * 1024;

/** Render inert text in bounded slices, even for a single minified line. */
export function CodePages({ bytes, label }: { bytes: Uint8Array; label: string }) {
  const [index, select] = useState(0);
  function boundary(page: number) {
    let offset = Math.min(page * block, bytes.length);
    while (offset < bytes.length && (bytes[offset]! & 0xc0) === 0x80) offset++;
    return offset;
  }
  const start = boundary(index);
  const end = boundary(index + 1);
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes.subarray(start, end));
  return (
    <>
      {(index > 0 || end < bytes.length) && (
        <PageNavigation aria-label={label}>
          <PageButton direction="previous" disabled={!index} onClick={() => select(index - 1)}>
            {m.prq_previous()}
          </PageButton>
          <PagePosition aria-live="polite">{m.library_window_number({ page: index + 1 })}</PagePosition>
          <PageButton direction="next" disabled={end >= bytes.length} onClick={() => select(index + 1)}>
            {m.prq_next()}
          </PageButton>
        </PageNavigation>
      )}
      <pre
        key={index}
        tabIndex={0}
        aria-label={label}
        dir="ltr"
        className="max-h-96 min-w-0 overflow-auto rounded-md bg-muted p-3 text-sm whitespace-pre-wrap wrap-anywhere"
      >
        <code>{text}</code>
      </pre>
    </>
  );
}

export function SourceFiles(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <DisclosureSection
      label={m.studio_interactive_files()}
      hint={interactiveSize(props.submission.source.byteCount)}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {open && <Files {...props} />}
    </DisclosureSection>
  );
}

function Files({ launch, submission }: Props) {
  const { call, current } = useReview();
  const [path, select] = useState('index.html');
  const [failed, fail] = useState(false);
  const source = useReviewRead(submission.source.sha256, async (signal) => {
    const [{ downloadInteractiveSource }, { unpackInteractiveWeb }] = await Promise.all([
      import('@rezics/client/interactive-post'),
      import('@rezics/interactive-web'),
    ]);
    signal.throwIfAborted();
    const zip = await downloadInteractiveSource(call, launch, submission.source, { signal });
    return { zip, files: unpackInteractiveWeb(zip) };
  });

  const file = source.value?.files.find((entry) => entry.path === path);
  if (!source.value || !file) return source.notice ?? <p role="alert">{m.studio_interactive_read_error()}</p>;
  const { files, zip } = source.value;

  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="min-w-0 flex-[1_1_16rem]">
          <ChoiceField
            aria-label={m.studio_interactive_files()}
            value={path}
            wrap
            items={files.map((entry) => ({
              value: entry.path,
              label: entry.path + ' · ' + interactiveSize(entry.bytes.byteLength),
            }))}
            onValueChange={select}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          onClick={() => {
            if (!current()) return;
            try {
              downloadLocalBlob(new Blob([zip], { type: 'application/zip' }), submission.packageVersionId + '.zip');
              fail(false);
            } catch {
              fail(true);
            }
          }}
        >
          <Download aria-hidden />
          {m.studio_interactive_download()}
        </Button>
      </div>
      {failed && <p role="alert">{m.studio_interactive_download_error()}</p>}
      {/\.(html|css|m?js|json|vtt)$/i.test(path) ? (
        <CodePages key={path} bytes={file.bytes} label={path} />
      ) : (
        <p className="text-sm text-muted-foreground">{m.studio_interactive_binary()}</p>
      )}
    </div>
  );
}
