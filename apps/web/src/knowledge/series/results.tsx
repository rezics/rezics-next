import { normalizeReplyText } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Search, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { validBodyQuery } from '../body-read';
import { knowledgeControl } from '../workspace';
import type { PassagePage } from './find';

export function FindForm({ phrase, busy, apply }: { phrase: string; busy: boolean; apply: (value: string) => void }) {
  const [draft, setDraft] = useState(phrase);
  const field = useRef<HTMLInputElement>(null);
  const hint = useId();
  const valid = validBodyQuery(draft) && validBodyQuery(normalizeReplyText(draft));
  function clear() {
    setDraft('');
    if (phrase) apply('');
    field.current?.focus();
  }
  return (
    <form
      className="space-y-2"
      role="search"
      aria-label={m.knowledge_series_title()}
      onSubmit={(event) => {
        event.preventDefault();
        if (valid && !busy) apply(draft.trim());
      }}
    >
      <div className="flex items-center gap-2">
        <Input
          ref={field}
          type="search"
          autoComplete="off"
          spellCheck={false}
          className="ui-touch-target min-w-0 flex-1 [&::-webkit-search-cancel-button]:hidden"
          aria-label={m.knowledge_body_open()}
          placeholder={m.knowledge_backlinks_filter()}
          aria-describedby={hint}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing && !busy) {
              event.preventDefault();
              clear();
            }
          }}
        />
        {(phrase || draft) && (
          <Button
            type="button"
            disabled={busy}
            className={knowledgeControl}
            variant="ghost"
            onClick={clear}
            aria-label={m.header_search_clear()}
          >
            <X aria-hidden />
          </Button>
        )}
        <Button
          type="submit"
          className={knowledgeControl}
          variant={valid ? 'default' : 'outline'}
          disabled={!valid || busy}
        >
          <Search aria-hidden />
          {m.search_submit()}
        </Button>
      </div>
      <p id={hint} className="text-sm leading-relaxed text-muted-foreground empty:hidden">
        {draft.trim() && !valid ? m.knowledge_body_invalid() : null}
      </p>
    </form>
  );
}

function Highlight({ text, query }: { text: string; query: string }) {
  const at = text.toLowerCase().indexOf(query);
  if (at < 0) return <bdi>{text}</bdi>;
  return (
    <bdi>
      {text.slice(0, at)}
      <mark className="rounded-sm bg-primary px-0.5 text-primary-foreground">{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length)}
    </bdi>
  );
}

export function Matches({
  result,
  phrase,
  busy,
  selected,
  select,
  turn,
}: {
  result: PassagePage;
  phrase: string;
  busy: boolean;
  selected: string | undefined;
  select: (block: string) => void;
  turn: (page: number) => void;
}) {
  if (!result.count) return <p className="text-sm text-muted-foreground">{m.knowledge_backlinks_none()}</p>;
  const query = normalizeReplyText(phrase).toLowerCase();
  return (
    <div className="space-y-2">
      <ol className="divide-y divide-border text-sm">
        {result.hits.map(({ block, position, excerpt, context }) => (
          <li key={block}>
            <button
              type="button"
              className="flex min-h-11 w-full cursor-pointer items-baseline gap-3 rounded-sm px-2 py-2 text-start leading-relaxed hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-[current=location]:bg-accent aria-[current=location]:ring-1 aria-[current=location]:ring-ring"
              data-match={block}
              aria-current={selected === block ? 'location' : undefined}
              disabled={busy}
              onClick={() => select(block)}
            >
              <span className="min-w-5 shrink-0 whitespace-nowrap text-end tabular-nums text-muted-foreground">
                <span className="sr-only">{m.knowledge_series_passage({ position })}</span>
                <span aria-hidden>{position}.</span>
              </span>
              <span className="min-w-0">
                <Highlight text={excerpt} query={query} />
                {context && result.hits.some((item) => item.block !== block && item.excerpt === excerpt) && (
                  <span className="block text-xs text-muted-foreground">
                    <bdi>{context}</bdi>
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <CataloguePageNavigation
        page={result.page}
        pages={result.pages}
        disabled={busy}
        labels={{
          navigation: m.reader_find_count({ count: result.count }),
          previous: m.reader_find_earlier(),
          next: m.reader_find_later(),
          page: (value) => m.library_window_number({ page: value }),
        }}
        onPageChange={turn}
      />
    </div>
  );
}
