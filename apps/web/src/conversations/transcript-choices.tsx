import type { Conversation } from '@rezics/document/conversation';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { archiveExcerpt } from './archive-occurrence';
import { help, row } from './common';
import type { TranscriptFile } from './transcript-file';

const pageSize = 5;
type Turn = { source: number; id: string; body: string };
type Exchange = { answer: Turn; prompt?: Turn; missing?: boolean };

// Resolve the nearest human on the original parent path before checking the
// selection. An excluded question must not be replaced with an earlier one.
function exchanges(conversation: Conversation, { text, turns }: TranscriptFile) {
  const roles = new Map(conversation.participants.map(({ id, kind }) => [id, kind]));
  const included = new Map<string, Turn>();
  for (const [i, { source, start }] of turns.entries()) {
    const { id } = conversation.messages[source - 1]!;
    // Skip just the generated heading. Lines that look like headings in the body are ordinary text.
    const body = text.slice(text.indexOf('\n', start) + 1, turns[i + 1]?.start).trim();
    included.set(id, { source, id, body });
  }
  const nearest = new Map<string, string | undefined>();
  const shared = new Set<string>();
  const rows: Exchange[] = [];
  for (const { id, parentId, participantId } of conversation.messages) {
    const role = roles.get(participantId);
    const human = parentId && nearest.get(parentId);
    nearest.set(id, role === 'human' ? id : human);
    const answer = included.get(id);
    if (!answer) continue;
    const prompt = role === 'agent' && human && included.get(human);
    if (prompt) {
      shared.add(prompt.id);
      rows.push({ answer, prompt });
    } else rows.push({ answer, missing: role === 'agent' });
  }
  return { rows: rows.filter(({ answer }) => !shared.has(answer.id)), included };
}

function snippet(turn: Turn, matches: Map<string, RegExpExecArray>) {
  const match = matches.get(turn.id);
  if (!match)
    return turn.body.length > 104 ? turn.body.slice(0, 104).replace(/[\uD800-\uDBFF]$/u, '') + '…' : turn.body;
  const { before, after } = archiveExcerpt(turn.body, match.index, match[0].length);
  return (
    <>
      {before}
      <strong className="text-foreground">{match[0]}</strong>
      {after}
    </>
  );
}

export function TranscriptChoices({
  conversation,
  file,
  source,
  back,
  review,
}: {
  conversation: Conversation;
  file: TranscriptFile;
  source: number;
  back: () => void;
  review: (ids: string[], edit: () => void) => ReactNode;
}) {
  const { rows, included } = useMemo(() => exchanges(conversation, file), [conversation, file]);
  const initial = Math.max(
    0,
    rows.findIndex(({ answer, prompt }) => answer.source === source || prompt?.source === source),
  );
  const [page, setPage] = useState(() => Math.floor(initial / pageSize) + 1);
  const [query, find] = useState('');
  const [only, filter] = useState(false);
  const [chosen, choose] = useState(new Set<string>());
  const [preview, show] = useState<string[]>();
  const labelId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const focus = useRef(rows[initial]?.answer.source);
  const matches = useMemo(() => {
    const hits = new Map<string, RegExpExecArray>();
    if (!query || query.length > 256) return hits;
    const pattern = new RegExp(RegExp.escape(query), 'iu');
    for (const { id, body } of included.values()) {
      const hit = pattern.exec(body);
      if (hit) hits.set(id, hit);
    }
    return hits;
  }, [included, query]);
  const kept = new Set<string>();
  const filtered = rows.filter(({ answer, prompt }) => {
    if (chosen.has(answer.id)) {
      kept.add(answer.id);
      if (prompt) kept.add(prompt.id);
    } else if (only) return false;
    return !query || matches.has(answer.id) || (prompt && matches.has(prompt.id));
  });
  const pages = Math.ceil(filtered.length / pageSize);
  const current = Math.min(page, Math.max(1, pages));
  const visible = filtered.slice((current - 1) * pageSize, current * pageSize);
  useLayoutEffect(() => {
    const area = list.current;
    if (!area) return;
    area.scrollTop = 0;
    const target = area.querySelector<HTMLElement>('[data-source="' + focus.current + '"] [role=checkbox]');
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
    }
    focus.current = undefined;
  }, [current, query, only, preview]);

  if (preview) return review(preview, () => show(undefined));
  return (
    <div className="grid min-w-0 gap-3 wrap-anywhere">
      <p className={help}>{m.conversation_txt_pick_help()}</p>
      <div className="flex min-w-0 items-center gap-2">
        <Input
          type="search"
          className="min-w-0 flex-1"
          autoComplete="off"
          spellCheck={false}
          aria-label={m.conversation_archive_text()}
          placeholder={m.conversation_archive_text()}
          value={query}
          onChange={(event) => {
            find(event.currentTarget.value);
            setPage(1);
          }}
        />
        <Button
          ref={toggle}
          type="button"
          className="ui-control shrink"
          aria-pressed={only}
          variant={only ? 'secondary' : 'outline'}
          onClick={() => {
            filter(!only);
            find('');
            setPage(1);
          }}
        >
          {m.conversation_txt_picked()} ({chosen.size})
        </Button>
      </div>
      <ul
        ref={list}
        className="max-h-[37dvh] min-w-0 divide-y overflow-y-auto overscroll-contain px-1 sm:max-h-[42dvh]"
      >
        {visible.map(({ answer, prompt, missing }) => {
          const label = prompt ? '#' + prompt.source + ' + #' + answer.source : '#' + answer.source;
          return (
            <li key={answer.id} data-source={answer.source}>
              <label className="flex min-w-0 cursor-pointer items-start gap-3 py-2">
                <Checkbox
                  checked={chosen.has(answer.id)}
                  aria-label={label}
                  aria-describedby={labelId + answer.id}
                  className="mt-1"
                  onCheckedChange={(checked) => {
                    const next = new Set(chosen);
                    if (checked) next.add(answer.id);
                    else {
                      next.delete(answer.id);
                      if (only) toggle.current?.focus({ preventScroll: true });
                    }
                    choose(next);
                  }}
                />
                <span id={labelId + answer.id} className="grid min-w-0 flex-1 gap-1">
                  {prompt && (
                    <span className={help}>
                      #{prompt.source} · <bdi>{snippet(prompt, matches)}</bdi>
                    </span>
                  )}
                  <span>
                    #{answer.source} · <bdi>{snippet(answer, matches)}</bdi>
                  </span>
                  {missing && <span className={help}>{m.conversation_txt_no_prompt()}</span>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {!visible.length && (
        <p role="status">
          {query.length > 256
            ? m.knowledge_body_invalid()
            : only && !chosen.size
              ? m.conversation_txt_none()
              : m.editor_workbench_no_matches()}
        </p>
      )}
      <CataloguePageNavigation
        page={current}
        pages={pages}
        onPageChange={setPage}
        labels={{
          navigation: m.conversation_txt_pick(),
          previous: m.av_previous_page(),
          next: m.av_next_page(),
          page: (number) => m.library_import_numbered_page({ number }),
        }}
      />
      <div className={row + ' justify-between'}>
        <Button type="button" variant="outline" onClick={back}>
          {m.conversation_txt_all()}
        </Button>
        <Button
          type="button"
          className="ui-control shrink"
          disabled={!kept.size}
          onClick={() => {
            focus.current = visible[0]?.answer.source;
            show([...included.keys()].filter((id) => kept.has(id)));
          }}
        >
          {m.conversation_txt_review()} · {m.conversation_count({ count: String(kept.size) })}
        </Button>
      </div>
    </div>
  );
}
