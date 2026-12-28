import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { PanelsTopLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Dialog, field } from './common';
import { Choices, OpeningOrder } from './Layouts';
import { accountSet, commitAccount, portableSite, type AccountLibrary, type SiteSet } from './account-library';
import { currentSpace, copySiteLayout, layoutLimit, supportsSplit } from './pairing';
import { readLibrary, type Site, type Workspace } from './store';

type Props = { space: Workspace; personal: AccountLibrary };
type Action = { kind: 'edit'; set?: SiteSet } | { kind: 'remove' | 'copy'; set: SiteSet };

function key({ name, url }: Pick<Site, 'name' | 'url'>) {
  return JSON.stringify({ name, url });
}

function candidates(space: Workspace, original?: SiteSet) {
  const sites = new Map<string, Site>();
  for (const { name, url } of [...(original?.sources ?? []), ...space.items.filter(portableSite)]) {
    const id = key({ name, url });
    sites.set(id, { id, kind: 'site', name, url });
  }
  return [...sites.values()];
}

function SiteSetDialog({
  space,
  personal,
  action,
  close,
  copied,
}: Props & { action: Action; close: () => void; copied: (name: string) => void }) {
  const { account } = personal;
  const original = action.set;
  const [snapshot] = useState(space);
  const [sites] = useState(() => candidates(snapshot, original));
  const [selected, pick] = useState(() => sites.slice(0, original?.sources.length ?? 0));
  const [split, pair] = useState(original?.split ?? supportsSplit());
  const prior = original ? accountSet(original) : null;
  const stale = snapshot.name !== space.name || !!(original && account.items.get(original.id) !== prior);
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => pending.current?.abort(), [stale]);
  const editing = action.kind === 'edit';
  const removing = action.kind === 'remove';
  const locked = stale || (editing && selected.length < 2);

  return (
    <Dialog
      title={
        editing
          ? original
            ? 'Edit account site set'
            : 'New account site set'
          : removing
            ? 'Remove account site set?'
            : 'Copy as local layout'
      }
      label={editing ? 'Save to account' : removing ? 'Remove set' : 'Save local layout'}
      danger={removing}
      disabled={locked}
      close={close}
      save={async (data) => {
        const name = field(data, 'name');
        const controller = new AbortController();
        pending.current = controller;
        if (action.kind === 'remove') {
          await commitAccount(account, action.set.id, prior, null);
        } else if (action.kind === 'copy') {
          await copySiteLayout(snapshot, name, selected, split, controller.signal);
          copied(name);
        } else {
          const latest = candidates(currentSpace(await readLibrary(), snapshot), original);
          controller.signal.throwIfAborted();
          if (selected.some((item) => !latest.some((site) => site.id === item.id)))
            throw new Error('A pin changed or was removed. Reopen this set and check the sites.');
          if (!name) throw new Error('Name this set first.');
          const value = accountSet({
            kind: 'layout',
            name,
            sources: selected,
            split,
            updated: Math.max(Date.now(), (original?.updated ?? 0) + 1),
          });
          await commitAccount(account, original?.id ?? crypto.randomUUID(), prior, value);
        }
      }}
    >
      {stale && <p role="alert">The set or workspace changed. Reopen it to check the new version.</p>}
      {removing ? (
        <p>
          Remove <bdi>{original?.name}</bdi> from your REZICS account? Local pins, layouts and open tabs stay here.
        </p>
      ) : (
        <Label className="grid gap-2">
          {editing ? 'Set name' : 'Local layout name'}
          <Input name="name" autoComplete="off" required maxLength={60} defaultValue={original?.name} />
        </Label>
      )}
      {editing ? (
        <p>
          Choose 2–{layoutLimit} public sites in opening order. Check names and full addresses before saving them to
          your account <bdi>{personal.owner.slice(0, 8)}</bdi>.{!account.enabled && ' Sync is off on this device.'}
        </p>
      ) : (
        !removing && (
          <p>
            Save these sites in <bdi>{snapshot.name}</bdi>. Anyone using this profile can open them after you sign out.
            Exact matching pins are reused. No tabs open yet.
          </p>
        )
      )}
      {!!selected.length && (
        <OpeningOrder
          items={selected}
          split={split}
          remove={editing ? (item) => pick(selected.filter((s) => s.id !== item.id)) : undefined}
        />
      )}
      {editing && (
        <>
          {sites.length < 2 ? (
            <p>
              Pin two public HTTPS sites on Home first. Use simple addresses without private paths, queries or
              fragments.
            </p>
          ) : (
            <Label className="min-h-11">
              <Checkbox checked={split} onCheckedChange={pair} />
              Split the first two tabs where supported
            </Label>
          )}
          {sites.length > selected.length && selected.length < layoutLimit && (
            <Choices sites targets={sites} selected={selected} toggle={(site) => pick([...selected, site])} />
          )}
        </>
      )}
    </Dialog>
  );
}

export function SiteSets({ space, personal }: Props) {
  const [action, open] = useState<Action>();
  const [result, copied] = useState('');
  const { sets } = personal;
  function choose(action: Action) {
    copied('');
    open(action);
  }
  return (
    <section>
      <div className="section-head">
        <h2>Account site sets</h2>
        <Button variant="outline" className="ui-control" onClick={() => choose({ kind: 'edit' })}>
          <Plus /> New set
        </Button>
      </div>
      {result && (
        <p role="status">
          Saved <bdi>{result}</bdi> in Layouts above. Choose it there to review and open tabs.
        </p>
      )}
      {!sets.length ? (
        <p className="empty">Keep a group of public sites in your account to use as a layout in another browser.</p>
      ) : (
        <ul className="rows">
          {sets.map((set) => (
            <ListRow key={set.id}>
              <Button variant="ghost" className="row-main" onClick={() => choose({ kind: 'copy', set })}>
                <span className="tile">
                  <PanelsTopLeft />
                </span>
                <span className="row-label">
                  <bdi>{set.name}</bdi>
                  <small>{set.sources.length} sites · Copy as local layout</small>
                </span>
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                className="ui-touch-target"
                aria-label={'Edit site set ' + set.name}
                onClick={() => choose({ kind: 'edit', set })}
              >
                <Pencil />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                className="ui-touch-target"
                aria-label={'Remove site set ' + set.name}
                onClick={() => choose({ kind: 'remove', set })}
              >
                <Trash2 />
              </Button>
            </ListRow>
          ))}
        </ul>
      )}
      {action && (
        <SiteSetDialog
          action={action}
          space={space}
          personal={personal}
          close={() => open(undefined)}
          copied={copied}
        />
      )}
    </section>
  );
}
