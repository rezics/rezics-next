import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { useConversations } from '../conversation-services';
import { recordDetails, type Summary } from '../library-store';
import type { Entry, SavedClip } from './saved';
import { ClipSummary } from './list';
import { useCapture } from './services';

export function Related({ term }: { term: string }) {
  const { listSaved } = useConversations();
  const { getClip, listClips } = useCapture();
  const [rows, show] = useState<{ clips: Entry[]; chats: Summary[]; more: boolean }>();
  const [clip, select] = useState<SavedClip>();
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);

  const search = useRef<AbortController>(null);
  useEffect(() => () => search.current?.abort(), []);

  async function read(id?: string) {
    wait(true);
    fail('');
    select(undefined);
    try {
      if (id) return select(await getClip(id));
      search.current = new AbortController();
      const [page, saved] = await Promise.all([
        listClips(term, undefined, undefined, search.current.signal),
        listSaved(),
      ]);
      const chats = saved.filter((r) => (r.title + ' ' + r.source).toLowerCase().includes(term.toLowerCase()));
      show({ clips: page.entries, chats: chats.slice(0, 20), more: !!page.next || chats.length > 20 });
    } catch {
      fail('Could not read a saved item. Search again to refresh local results.');
    } finally {
      wait(false);
    }
  }

  return (
    <section className="stack">
      <Button className="ui-control-sm" size="sm" variant="outline" disabled={busy} onClick={() => void read()}>
        {busy ? 'Reading…' : 'Search this device'}
      </Button>
      {error && <p role="alert">{error}</p>}
      {rows && (
        <>
          <p role="status" className="clip-subtle">
            {rows.chats.length} saved conversation titles or sources · {rows.clips.length} clips or notes
            {rows.more && ' · Showing up to 20 of each. Narrow your search to see more.'}
          </p>
          {rows.chats.map((item) => (
            <a key={item.id} href={'./index.html?workspace#saved=' + item.id} target="_blank" rel="noreferrer">
              <strong dir="auto">{item.title}</strong> ↗<small>{recordDetails(item)}</small>
            </a>
          ))}
          {rows.clips.map((item) => (
            <article className="stack" key={item.id}>
              <div className="listing">
                <Button
                  className="entry"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => (clip?.id === item.id ? select(undefined) : void read(item.id))}
                  aria-expanded={clip?.id === item.id}
                >
                  <ClipSummary item={item} />
                  <ChevronDown aria-hidden className={clip?.id === item.id ? 'rotate-180' : undefined} />
                </Button>
              </div>
              {clip?.id === item.id && (
                <>
                  <a href={clip.url} target="_blank" rel="noreferrer">
                    {clip.site} ↗
                  </a>
                  {clip.markdown && (
                    <pre tabIndex={0} className="raw box">
                      {clip.markdown}
                    </pre>
                  )}
                  {clip.note && (
                    <div>
                      <strong>Private annotation</strong>
                      <pre className="raw">{clip.note}</pre>
                    </div>
                  )}
                </>
              )}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
