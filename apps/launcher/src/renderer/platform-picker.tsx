import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Identifier } from './identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useState } from 'react';
import type { PlatformChoice } from '../shared/library-cloud';

/** Only an explicit search of text entered here may trigger the public catalogue request. */
export function PlatformPicker({
  disabled,
  results,
  search,
  clear,
  choose,
  action,
}: {
  disabled: boolean;
  results: PlatformChoice[] | undefined;
  search(text: string): void;
  clear(): void;
  choose(platform: PlatformChoice): void;
  action(platform: PlatformChoice): string;
}) {
  const peers = identityPeers(
    results ?? [],
    (item) => item.id,
    (item) => [item.title],
  );
  const [term, setTerm] = useState('');
  function submit() {
    if (!disabled && term.trim()) search(term.trim());
  }
  return (
    <>
      <div className="actions" role="search" aria-label="Find platform">
        <Input
          className="max-w-sm"
          type="search"
          name="platform"
          aria-label="Platform name"
          placeholder="Platform name, REZICS link or ID"
          autoComplete="off"
          maxLength={2048}
          value={term}
          disabled={disabled}
          onChange={(event) => {
            setTerm(event.target.value);
            clear();
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            submit();
          }}
        />
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={disabled || !term.trim()}
          onClick={submit}
        >
          Find platform
        </Button>
      </div>
      {results && !results.length && <p role="status">No matching platforms.</p>}
      {results?.map((platform) => (
        <div className="row-item row-content" key={platform.id}>
          <div className="row-text">
            <strong className="wrap-anywhere">
              <bdi>{platform.title}</bdi>
            </strong>
            {peers.has(platform.id) && (
              <Identifier value={platform.id} peers={peers.get(platform.id)} label="Platform" />
            )}
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="ui-control-sm"
            disabled={disabled}
            aria-label={
              peers.has(platform.id)
                ? action(platform) + ' ' + shortenIdentifier(platform.id, peers.get(platform.id))
                : undefined
            }
            onClick={() => choose(platform)}
          >
            {action(platform)}
          </Button>
        </div>
      ))}
    </>
  );
}
