import { inferenceReplyLimit } from '@rezics/operations/inference';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { EditableCollectionPage } from '../reader/collection-load';
import { CollectionLinkCopy } from '../reader/collection-member-details';
import { listContext, listReadRequest, readListSelection, type ListOrder, type OrderEntry } from './list-order';

export function ListOrderHost({
  source,
  entries,
  current,
  onReview,
}: {
  source: EditableCollectionPage;
  entries: OrderEntry[];
  current: () => boolean;
  onReview: (proposal: ListOrder) => void;
}) {
  const [ticket] = useState(() => crypto.randomUUID().replaceAll('-', ''));
  const [reply, setReply] = useState('');
  const [invalid, setInvalid] = useState(false);
  const request = listReadRequest(source, entries, ticket);
  const field = useRef<HTMLTextAreaElement>(null);
  if (!request) return <p role="alert">{m.ai_handoff_unavailable()}</p>;
  return (
    <div className="grid min-w-0 gap-2">
      <p>{m.ai_handoff_list_approved()}</p>
      <p className="text-muted-foreground">
        {entries.length ? m.ai_handoff_list_pages() : m.ai_handoff_list_read_only()}
      </p>
      <Textarea
        ref={field}
        className="max-h-32 font-mono"
        readOnly
        spellCheck={false}
        aria-label={m.ai_handoff_list_source()}
        value={request}
      />
      <CollectionLinkCopy
        label={m.ai_handoff_list_copy()}
        copiedLabel={m.ai_handoff_list_copied()}
        unavailableLabel={m.ai_handoff_list_copy_failed()}
        write={async () => {
          if (!current()) throw new Error('List selection retired');
          try {
            await navigator.clipboard.writeText(request);
          } catch (error) {
            if (current()) {
              field.current?.focus();
              field.current?.select();
            }
            throw error;
          }
        }}
      />
      {entries.length > 0 && (
        <>
          <label className="grid min-w-0 gap-1">
            {m.ai_handoff_list_return()}
            <Textarea
              autoComplete="off"
              spellCheck={false}
              className="max-h-32 font-mono"
              value={reply}
              maxLength={inferenceReplyLimit + 1}
              aria-invalid={invalid}
              onChange={(event) => {
                setInvalid(false);
                setReply(event.currentTarget.value);
              }}
            />
          </label>
          {invalid && (
            <p role="alert" className="text-destructive">
              {m.ai_handoff_list_invalid()}
            </p>
          )}
          <Button
            type="button"
            className="ui-control justify-self-start"
            variant="outline"
            disabled={!reply.trim()}
            onClick={() => {
              const result = readListSelection(listContext(source.revision, entries), ticket, reply);
              if (result && current()) onReview(result);
              else setInvalid(true);
            }}
          >
            {m.feeds_ai_apply()}
          </Button>
        </>
      )}
    </div>
  );
}
