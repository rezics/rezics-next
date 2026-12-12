import { useEffect, useRef, useState } from 'react';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import type { BoardItem } from '@rezics/document';
import { coverSrc } from '../../media/cover-src';
import { lookupSubjectCharacters, lookupSubjectPreviews } from '../../subject/preview-lookup';
import { Choice } from '../../subject/artwork-controls';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session';
import { pollSubjectLookup } from '../community-poll-subject';
import { searchContentSubjects } from '../content-subject-search';
import { actionSize, UploadButton, type useBoardUpload } from './settings';

async function search(text: string, signal: AbortSignal): Promise<EntityPickerSubject[]> {
  const exact = pollSubjectLookup(text, location.origin);
  if (exact.kind === 'name') return searchContentSubjects(text, signal);
  if (exact.kind === 'invalid') return [];
  const record = (await lookupSubjectPreviews([exact.subjectId], signal)).get(exact.subjectId);
  return record ? [{ ...record, id: exact.subjectId, typeLabel: record.typeLabel ?? '' }] : [];
}

export function PickSubject({ choose }: { choose: (id: string) => void }) {
  return (
    <EntityPicker
      search={search}
      src={coverSrc}
      label={m.search_label()}
      placeholder={m.board_preview_search()}
      onValueChange={(items) => {
        if (items[0]) choose(items[0].id);
      }}
    />
  );
}

type Source = 'subject' | 'characters' | 'collection' | 'links';

function collectionId(input: string) {
  const id = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  if (id.test(input)) return input.toLowerCase();
  const address = new URL(input, location.origin);
  if (![location.origin, 'https://rezics.com'].includes(address.origin)) return null;
  const key = address.pathname.match(/\/collections\/([^/]+)\/?$/)?.[1];
  return key && id.test(key) ? key.toLowerCase() : null;
}

/** Only IDs from admitted members cross into the new post. Never import private notes, ratings or progress. */
async function candidates(
  source: Source,
  input: string,
  reader: string | null,
  remaining: number,
  signal: AbortSignal,
) {
  const ids: string[] = [];
  let cursor: string | null = null;
  let partial = false;
  for (let index = 0; index < 10; index++) {
    signal.throwIfAborted();
    if (source === 'collection') {
      const id = collectionId(input);
      if (!reader || !id) throw new Error('Invalid collection');
      const { readCollectionPage } = await import('../../library/collection-queries');
      const { collectionResultMatches } = await import('../../library/collection-load');
      const address = { id, ...(cursor ? { cursor } : {}) };
      const page = await readCollectionPage({ data: { ...address, credentialMode: 'session' }, signal });
      if (
        !collectionResultMatches(page, address, 'session', reader) ||
        ('preparing' in page ? page.preparing || page.unavailable : page.memberState && page.memberState !== 'ready')
      )
        throw new Error('Collection unavailable');
      for (const item of page.members) if (item.subject) ids.push(item.subject.id);
      cursor = page.next;
    } else if (source === 'characters') {
      const result = await lookupSubjectCharacters(input, signal, cursor ?? undefined);
      for (const id of result.ids) if (!ids.includes(id)) ids.push(id);
      cursor = result.next;
      partial ||= !result.caughtUp;
    } else {
      for (const link of input.split(/\s+/)) {
        const exact = pollSubjectLookup(link, location.origin);
        if (exact.kind !== 'exact') throw new Error('Invalid Subject link');
        ids.push(exact.subjectId);
      }
    }
    if (!cursor || ids.length >= remaining) break;
  }
  signal.throwIfAborted();
  return { ids: ids.slice(0, remaining), partial: partial || Boolean(cursor) || ids.length > remaining };
}

export function AddItems({
  cell,
  remaining,
  files,
  onAdd,
}: {
  cell: number;
  remaining: number;
  files: ReturnType<typeof useBoardUpload>;
  onAdd: (items: BoardItem[]) => void;
}) {
  const [source, setSource] = useState<Source>('subject');
  const [selected, setSelected] = useState<EntityPickerSubject[]>([]);
  const [input, setInput] = useState('');
  const [phase, setPhase] = useState<'ready' | 'loading' | 'error' | 'partial'>('ready');
  const session = useSession();
  const reader = session.state === 'signed-in' ? (session.subject ?? null) : null;
  const request = useRef<AbortController | null>(null);
  function reset() {
    request.current?.abort();
    setSelected([]);
    setPhase('ready');
  }
  useEffect(() => {
    reset();
    return () => request.current?.abort();
  }, [reader]);
  async function load(value: string) {
    reset();
    const ctrl = new AbortController();
    request.current = ctrl;
    setPhase('loading');
    try {
      const { ids, partial } = await candidates(source, value.trim(), reader, remaining, ctrl.signal);
      const records = await lookupSubjectPreviews(ids, ctrl.signal);
      if (ctrl.signal.aborted) return;
      const next = ids.flatMap((id) => {
        const result = records.get(id);
        return result ? [{ ...result, id, typeLabel: result.typeLabel ?? '' }] : [];
      });
      setSelected(next);
      setPhase(!next.length ? 'error' : partial || next.length !== ids.length ? 'partial' : 'ready');
    } catch {
      if (!ctrl.signal.aborted) setPhase('error');
    }
  }
  const sources = {
    subject: m.home_card_kind_subject(),
    characters: m.character_person_characters(),
    collection: m.bulk_operation_collection(),
    links: m.board_preview_links(),
  };
  return (
    <div className="grid min-w-0 gap-3">
      <Choice
        options={sources}
        label={m.board_preview_source()}
        value={source}
        onChange={(v) => {
          reset();
          setInput('');
          setSource(v);
        }}
      />
      {source === 'characters' ? (
        <>
          <p>{m.board_preview_characters()}</p>
          <PickSubject choose={(id) => void load(id)} />
        </>
      ) : source !== 'subject' ? (
        <div className="flex gap-2">
          <Input
            aria-label={sources[source]}
            placeholder={source === 'collection' ? m.board_preview_collection() : m.board_preview_links()}
            maxLength={64000}
            value={input}
            onChange={(e) => {
              reset();
              setInput(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && input.trim()) {
                e.preventDefault();
                void load(input);
              }
            }}
          />
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={!input.trim() || phase === 'loading'}
            onClick={() => void load(input)}
          >
            {m.authored_preview_step()}
          </Button>
        </div>
      ) : null}
      {phase === 'loading' ? <p role="status">{m.candidate_loading()}</p> : null}
      {phase === 'error' ? <p role="alert">{m.board_preview_import_failed()}</p> : null}
      {phase === 'partial' || selected.length > remaining ? (
        <p role="status">{m.board_preview_partial({ count: remaining })}</p>
      ) : null}
      {source === 'subject' || selected.length ? (
        <EntityPicker
          multiple
          search={search}
          value={selected}
          onValueChange={setSelected}
          src={coverSrc}
          label={m.search_label()}
          placeholder={m.board_preview_search()}
        />
      ) : null}
      <div className="sticky bottom-0 flex flex-wrap justify-between gap-2 bg-popover py-2">
        <UploadButton
          files={files}
          onAdd={(upload) => onAdd([{ key: crypto.randomUUID(), cell, label: m.editor_image(), style: { upload } }])}
        />
        <Button
          className="ui-control"
          type="button"
          disabled={!selected.length || selected.length > remaining || files.busy || phase === 'loading'}
          onClick={() => onAdd(selected.map((item) => ({ key: crypto.randomUUID(), cell, subjectId: item.id })))}
        >
          {m.board_preview_add({ count: selected.length })}
        </Button>
      </div>
    </div>
  );
}
