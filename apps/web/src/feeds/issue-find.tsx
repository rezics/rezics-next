import { Menu } from '@rezics/ui/menu';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowLeft, Search, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';

export type IssueQuery = { phrase: string; author: string; titleWords: boolean };

// Compare only titles supplied by the current reader. Leave misses in the page for cursor validation.
export function matchTitle(phrase: string) {
  const words = [...new Set(phrase.normalize('NFC').toLowerCase().split(' '))];
  return (title: string) => {
    const text = title.normalize('NFC').toLowerCase();
    return words.every((word) => text.includes(word));
  };
}

type Props = {
  ids: string[];
  authorName: (id: string) => string;
  applied: IssueQuery | undefined;
  submit: (query: IssueQuery) => void;
  leave: () => void;
};

const empty: IssueQuery = { phrase: '', author: '', titleWords: false };

export function IssueFind({ ids, authorName, applied, submit, leave }: Props) {
  const [draft, edit] = useState(applied ?? empty);
  const label = draft.titleWords ? m.feeds_issuefind_words() : m.feeds_queue_find();
  return (
    <>
      <form
        role="search"
        aria-label={m.feeds_queue_title()}
        className="mt-2 grid min-w-0 gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const phrase = draft.phrase.trim().replace(/\s+/gu, ' ');
          if (!phrase && !draft.author) return;
          const next = { ...draft, phrase, titleWords: !!phrase && draft.titleWords };
          edit(next);
          submit(next);
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Input
            type="search"
            aria-label={label}
            placeholder={label}
            autoComplete="off"
            className="min-w-0 flex-1"
            maxLength={96}
            value={draft.phrase}
            onChange={(event) => {
              edit({ ...draft, phrase: event.target.value });
            }}
          />
          <Menu
            title={m.feeds_issuefind_options()}
            trigger={
              <Button
                type="button"
                size="icon"
                className="ui-touch-target"
                aria-label={m.feeds_issuefind_options()}
                title={m.feeds_issuefind_options()}
                variant={draft.author || draft.titleWords ? 'secondary' : 'ghost'}
              >
                <SlidersHorizontal aria-hidden />
              </Button>
            }
            content={
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                <ChoiceField
                  wrap
                  className="w-auto flex-1 basis-32"
                  aria-label={m.feeds_issuefind_author()}
                  value={draft.author}
                  items={[
                    { value: '', label: m.feeds_issuefind_all() },
                    ...ids.map((id) => ({ value: id, label: authorName(id) })),
                  ]}
                  onValueChange={(author) => edit({ ...draft, author })}
                />
                <label className="ui-control flex min-w-0 cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    checked={draft.titleWords}
                    onCheckedChange={(checked) => edit({ ...draft, titleWords: checked === true })}
                  />
                  {m.feeds_issuefind_words()}
                </label>
              </div>
            }
          />
          <Button
            type="submit"
            variant="outline"
            className="ui-control max-[26rem]:px-3"
            title={m.search_submit()}
            disabled={!draft.phrase.trim() && !draft.author}
          >
            <Search aria-hidden />
            <span className="max-[26rem]:sr-only">{m.search_submit()}</span>
          </Button>
        </div>
        {draft.author && (
          <p className="text-sm text-muted-foreground">
            {m.feeds_issuefind_author()} · <bdi>{authorName(draft.author)}</bdi>
          </p>
        )}
      </form>
      {applied && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <Button
            className="ui-control"
            size="sm"
            variant="ghost"
            onClick={() => {
              edit(empty);
              leave();
            }}
          >
            <ArrowLeft aria-hidden />
            {m.feeds_queue_return()}
          </Button>
          <span className="min-w-0 flex-1 basis-40 wrap-anywhere">
            {!applied.phrase
              ? authorName(applied.author)
              : applied.author
                ? m.feeds_issuefind_scope({ phrase: applied.phrase, author: authorName(applied.author) })
                : m.feeds_queue_scope({ phrase: applied.phrase })}
            {applied.titleWords && <> · {m.feeds_issuefind_words()}</>}
          </span>
        </div>
      )}
    </>
  );
}
