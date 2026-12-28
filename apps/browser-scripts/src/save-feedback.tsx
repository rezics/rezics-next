import { useLayoutEffect, useRef, type RefObject } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import type { Catalogue } from './catalogue';
import { DraftName, sameSource } from './draft';
import { latest, readRelease, sameRelease, type Release } from './release';
import { href } from './review';

export type SaveFailure = {
  message: string;
  staleAt?: string;
  reloadError?: string;
  proposed?: Release;
};

export function rejectedSave(message: string, revision: string, source: string): SaveFailure {
  // The host reports a stale revision before checking the submitted text.
  const staleAt = message.endsWith('Refresh and review this release again.') ? revision : undefined;
  try {
    return { message, staleAt, proposed: readRelease(source) };
  } catch (error) {
    return { message: error instanceof Error ? error.message : message, staleAt };
  }
}

function header(release: Release) {
  // Only releases accepted by readRelease have this closing line.
  return release.source.match(/^[\s\S]*?^\/\/ ==\/UserScript==$/mu)![0];
}

function editField(input: HTMLTextAreaElement, key?: string) {
  input.focus();
  if (!key) return;
  // Use textarea offsets, which count CRLF as one character. Never match a field in the body.
  const end = input.value.search(/^\/\/ ==\/UserScript==$/mu);
  if (end < 0) return;
  let start = end;
  let finish = end;
  for (const line of input.value.slice(0, end).matchAll(/^\/\/[^\S\n]+@(\S+)[^\S\n]+(.*)$/gmu)) {
    if (line[1] !== key) continue;
    const value = line[2]!.trim();
    start = line.index + line[0].trimEnd().length - value.length;
    finish = start + value.length;
  }
  input.setSelectionRange(start, finish);
  input.scrollIntoView({ block: 'nearest' });
}

export function SaveFeedback({
  failure,
  book,
  field,
  busy,
  reload,
}: {
  failure: SaveFailure;
  book: Catalogue;
  field: RefObject<HTMLTextAreaElement | null>;
  busy: boolean;
  reload: () => void;
}) {
  const action = useRef<HTMLButtonElement>(null);
  const { proposed, message, staleAt } = failure;
  const waiting = staleAt === book.revision;
  const existing = proposed && !waiting ? book.releases.find((item) => sameRelease(item, proposed)) : undefined;
  const collision = existing && proposed && !sameSource(existing, proposed) ? existing : undefined;
  const newest = collision && latest(book.releases, collision.packageId);
  const key = collision ? 'version' : /@(version|namespace|name)\b/u.exec(message)?.[1];
  const updated = staleAt && !waiting && proposed;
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
            <strong>Version already saved</strong>
            <p>
              <DraftName origin={collision} /> has different text. For an update, set @version above{' '}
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
            <p>{message}</p>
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
          onClick={() => (waiting ? reload() : field.current && editField(field.current, key))}
        >
          {waiting ? 'Reload catalogue' : key ? 'Edit @' + key : 'Return to draft'}
        </Button>
        {existing ? (
          <a className="link ui-touch-target" href={href('catalogue', existing)}>
            View saved {existing.version}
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
      {collision && proposed && (
        <NativeDisclosure label="Compare headers">
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <b>Saved</b>
              <pre tabIndex={0}>{header(collision)}</pre>
            </div>
            <div className="min-w-0">
              <b>Your draft</b>
              <pre tabIndex={0}>{header(proposed)}</pre>
            </div>
          </div>
        </NativeDisclosure>
      )}
    </div>
  );
}
