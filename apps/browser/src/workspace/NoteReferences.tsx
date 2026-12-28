import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { useEffect, useRef, useState } from 'react';
import { readLibrary } from './store';
import { accountReferences } from './account-library';
import { Dialog } from './common';
import {
  checkReferences,
  matchesReference,
  referenceText,
  referenceWords,
  sameReference,
  type Reference,
} from './note-references';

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
  portable,
  links,
  available,
  add,
  close,
}: {
  spaceId: string;
  portable?: boolean;
  links: Map<string, Reference>;
  available: Reference[];
  add: (ids: string[]) => void;
  close: () => void;
}) {
  const [query, search] = useState('');
  const [picked, pick] = useState(() => new Map<string, Reference>());
  const [review, showReview] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const choices = [...picked.values()];
  const stale = choices.some((link) => !sameReference(link, links.get(link.id)));
  const reviewing = stale || review;
  const words = referenceWords(query);
  const results = reviewing ? choices : available.filter((link) => matchesReference(link, words));

  useEffect(() => {
    if (reviewing) list.current?.querySelector<HTMLElement>('[role="checkbox"]')?.focus();
    else input.current?.focus();
  }, [reviewing]);

  return (
    <Dialog
      title={reviewing ? 'Selected references' : 'Add references'}
      label={picked.size ? 'Add (' + picked.size + ')' : 'Add'}
      disabled={!picked.size || stale}
      close={close}
      save={async () => {
        if (portable) {
          const workspace = await readLibrary();
          if (workspace.current !== spaceId) throw new Error('Return to the original workspace to add references.');
          const current = accountReferences(
            [],
            workspace.spaces.find((item) => item.id === spaceId),
          );
          if (choices.some((link) => !current.has(link.id)))
            throw new Error('A saved link changed. Review the choices again.');
        } else await checkReferences(spaceId, choices);
        add([...picked.keys()]);
      }}
      formClassName="flex max-h-[calc(85dvh-7.5rem)] flex-col gap-3 md:max-h-[calc(100dvh-10rem)] [&>*:not(.source-links)]:shrink-0"
    >
      {portable && <p>Choose only public sites. Their names and addresses will be saved with this account note.</p>}
      {!reviewing && (
        <Input
          ref={input}
          type="search"
          autoComplete="off"
          spellCheck={false}
          aria-label="Find saved links"
          placeholder={portable ? 'Name or destination' : 'Name, folder or destination'}
          value={query}
          onChange={(event) => search(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || !['ArrowDown', 'Enter'].includes(event.key)) return;
            event.preventDefault();
            list.current?.querySelector<HTMLElement>('[role="checkbox"]')?.focus();
          }}
        />
      )}
      {stale ? (
        <p role="alert">Uncheck changed or removed links before adding the others.</p>
      ) : (
        picked.size > 0 && (
          <div className="actions justify-between">
            <small role="status">
              {reviewing ? picked.size + ' selected' : results.length + (results.length === 1 ? ' match' : ' matches')}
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
      <div
        className="source-links min-w-0 divide-y px-1"
        ref={list}
        key={reviewing ? 'choices' : 'results-' + query}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="checkbox"]')];
          const index = rows.indexOf(event.target as HTMLElement);
          if (index < 0) return;
          event.preventDefault();
          if (event.key === 'ArrowUp' && !index) input.current?.focus();
          else rows[index + (event.key === 'ArrowUp' ? -1 : 1)]?.focus();
        }}
      >
        {results.map((link) => {
          const current = links.get(link.id);
          const issue = !current?.item ? 'Link removed' : !sameReference(link, current) ? 'Link changed' : '';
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
                  if (reviewing) list.current?.querySelector<HTMLElement>('[role="checkbox"]:not(:focus)')?.focus();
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
