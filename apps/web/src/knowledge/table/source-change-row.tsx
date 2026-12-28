import { useRef, useState } from 'react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ReferencePassages } from '../reference-passages';
import { knowledgeControl } from '../workspace';
import type { TableCopy } from './copy';
import { NoteIdentity } from './note-review';
import type { RowReference } from './records';
import { canCopy, type Cited, type Changed, type Replacement } from './source-comparison';
import { sourceCopy } from './source-copy';

function Text({ text }: { text: string }) {
  return (
    <p dir="auto" tabIndex={0} className="max-h-44 overflow-auto whitespace-pre-wrap leading-relaxed">
      {text || '—'}
    </p>
  );
}

function Differences({ changes }: { changes: Changed['differences'] }) {
  const [index, setIndex] = useState(0);
  const pair = changes[index];
  if (!pair) return <p>{m.knowledge_public_compare_match()}</p>;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <strong role="status">{m.rwkbblocks_difference({ current: index + 1, total: changes.length })}</strong>
        {pair.reordered && <span>{m.rwkbblocks_order()}</span>}
        {changes.length > 1 && (
          <>
            <Button
              variant="outline"
              className={knowledgeControl}
              disabled={!index}
              onClick={() => setIndex(index - 1)}
            >
              {m.knowledge_public_compare_previous()}
            </Button>
            <Button
              variant="outline"
              className={knowledgeControl}
              disabled={index + 1 === changes.length}
              onClick={() => setIndex(index + 1)}
            >
              {m.rwkbblocks_next()}
            </Button>
          </>
        )}
      </div>
      <div key={index} className="grid gap-3 @lg:grid-cols-2">
        {[pair.left, pair.right].map((side, i) => (
          <div key={i} className="min-w-0">
            <p className="text-muted-foreground">
              {i === 0 ? m.knowledge_reference_exact() : m.knowledge_private_native_version()}{' '}
              {side && ' · ' + m.rwkbblocks_position({ position: side.position })}
            </p>
            <Text text={side?.block.join(' … ') ?? ''} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function SourceChangeRow({
  row,
  copy,
  result,
  choice,
  change,
}: {
  row: Cited;
  copy: TableCopy;
  result: Changed;
  choice: Replacement | undefined;
  change: (choice?: Replacement) => void;
}) {
  const locale = getLocale();
  const words = sourceCopy[locale];
  const { blockId } = row.reference.target;
  const missing = !!blockId && !result.after;
  const [choosing, setChoosing] = useState(missing);
  const [selected, setSelected] = useState<string>();
  const picker = useRef<HTMLButtonElement>(null);
  const other = result.alternatives?.items.find((item) => item.id === selected);
  const passage = other?.id ?? (missing ? undefined : blockId);
  const after = other?.text ?? result.after;
  const contexts = [result.preceding, other ? other.preceding : result.latestPreceding];
  // Equality permits offering a separate edit. The finding can also be the author's own words.
  const matching = !!result.before && row.finding === result.before && !!after && after !== result.before;
  const replacement: RowReference = {
    notebookId: row.reference.notebookId,
    target: { ...result.target, ...(passage ? { blockId: passage } : {}) },
  };
  const ids = [row.reference.target.revisionId, result.target.revisionId];
  return (
    <div className="space-y-3">
      <div className="grid gap-4 @lg:grid-cols-2">
        {[row.reference, replacement].map((note, i) => (
          <div key={i} className="min-w-0 space-y-1">
            <p className="text-muted-foreground">
              {i === 0 ? words.cited : m.knowledge_private_native_version()} ·{' '}
              <bdi>{shortenIdentifier(ids[i]!, ids)}</bdi>
            </p>
            <p className="font-semibold">
              <bdi>{i === 0 ? result.previousTitle : result.title}</bdi>
            </p>
            {blockId && (i === 0 || after) && (
              <p className="text-muted-foreground">
                {contexts[i] ? (
                  <>
                    {words.preceding} · <bdi className="text-foreground">{contexts[i]}</bdi>
                  </>
                ) : (
                  words.noPreceding
                )}
              </p>
            )}
            <p className="text-muted-foreground">
              {!blockId
                ? m.knowledge_reference_whole()
                : i === 1 && other
                  ? words.selected
                  : m.knowledge_public_compare_passage()}
            </p>
            <Text text={i === 0 ? result.before : after} />
            <NoteIdentity note={note} />
          </div>
        ))}
      </div>
      {blockId ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {!other && (
            <p>
              {missing
                ? m.knowledge_public_compare_no_text()
                : result.before !== after
                  ? words.changed
                  : result.contextChanged
                    ? words.sameText
                    : m.knowledge_history_unchanged()}
            </p>
          )}
          {result.contextChanged && !other && <strong>{words.contextChanged}</strong>}
          {result.alternatives && (
            <Button
              ref={picker}
              className={knowledgeControl}
              variant="outline"
              aria-expanded={choosing}
              onClick={() => setChoosing(!choosing)}
            >
              {m.knowledge_block_citation_choose()}
            </Button>
          )}
        </div>
      ) : (
        <Differences changes={result.differences} />
      )}
      {result.alternatives && choosing && (
        <ReferencePassages
          passages={result.alternatives}
          locale={locale}
          anchor={blockId}
          sameRevision={false}
          choose={(id) => {
            setSelected(id);
            setChoosing(false);
            change();
            picker.current?.focus();
          }}
        />
      )}
      <div className="flex flex-wrap items-baseline gap-x-2">
        <strong>{copy.finding}</strong>
        <bdi className="whitespace-pre-wrap">{row.finding || '—'}</bdi>
      </div>
      {matching && <p className="font-medium">{words.match}</p>}
      <div className="flex flex-wrap gap-x-6">
        <label className="flex min-h-11 cursor-pointer items-center gap-2">
          <Checkbox
            checked={!!choice}
            disabled={missing && !other}
            onCheckedChange={(on) => change(on ? { reference: replacement } : undefined)}
          />
          {words.replace} · #{row.id}
        </label>
        {matching && canCopy(after) && (
          <label className="flex min-h-11 cursor-pointer items-center gap-2">
            <Checkbox
              checked={choice?.finding !== undefined}
              disabled={!choice}
              onCheckedChange={(on) => change({ reference: replacement, ...(on ? { finding: after } : {}) })}
            />
            {words.copy} · #{row.id}
          </label>
        )}
      </div>
    </div>
  );
}
