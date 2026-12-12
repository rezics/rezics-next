import { documentTextOutsideSpoilers } from '@rezics/document';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useId, useMemo, useRef, useState, type MouseEvent, type RefObject } from 'react';
import type { PageAuthors } from '../identity/read';
import { m } from '../paraglide/messages.js';
import type { ConversationPageModel } from './conversation-page-model';
import { ConversationInspection } from './conversation-presentation';
import type { ThreadPost } from './thread-page';

export type ConversationFindPage = {
  posts: ReadonlyMap<string, ThreadPost>;
  authors: PageAuthors;
};

function normalized(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
}

/** Match the current published writing only. Never inspect the mounted editors, actions or previews. */
export function ConversationFind({
  model,
  page: { posts, authors },
  inputRef,
  onJump,
}: {
  model: ConversationPageModel;
  page: ConversationFindPage;
  inputRef: RefObject<HTMLInputElement | null>;
  onJump: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const id = useId();
  const firstMatch = useRef<HTMLAnchorElement>(null);
  const [text, setText] = useState('');
  const [participant, setParticipant] = useState('');
  const { entries, participants } = useMemo(() => {
    const people = new Map<string, { value: string; label: string }>();
    const entries = model.rows.flatMap((row) => {
      const post = posts.get(row.id);
      if (!row.readable || post?.availability !== 'available') return [];
      const author = post.authorId && authors?.[post.authorId];
      let value = '';
      if (author && author.state !== 'deleted' && author.id === post.authorId) {
        const label = [author.displayName, author.handle && `@${author.handle}`].filter(Boolean).join(' ').trim();
        if (label) {
          // The first public position distinguishes namesakes without putting account IDs in the select.
          if (!people.has(author.id)) people.set(author.id, { value: String(row.index + 1), label });
          value = people.get(author.id)!.value;
        }
      }
      return [{ row, body: post.body, participant: value }];
    });
    return { entries, participants: [...people.values()] };
  }, [model, posts, authors]);
  const query = normalized(text);
  const searchText = Boolean(query);
  // Avoid traversing documents until the reader types. Each run ends at spoilers and non-text nodes.
  const runs = useMemo(
    () => (searchText ? entries.map(({ body }) => documentTextOutsideSpoilers(body).map(normalized)) : []),
    [entries, searchText],
  );
  const matches = query || participant
    ? entries.filter(
        (entry, index) =>
          (!participant || entry.participant === participant) &&
          (!query || runs[index]?.some((run) => run.includes(query))),
      )
    : [];
  return (
    <ConversationInspection label={m.thread_find_title()} className="max-w-full open:basis-full">
      <div role="search" aria-label={m.thread_find_title()} className="min-w-0 space-y-2">
        <p id={`${id}-scope`} className="text-xs leading-relaxed text-muted-foreground">
          {m.thread_find_scope()}
        </p>
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <Field className="min-w-0 flex-[2_1_14rem] gap-1">
            <FieldLabel htmlFor={id}>{m.thread_find_text()}</FieldLabel>
            <Input
              id={id}
              ref={inputRef}
              type="search"
              autoComplete="off"
              aria-describedby={`${id}-scope`}
              className="pointer-coarse:min-h-11"
              value={text}
              onChange={(event) => setText(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                event.preventDefault();
                firstMatch.current?.click();
              }}
            />
          </Field>
          {participants.length > 0 ? (
            <Field className="min-w-0 flex-[1_1_12rem] gap-1">
              <FieldLabel htmlFor={`${id}-participant`}>{m.thread_find_participant()}</FieldLabel>
              <NativeSelect
                id={`${id}-participant`}
                className="w-full max-w-full pointer-coarse:[&_select]:min-h-11"
                value={participant}
                onChange={(event) => setParticipant(event.currentTarget.value)}
              >
                <NativeSelectOption value="">{m.thread_find_any()}</NativeSelectOption>
                {participants.map(({ value, label }) => (
                  <NativeSelectOption key={value} value={value}>
                    {label} · #{value}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          ) : null}
          {text || participant ? (
            <Button
              type="button"
              variant="ghost"
              className="h-auto min-h-9 max-w-full whitespace-normal pointer-coarse:min-h-11"
              onClick={() => {
                setText('');
                setParticipant('');
                inputRef.current?.focus();
              }}
            >
              {m.thread_find_clear()}
            </Button>
          ) : null}
        </div>
        <p role="status" className="text-xs text-muted-foreground">
          {query || participant ? m.thread_find_count({ count: matches.length }) : null}
        </p>
        {matches.length > 0 ? (
          <div className="flex min-w-0 flex-wrap gap-1">
            {matches.map(({ row }, index) => (
              <a
                key={row.key}
                ref={index === 0 ? firstMatch : undefined}
                href={`#${row.anchorId}`}
                aria-label={m.thread_branch_position({ position: row.index + 1 })}
                className={buttonVariants({
                  size: 'sm',
                  variant: 'outline',
                  className: 'min-h-9 tabular-nums pointer-coarse:min-h-11 pointer-coarse:min-w-11',
                })}
                onClick={onJump}
              >
                #{row.index + 1}
              </a>
            ))}
          </div>
        ) : null}
      </div>
    </ConversationInspection>
  );
}
