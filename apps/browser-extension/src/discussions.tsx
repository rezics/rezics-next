import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { locate } from './capture/browser';
import { CopyText } from './research';
import type { SavedClip } from './capture/saved';

type Page = { entries: { id: string; title: string | null; summary: string }[]; next: string | null };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function admitted(page: unknown, subject: string, place: string): page is Page {
  if (
    !page ||
    typeof page !== 'object' ||
    !('subject' in page) ||
    page.subject !== subject ||
    !('place' in page) ||
    page.place !== place ||
    !('next' in page) ||
    !(page.next === null || (typeof page.next === 'string' && page.next.length > 0 && page.next.length <= 4096)) ||
    !('entries' in page) ||
    !Array.isArray(page.entries) ||
    page.entries.length > 20
  )
    return false;
  return page.entries.every(
    (x) =>
      x &&
      typeof x.id === 'string' &&
      uuid.test(x.id) &&
      (x.title === null || (typeof x.title === 'string' && x.title.length <= 4096)) &&
      typeof x.summary === 'string' &&
      x.summary.length <= 280,
  );
}

// Only a complete short quotation and the exact canonical source can offer a page action.
export function passage(summary: string, source: string) {
  const match = /^“(.{1,240}?)” · (https?:\/\/\S+) · /u.exec(summary);
  return match?.[2] === source ? match[1] : undefined;
}
export function Discussions({
  web,
  subject,
  place,
  clip,
}: {
  web: string;
  subject: string;
  place: string;
  clip?: SavedClip;
}) {
  const [page, set] = useState<Page>();
  const [busy, wait] = useState(false);
  const [status, say] = useState('');
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const quote = clip?.quote?.exact;
  const excerpt = quote ? '“' + quote + '” · ' + clip?.url + ' · ' : undefined;
  const share = excerpt && excerpt.length < 276 ? excerpt + 'My reading' : undefined;
  async function read(cursor?: string) {
    const origin = new URL(web);
    const permission = { origins: [origin.protocol + '//' + origin.hostname + '/*'] };
    const control = new AbortController();
    active.current = control;
    wait(true);
    say('');
    set(undefined);
    try {
      if (!(await chrome.permissions.request(permission))) throw new Error();
      const url = new URL('/api/connect/discussions', web);
      url.search = new URLSearchParams({ subject, place, ...(cursor ? { cursor } : {}) }).toString();
      const response = await fetch(url, {
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        signal: AbortSignal.any([control.signal, AbortSignal.timeout(12000)]),
      });
      if (response.status === 409) return say('This page expired. Load the first page again.');
      if (!response.ok) throw new Error();
      const data: unknown = await response.json();
      if (!admitted(data, subject, place) || !(await chrome.permissions.contains(permission))) throw new Error();
      set(data);
    } catch {
      say('Could not read this public discussion page. Check access or open the Subject.');
    } finally {
      wait(false);
    }
  }
  return (
    <section className="stack">
      <p>Only the Subject and forum identifiers are sent. Connect checks the source address on this device.</p>
      {share && (
        <details>
          <summary>Share a passage with a discussion</summary>
          <p>
            Review the quote and address. Paste this as the opening of your post and replace “My reading” with your own
            comment. Your private annotation stays here.
          </p>
          <Textarea aria-label="Public passage" readOnly value={share} />
          <CopyText text={share} label="Copy opening" />
        </details>
      )}
      {quote && !share && (
        <p>For an opening that can be matched in a discussion preview, choose a shorter passage or source address.</p>
      )}
      <Button variant="outline" disabled={busy} onClick={() => void read()}>
        {busy ? 'Reading…' : 'Read public discussions'}
      </Button>
      {status && <p role="status">{status}</p>}
      {page?.entries.map((entry) => {
        const exact = clip && passage(entry.summary, clip.url);
        return (
          <article key={entry.id} className="stack box">
            <a href={web + '/en/threads/' + entry.id} rel="noreferrer" target="_blank">
              {entry.title || 'Discussion'}
            </a>
            <p>{entry.summary}</p>
            {exact && clip && (
              <Button
                variant="outline"
                onClick={() =>
                  void locate(clip.url, { exact, prefix: '', suffix: '' }).then(
                    () => say('Selected on this page.'),
                    () => say('No unique match on the current page.'),
                  )
                }
              >
                Find quoted passage
              </Button>
            )}
          </article>
        );
      })}
      {page && !page.entries.length && <p>No public discussions on this page.</p>}
      {page?.next && (
        <Button variant="outline" onClick={() => void read(page.next!)}>
          Next page
        </Button>
      )}
    </section>
  );
}
