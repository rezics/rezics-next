import { useRef, useState, useSyncExternalStore } from 'react';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import type { BoardItem } from '@rezics/document';
import { coverSrc } from '../../media/cover-src';
import { browserSessionOwner } from '../../reader/lifetime/index';
import { getLocale } from '../../paraglide/runtime.js';
import { Choice } from '../../subject/artwork-controls';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session';
import { ImportPicker } from './picker-review';
import type { ImportSource } from './picker-source';
import { searchSubjectChoices } from '../../subject/choice-search';
import { UploadButton, type useBoardUpload } from './settings';

export function PickSubject({ choose }: { choose: (id: string) => void }) {
  return (
    <EntityPicker
      search={searchSubjectChoices}
      src={coverSrc}
      label={m.search_label()}
      placeholder={m.board_preview_search()}
      onValueChange={(items) => {
        if (items[0]) choose(items[0].id);
      }}
    />
  );
}

type PickerProps = {
  cell: number;
  remaining: number;
  files: ReturnType<typeof useBoardUpload>;
  onAdd: (items: BoardItem[]) => void;
};

export function AddItems(props: PickerProps) {
  const session = useSession();
  const reader = session.state === 'signed-in' ? (session.subject ?? null) : null;
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  return <ItemPicker key={JSON.stringify([reader, owner.revision, getLocale()])} reader={reader} {...props} />;
}

function ItemPicker({ reader, cell, remaining, files, onAdd }: PickerProps & { reader: string | null }) {
  const [source, setSource] = useState<'subject' | ImportSource['kind']>('subject');
  const [selected, setSelected] = useState<EntityPickerSubject[]>([]);
  const [input, setInput] = useState('');
  const [review, setReview] = useState<ImportSource>();
  const field = useRef<HTMLInputElement>(null);

  function load(value: string) {
    if (source === 'subject' || files.busy || (source === 'collection' && !reader)) return;
    setReview({ kind: source, input: value.trim(), reader });
  }
  function add(ids: string[]) {
    if (ids.length && ids.length <= remaining && !files.busy)
      onAdd(ids.map((subjectId) => ({ key: crypto.randomUUID(), cell, subjectId })));
  }
  if (review) {
    return (
      <ImportPicker
        source={review}
        remaining={remaining}
        onAdd={add}
        back={() => {
          setReview(undefined);
          requestAnimationFrame(() => field.current?.focus());
        }}
      />
    );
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
          if (v === source) return;
          setSelected([]);
          setInput('');
          setSource(v);
        }}
      />
      {source === 'characters' ? (
        <>
          <p>{m.board_preview_characters()}</p>
          <PickSubject choose={load} />
        </>
      ) : source === 'collection' && !reader ? (
        <p role="status">{m.rank_import_sign_in()}</p>
      ) : source !== 'subject' ? (
        <div className="flex gap-2">
          <Input
            ref={field}
            aria-label={sources[source]}
            placeholder={source === 'collection' ? m.board_preview_collection() : m.board_preview_links()}
            maxLength={64000}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && input.trim()) {
                e.preventDefault();
                load(input);
              }
            }}
          />
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={!input.trim() || files.busy}
            onClick={() => load(input)}
          >
            {m.authored_preview_step()}
          </Button>
        </div>
      ) : null}
      {selected.length > remaining ? <p role="status">{m.rank_import_limit({ count: remaining })}</p> : null}
      {source === 'subject' ? (
        <EntityPicker
          multiple
          search={searchSubjectChoices}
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
        {source === 'subject' ? (
          <Button
            className="ui-control"
            type="button"
            disabled={!selected.length || selected.length > remaining || files.busy}
            onClick={() => add(selected.map((item) => item.id))}
          >
            {selected.length === 1 ? m.rank_import_one() : m.board_preview_add({ count: selected.length })}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
