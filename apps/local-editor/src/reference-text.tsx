import { Text } from '@codemirror/state';
import type { OutlineIndex } from '@rezics/document/markdown-outline';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useMemo, useState } from 'react';
import { PassageNavigation } from './passage-navigation.tsx';
import { PassageSearch, queryLimit } from './passage-search.ts';
import { WholeText } from './whole-text.tsx';

function useHeading(source: string, fragment: string) {
  const [match, setMatch] = useState<{ line?: number; message: string }>();
  useEffect(() => {
    if (!fragment) return;
    let worker: Worker | undefined;
    const failed = () => setMatch({ message: 'Could not check headings. Search the text below.' });
    try {
      worker = new Worker(new URL('./outline.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<OutlineIndex>) => {
        const target = fragment.toLowerCase();
        const hits = data.headings.filter(({ title }) => {
          const text = title.toLowerCase();
          return text === target || text.replace(/\s+/gu, '-') === target;
        });
        if (hits.length === 1) {
          const line = hits[0]!.line;
          setMatch({ line, message: 'Similar heading on line ' + line });
        } else {
          setMatch({
            message: hits.length
              ? hits.length + ' possible headings. Search to check.'
              : 'No matching heading. Search to check.',
          });
        }
      };
      worker.onerror = worker.onmessageerror = failed;
      worker.postMessage({ source, fullPreview: false });
    } catch {
      failed();
    }
    return () => worker?.terminate();
  }, [source, fragment]);
  return match;
}

// A separate immutable snapshot. Search this text without dispatching a
// transaction or creating a navigation entry in the writer's CodeMirror view.
export function ReferenceText({ source, fragment }: { source: string; fragment: string }) {
  const doc = useMemo(() => Text.of(source.split('\n')), [source]);
  const heading = useHeading(source, fragment);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<PassageSearch>();
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (!query) return;
    const index = new PassageSearch(doc, query, false);
    function scan() {
      if (!index.scan(0)) timer = setTimeout(scan, 0);
      else setResult(index);
    }
    let timer = setTimeout(scan, 90);
    return () => clearTimeout(timer);
  }, [query, doc]);
  const search = result?.query === query ? result : undefined;
  const count = search?.total ?? 0;
  const at = useMemo(() => search?.page(active, 1)[0], [search, active]);
  const selection =
    at !== undefined
      ? { from: at, to: at + query.length }
      : !query && heading?.line
        ? doc.line(heading.line)
        : undefined;
  const label = fragment ? (heading?.message ?? 'Checking headings…') : 'Read-only text';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <Input
          type="search"
          className="min-w-0 flex-1"
          aria-label="Find in chosen file"
          placeholder="Find in chosen file"
          maxLength={queryLimit}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing || !count) return;
            event.preventDefault();
            setActive((active + (event.shiftKey ? -1 : 1) + count) % count);
          }}
        />
        {query && (
          <div className="w-44 max-[30rem]:w-40">
            <PassageNavigation
              previous="Previous match"
              next="Next match"
              onPrevious={count > 1 ? () => setActive((active + count - 1) % count) : undefined}
              onNext={count > 1 ? () => setActive((active + 1) % count) : undefined}
            >
              {count ? active + 1 + ' of ' + count : search ? 'No match' : 'Finding…'}
            </PassageNavigation>
          </div>
        )}
      </div>
      <WholeText
        key={selection?.from ?? -1}
        label={query ? 'Read-only text' : label}
        source={source}
        selection={selection}
      />
    </div>
  );
}
