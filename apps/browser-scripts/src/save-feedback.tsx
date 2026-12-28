import { useLayoutEffect, useRef, type RefObject } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import type { Catalogue } from './catalogue';
import { DraftName, sameSource } from './draft';
import { latest, readRelease, sameRelease, type Release } from './release';
import { href } from './review';

export type SaveFailure = {
  message: string;
  revision: string;
  needsReload: boolean;
  reloadError?: string;
  proposed?: Release;
  correction?: Correction;
};

type Correction = { label: string; start: number; end: number; hint?: string };

function locateField(source: string, key: string): Correction | undefined {
  // Textarea offsets count CRLF as one character. Ignore any similar text in the body.
  const text = source.replace(/\r\n?/gu, '\n');
  const end = text.search(/^\/\/ ==\/UserScript==$/mu);
  if (end < 0) return;
  let target: Correction | undefined;
  for (const line of text.slice(0, end).matchAll(/^\/\/[^\S\n]+@(\S+)[^\S\n]+(.*)$/gmu)) {
    if (line[1] !== key) continue;
    if (target) return { label: 'Select extra @' + key, start: line.index, end: line.index + line[0].length + 1 };
    const value = line[2]!.trim();
    const start = line.index + line[0].trimEnd().length - value.length;
    target = { label: 'Edit @' + key, start, end: start + value.length };
  }
  return (
    target ?? {
      label: 'Go to header end',
      hint: 'Add // @' + key + ' and its value on a new line before the closing marker.',
      start: end,
      end,
    }
  );
}

export function rejectedSave(message: string, revision: string, source: string): SaveFailure {
  // The host reports a stale revision before checking the submitted text.
  const needsReload = message.endsWith('Refresh and review this release again.');
  let proposed: Release | undefined;
  try {
    proposed = readRelease(source);
  } catch (error) {
    if (needsReload && error instanceof Error) message = error.message;
  }
  const key = /@(version|namespace|name)\b/u.exec(message)?.[1];
  return { message, revision, needsReload, proposed, correction: key ? locateField(source, key) : undefined };
}

function header(release: Release) {
  // Only releases accepted by readRelease have this closing line.
  return release.source.match(/^[\s\S]*?^\/\/ ==\/UserScript==$/mu)![0];
}

function editField(input: HTMLTextAreaElement, target?: Correction) {
  if (!target) return input.focus();
  input.focus();
  input.setSelectionRange(target.start, target.end);

  // Chromium can leave the selection offscreen. Measure the wrapped prefix at the editor's width.
  const measure = input.cloneNode(false) as HTMLTextAreaElement;
  measure.removeAttribute('id');
  measure.value = input.value.slice(0, target.start);
  Object.assign(measure.style, {
    position: 'fixed',
    visibility: 'hidden',
    overflow: 'hidden',
    border: 'none',
    width: input.clientWidth + 'px',
    minHeight: '0',
    height: '0',
  });
  input.after(measure);
  input.scrollTop = measure.scrollHeight - input.clientHeight / 2;
  measure.remove();
  input.scrollIntoView({ block: 'nearest' });
}

export function SaveFeedback({
  failure,
  book,
  current,
  field,
  busy,
  reload,
}: {
  failure: SaveFailure;
  book: Catalogue;
  current?: Release;
  field: RefObject<HTMLTextAreaElement | null>;
  busy: boolean;
  reload: () => void;
}) {
  const action = useRef<HTMLButtonElement>(null);
  const { proposed, message, revision, needsReload } = failure;
  const waiting = needsReload && revision === book.revision;
  const existing = proposed && !waiting ? book.releases.find((item) => sameRelease(item, proposed)) : undefined;
  const updated = revision !== book.revision && proposed;
  const collision =
    existing && proposed && !sameSource(existing, proposed) && (updated || message.startsWith('That version already'))
      ? existing
      : undefined;
  const saved = existing ?? (updated ? current : undefined);
  const newest = collision && latest(book.releases, collision.packageId);
  const correction = updated ? collision && locateField(updated.source, 'version') : failure.correction;
  const compare =
    saved && proposed && !sameSource(saved, proposed) ? { saved: header(saved), draft: header(proposed) } : undefined;
  useLayoutEffect(() => {
    action.current?.focus();
  }, [failure, waiting]);

  return (
    <div className="notice grid min-w-0 gap-2">
      <div role="alert" id="save-feedback">
        {waiting ? (
          <>
            <strong>Catalogue changed</strong>
            <p>
              {failure.reloadError ?? 'Reload the catalogue to check the latest releases. Your draft will stay here.'}
            </p>
          </>
        ) : collision ? (
          <>
            <strong>Choose a new version</strong>
            <p>
              <DraftName origin={collision} /> has different text. The latest @version is{' '}
              {newest?.version ?? collision.version}.
            </p>
          </>
        ) : updated ? (
          <>
            <strong>Catalogue updated</strong>
            <p>
              {existing
                ? 'This exact file is already saved.'
                : 'Your draft is still open. Check the header and choose Save and review when ready.'}
            </p>
          </>
        ) : (
          <>
            <strong>Could not save this draft</strong>
            <p>
              {message} {correction?.hint}
            </p>
          </>
        )}
      </div>
      <div className="tools">
        <Button
          ref={action}
          variant="outline"
          className="ui-control"
          aria-describedby="save-feedback"
          disabled={busy}
          onClick={() => (waiting ? reload() : field.current && editField(field.current, correction))}
        >
          {waiting ? 'Reload catalogue' : (correction?.label ?? 'Return to draft')}
        </Button>
        {saved ? (
          <a className="link ui-touch-target" href={href('catalogue', saved)}>
            View saved {saved.version}
          </a>
        ) : (
          !waiting &&
          message.includes('catalogue') && (
            <a className="link ui-touch-target" href="#catalogue">
              View catalogue
            </a>
          )
        )}
      </div>
      {compare && (
        <NativeDisclosure label="Compare headers">
          {compare.saved === compare.draft && <p>The headers match. Check the text below them.</p>}
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <b>Saved</b>
              <pre tabIndex={0}>{compare.saved}</pre>
            </div>
            <div className="min-w-0">
              <b>Your draft</b>
              <pre tabIndex={0}>{compare.draft}</pre>
            </div>
          </div>
        </NativeDisclosure>
      )}
    </div>
  );
}
