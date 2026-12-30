import { DisclosureSection } from '@rezics/ui/native-disclosure';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useCapture } from './capture/services';
import type { DiscussionPage } from './capture/lookup';
import { CopyText } from './research';
import type { SavedClip } from './capture/saved';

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
  const { locate, listDiscussions } = useCapture();
  const [page, set] = useState<DiscussionPage>();
  const [busy, wait] = useState(false);
  const [status, say] = useState('');
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const quote = clip?.quote?.exact;
  const excerpt = quote ? '“' + quote + '” · ' + clip?.url + ' · ' : undefined;
  const share = excerpt && excerpt.length < 276 ? excerpt + 'My reading' : undefined;
  async function read(cursor?: string) {
    const control = new AbortController();
    active.current = control;
    wait(true);
    say('');
    set(undefined);
    try {
      const data = await listDiscussions(new URL(web), subject, place, cursor, control.signal);
      if (data === 'expired') return say('This page expired. Load the first page again.');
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
        <DisclosureSection label="Share a passage with a discussion">
          <p>
            Review the quote and address. Paste this as the opening of your post and replace “My reading” with your own
            comment. Your private annotation stays here.
          </p>
          <Textarea aria-label="Public passage" readOnly value={share} />
          <CopyText text={share} label="Copy opening" />
        </DisclosureSection>
      )}
      {quote && !share && (
        <p>For an opening that can be matched in a discussion preview, choose a shorter passage or source address.</p>
      )}
      <Button className="ui-control" variant="outline" disabled={busy} onClick={() => void read()}>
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
                className="ui-control"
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
        <Button className="ui-control" variant="outline" onClick={() => void read(page.next!)}>
          Next page
        </Button>
      )}
    </section>
  );
}
