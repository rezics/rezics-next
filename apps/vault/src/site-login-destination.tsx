import { useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import type { State, View } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import type { Draft } from './editor';
import { ItemAudience } from './item-audience';
import { useItemList } from './item-list';
import { itemAudience, writable } from './model';
import { blocked } from './site-exceptions';
import { CancelPrompt, Prompt, useClient } from './ui';

export function destinations(state: State) {
  const profile = state.profileId;
  if (state.locked || !profile || state.delegation) return [];
  return state.vaults.filter((view) => writable(view, profile));
}

export function AddSiteLogin({
  site,
  state,
  views,
  current,
  active,
  edit,
  createVault,
  disabled,
}: {
  site: string;
  state: State;
  views: View[];
  current?: View;
  active: () => boolean;
  edit: (draft: Draft) => void;
  createVault?: () => void;
  disabled: boolean;
}) {
  const client = useClient();
  const [item, setItem] = useState('');
  const [changed, setChanged] = useState(false);
  const list = useItemList(5);

  const profile = state.profileId!;
  function close() {
    setItem('');
    setChanged(false);
    list.update('');
  }
  function ambiguous(view: View, id: string) {
    const audience = itemAudience(view, profile, id);
    return views.some((other) => {
      if (other === view || other.name !== view.name) return false;
      const candidate = itemAudience(other, profile, id);
      return candidate.readers === audience.readers && candidate.standby === audience.standby;
    });
  }
  function choose(view: View, id: string) {
    if (document.hidden || document.documentElement.hasAttribute('data-vault-covered') || !active()) return;
    const latest = client.snapshot();
    const { id: vault, epoch } = view.directory;
    const target = destinations(latest).find((candidate) => candidate.directory.id === vault);
    if (
      !target ||
      latest.profileId !== profile ||
      blocked(latest, site) ||
      target.directory.epoch !== epoch ||
      itemAudience(target, profile, id).key !== itemAudience(view, profile, id).key
    ) {
      setItem(id);
      setChanged(true);
      return;
    }
    edit({
      item: id,
      parents: [],
      value: { kind: 'login', title: new URL(site).host, url: site },
      site: { vault, epoch, origin: site, showVaultId: ambiguous(view, id) },
    });
  }
  function start() {
    if (!active()) return;
    const id = crypto.randomUUID();
    const only = views[0];
    if (views.length === 1 && only && current?.directory.id === only.directory.id) {
      const audience = itemAudience(only, profile, id);
      if (!audience.readers && !audience.standby) return choose(only, id);
    }
    setItem(id);
  }
  const searchable = views.length > 5;
  const filtered = searchable
    ? views.filter(
        (view) =>
          view.name.toLocaleLowerCase().includes(list.query) ||
          (ambiguous(view, item) && view.directory.id.includes(list.query)),
      )
    : views;
  return (
    <>
      {views.length > 0 ? (
        <Button variant="outline" disabled={disabled} onClick={start}>
          Add login for this site
        </Button>
      ) : (
        state.vaults.length > 0 &&
        createVault && (
          <Button variant="outline" onClick={createVault}>
            Create vault
          </Button>
        )
      )}
      {item && (
        <Prompt
          title="Choose a vault"
          description={<bdi className="font-semibold text-foreground wrap-anywhere">{site}</bdi>}
          close={close}
        >
          <section className="grid gap-3">
            <p>Choose who can read this password.</p>
            {current && !writable(current, profile) && (
              <p className="text-sm text-muted-foreground">
                <bdi>{current.name}</bdi> doesn’t allow new items. Choose another vault.
              </p>
            )}
            {changed && <p role="alert">Vault access changed. Check the destination again.</p>}
            {searchable && list.input('Search vaults', 'Search vaults')}
            <ul className="grid divide-y">
              {list.slice(filtered).map((view) => (
                <li key={view.directory.id}>
                  <Button
                    variant="ghost"
                    className="h-auto w-full min-w-0 justify-between rounded-lg px-2 py-3 text-left whitespace-normal"
                    onClick={() => choose(view, item)}
                  >
                    <span className="min-w-0 wrap-anywhere">
                      <ItemAudience view={view} audience={itemAudience(view, profile, item)} />
                      {ambiguous(view, item) && (
                        <span className="block pl-6 text-xs text-muted-foreground">
                          Vault ID · <bdi>{view.directory.id}</bdi>
                        </span>
                      )}
                    </span>
                    <ChevronRight aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
            {searchable && list.controls(filtered.length)}
            {!filtered.length && <p role="status">{views.length ? 'No matching vaults.' : 'No writable vaults.'}</p>}
            <div className="flex flex-wrap items-center justify-between">
              {createVault && (
                <Button
                  variant="outline"
                  onClick={() => {
                    close();
                    createVault();
                  }}
                >
                  <Plus />
                  Create vault
                </Button>
              )}
              <CancelPrompt />
            </div>
          </section>
        </Prompt>
      )}
    </>
  );
}
