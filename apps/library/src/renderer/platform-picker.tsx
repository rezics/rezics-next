import { gameCue } from './game-cue';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { firstPickerPage as start, pickerPages, type PickerPosition } from '@rezics/ui/entity-picker-pages';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useLayoutEffect, useRef, useState } from 'react';
import type { CataloguePage, PlatformChoice } from '../shared/library-cloud';
import type { useAction } from './actions';
import { Identifier } from './identifier';

type Page = CataloguePage & PickerPosition;

/** Installed titles and platforms require deliberate searches, including on a private shelf. */
export function CataloguePicker({
  gameField,
  keepPageOnChoose,
  disabled,
  run,
  search,
  clear,
  choose,
  action,
}: {
  gameField?: string;
  keepPageOnChoose?: boolean;
  disabled: boolean;
  run: ReturnType<typeof useAction>['run'];
  search(text: string, cursor?: string): Promise<CataloguePage>;
  clear?(): void;
  choose(item: PlatformChoice, showReference: boolean): void;
  action(item: PlatformChoice): string;
}) {
  const [term, setTerm] = useState('');
  const [page, setPage] = useState<Page>();
  const [pending, setPending] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const firstResult = useRef<HTMLDivElement>(null);
  const restore = useRef(false);
  const name = gameField ? 'game' : 'platform';
  const paged = page && (page.next !== null || page.number > 1);
  const peers = identityPeers(
    page?.matches ?? [],
    (item) => item.id,
    (item) => [item.title],
  );
  useLoadingFeedback(pending, 'activity');
  useLayoutEffect(() => {
    if (!disabled && restore.current) {
      restore.current = false;
      input.current?.focus();
      firstResult.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  });

  function reset() {
    setPage(undefined);
    clear?.();
  }
  function submit(position = start) {
    if (disabled || !term.trim()) return;
    void run(async () => {
      setPending(true);
      try {
        const cursor = position.cursors.at(-1);
        const result = await (cursor ? search(term.trim(), cursor) : search(term.trim()));
        if (result.next && position.cursors.includes(result.next)) {
          reset();
          throw new Error('Restart the catalogue search.');
        }
        setPage({ ...result, ...position });
      } finally {
        restore.current = true;
        setPending(false);
      }
    });
  }
  const { previous, following: next } = pickerPages(page, page?.next);
  return (
    <div className="grid min-w-0 gap-2" role="search" aria-label={'Find ' + name} aria-busy={pending}>
      <div className="actions">
        <Input
          ref={input}
          className="min-w-0 flex-1 basis-48"
          type="search"
          id={gameField}
          name={gameField ? undefined : 'platform'}
          aria-label={gameField ? undefined : 'Platform name'}
          placeholder={(gameField ? 'Game title' : 'Platform name') + ', REZICS link or ID'}
          autoComplete="off"
          maxLength={2048}
          value={term}
          disabled={disabled}
          onChange={(event) => {
            setTerm(event.target.value);
            reset();
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Escape' && page) {
              event.preventDefault();
              event.stopPropagation();
              reset();
              return;
            }
            const target =
              event.key === 'Enter'
                ? start
                : event.key === 'PageDown'
                  ? next
                  : event.key === 'PageUp'
                    ? previous
                    : undefined;
            if (!target) return;
            event.preventDefault();
            submit(target);
          }}
        />
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={disabled || !term.trim()}
          onClick={() => submit()}
        >
          Find {name}
        </Button>
      </div>
      {paged && (
        <nav className="actions" aria-label={'Find ' + name + ' pages'}>
          <span className="muted" role="status">
            Page {page.number}
          </span>
          {previous && (
            <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => submit(previous)}>
              {previous.number === 1 && page.number > 2 ? 'First page' : 'Previous page'}
            </Button>
          )}
          {next && (
            <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => submit(next)}>
              Next page
            </Button>
          )}
        </nav>
      )}
      {page && !page.matches.length && (
        <div ref={firstResult} role="status" className="scroll-mb-3">
          {paged ? 'No matches on this page.' : 'No matching ' + name + 's.'}
        </div>
      )}
      {page?.matches.map((item, index) => {
        const group = peers.get(item.id);
        const reference = paged ? item.id : group && shortenIdentifier(item.id, group);
        return (
          <div className="row-item row-content scroll-mb-3" key={item.id} ref={index === 0 ? firstResult : undefined}>
            <div className="row-text">
              <strong className="wrap-anywhere">
                <bdi>{item.title}</bdi>
              </strong>
              {gameCue(item) && <bdi className="muted">{gameCue(item)}</bdi>}
              {item.description && <bdi className="muted">{item.description}</bdi>}
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="ui-control-sm h-auto max-w-full whitespace-normal wrap-anywhere"
              disabled={disabled}
              aria-label={[action(item), gameField && item.title, gameCue(item), reference, item.description]
                .filter(Boolean)
                .join(' ')}
              onClick={() => {
                choose(item, !!reference);
                if (gameField && !keepPageOnChoose) {
                  setTerm('');
                  reset();
                  input.current?.focus();
                }
              }}
            >
              {action(item)}
            </Button>
            {reference && (
              <Identifier
                className="basis-full"
                value={item.id}
                peers={group}
                full={!!paged}
                label={gameField ? 'Catalogue game' : 'Platform'}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
