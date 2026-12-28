import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { useRef, useState } from 'react';
import { Dialog } from './common';
import { checkReferences, matchesReference, referenceText, sameReference, type Reference } from './note-references';

export function ReferenceLabel({ link }: { link: Reference }) {
  return (
    <span className="grid min-w-0 gap-0.5 text-start leading-snug whitespace-normal wrap-anywhere">
      <bdi className="font-medium">{link.name}</bdi>
      {link.detail && <small dir="auto">{link.detail}</small>}
      {link.code && (
        <code className="text-xs" dir="ltr">
          {link.code}
        </code>
      )}
    </span>
  );
}

export function AddReferences({
  spaceId,
  links,
  add,
  close,
}: {
  spaceId: string;
  links: Map<string, Reference>;
  add: (ids: string[]) => void;
  close: () => void;
}) {
  const [query, search] = useState('');
  const [picked, pick] = useState(new Map<string, Reference>());
  const [review, showReview] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const choices = [...picked.values()];
  const stale = choices.some((link) => !sameReference(link, links.get(link.id)));
  const reviewing = stale || review;
  const words = query
    .toLowerCase()
    .split(/[\s/]+/)
    .filter(Boolean);
  const results = reviewing ? choices : [...links.values()].filter((link) => matchesReference(link, words));

  return (
    <Dialog
      title="Add references"
      label={picked.size ? 'Add (' + picked.size + ')' : 'Add'}
      disabled={!picked.size || stale}
      close={close}
      save={async () => {
        await checkReferences(spaceId, choices);
        add([...picked.keys()]);
      }}
      formClassName="gap-3"
    >
      <Input
        ref={input}
        type="search"
        autoComplete="off"
        spellCheck={false}
        aria-label="Find saved links"
        placeholder="Name, folder or destination"
        value={query}
        onChange={(event) => {
          search(event.target.value);
          showReview(false);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || !['ArrowDown', 'Enter'].includes(event.key)) return;
          event.preventDefault();
          list.current?.querySelector<HTMLElement>('[role="checkbox"]')?.focus();
        }}
      />
      {stale ? (
        <p role="alert">Uncheck changed or removed links before adding the others.</p>
      ) : (
        picked.size > 0 && (
          <div className="actions justify-between">
            <small role="status">
              {reviewing ? 'Selected links' : results.length + (results.length === 1 ? ' match' : ' matches')}
            </small>
            <Button
              type="button"
              size="sm"
              className="ui-control-sm"
              variant="outline"
              onClick={() => showReview(!review)}
            >
              {reviewing ? 'Back to results' : 'Show selected (' + picked.size + ')'}
            </Button>
          </div>
        )
      )}
      <div className="source-links min-w-0 divide-y px-1" ref={list} key={reviewing ? 'choices' : 'results-' + query}>
        {results.map((link) => {
          const current = links.get(link.id);
          const issue = !current ? 'Link removed' : !sameReference(link, current) ? 'Link changed' : '';
          return (
            <Label key={link.id} className="grid min-w-0 leading-snug">
              <Checkbox
                aria-label={referenceText(link) + (issue ? ' · ' + issue : '')}
                checked={picked.has(link.id)}
                onFocus={(event) => event.target.closest('label')?.scrollIntoView({ block: 'nearest' })}
                onCheckedChange={(checked) => {
                  const next = new Map(picked);
                  if (checked) next.set(link.id, link);
                  else next.delete(link.id);
                  pick(next);
                  if (!next.size) showReview(false);
                  if (reviewing) input.current?.focus();
                }}
              />
              <span className="min-w-0">
                <ReferenceLabel link={link} />
                {issue && <span className="text-xs text-destructive">{issue}</span>}
              </span>
            </Label>
          );
        })}
        {!results.length && <p role="status">No saved links match this search.</p>}
      </div>
    </Dialog>
  );
}
