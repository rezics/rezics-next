import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { advanceTrail, startTrail } from '../search/visited-pages';
import { memoTag, validMemoTag, type MemoTagPage } from './memo';
import type { MemoOperations } from './memo-workspace';
import { knowledgeControl } from './workspace';

export type TagReader = Pick<MemoOperations, 'read' | 'current' | 'can'>;
type Choices = {
  reader: TagReader;
  input: string;
  selected?: string[];
  choose: (label: string) => void;
};

export function MemoTagChoices(props: Choices) {
  const prefix = memoTag(props.input);
  if ((prefix && !validMemoTag(prefix)) || !props.reader.can('search')) return null;
  return <TagPage key={prefix} {...props} prefix={prefix} />;
}

function TagPage({ reader, prefix, selected, choose }: Choices & { prefix: string }) {
  const [address, setAddress] = useState(() => ({
    after: undefined as string | undefined,
    trail: startTrail(undefined),
  }));
  const [loaded, setLoaded] = useState<{ address: typeof address; page: MemoTagPage | null }>();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const visit = new AbortController();
    const current = () => !visit.signal.aborted && reader.current() && reader.can('search');
    const timer = setTimeout(
      async () => {
        if (!current()) return;
        const tagLookup = { prefix, ...(address.after ? { after: address.after } : {}) };
        const result = await readWithin(
          (signal) => reader.read({ kind: 'tags', tagLookup }, signal),
          visit.signal,
          10_000,
        ).catch(() => ({ state: 'unavailable' as const }));
        if (!current() || result.state === 'retired') return;
        setLoaded({ address, page: result.state === 'tags' ? result.page : null });
      },
      prefix && !address.after ? 240 : 0,
    );
    return () => {
      clearTimeout(timer);
      visit.abort();
    };
  }, [address, prefix, reader]);
  const page = loaded?.address === address ? loaded.page : undefined;
  const title = m.notes_tag_active();
  return (
    <div ref={root} role="group" aria-label={title} tabIndex={-1} className="min-w-0 space-y-1 text-sm">
      <div role="status" className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
        {page === undefined
          ? m.notes_tag_loading()
          : !page
            ? m.notes_tag_failed()
            : page.labels.length
              ? title
              : m.notes_tag_empty()}
        {page === null && (
          <Button
            type="button"
            variant="outline"
            className={knowledgeControl}
            onClick={() => {
              root.current?.focus();
              setAddress({ ...address });
            }}
          >
            {m.knowledge_retry()}
          </Button>
        )}
      </div>
      {page && (
        <div className="flex min-w-0 flex-wrap gap-1.5">
          {page.labels.map((label) => {
            const used = selected?.some((tag) => tag.toLowerCase() === label.toLowerCase());
            return (
              <Button
                type="button"
                key={label}
                variant="outline"
                className={knowledgeControl + ' max-w-full whitespace-normal'}
                disabled={used}
                onClick={() => reader.current() && reader.can('search') && choose(label)}
              >
                {used && <Check aria-hidden />}
                <bdi className="min-w-0 [overflow-wrap:anywhere]">{label}</bdi>
              </Button>
            );
          })}
        </div>
      )}
      <VisitedPageNavigation
        section={title}
        current={address.after}
        trail={address.trail}
        offered={page?.more ? page.labels.at(-1) : undefined}
        onSelect={(after, move) => {
          root.current?.focus();
          setAddress({ after, trail: advanceTrail(address.trail, address.after, after, move) });
        }}
      />
    </div>
  );
}
