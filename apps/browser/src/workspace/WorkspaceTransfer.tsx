import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import {
  additions,
  delivery,
  describe,
  maxDestinations,
  project,
  received,
  requireGesture,
  reviewRequest,
  snapshotOf,
  transferPage,
  trustedPage,
  validateSnapshot,
  vaultId,
  workspacePage,
  type Destination,
  type Direction,
  type Snapshot,
} from '@rezics/browser-contract/workspace';
import { Dialog } from './common';
import { addDestinations, errorText, importSpace, missingDestinations, type Workspace } from './library';
import { follow } from './shared';

type Pending = { tab: number; until: number; outgoing?: Snapshot; list?: { name: string; space: Workspace } };

function eligible(space: Workspace) {
  const unique = new Map<string, Destination>();
  for (const item of space.items) {
    const resource = project(item);
    if (resource) unique.set(describe(resource), resource);
  }
  return Array.from(unique.values());
}

export function WorkspaceTransfer({
  space,
  direction,
  close,
}: {
  space: Workspace;
  direction: Direction;
  close: () => void;
}) {
  const saving = direction === 'save' || direction === 'update';
  const following = direction === 'follow';
  const updating = direction === 'update';
  const [resources] = useState(() => (saving ? eligible(space) : []));
  const [selected, setSelected] = useState<Destination[]>([]);
  const [pending, setPending] = useState<Pending>();
  const [incoming, setIncoming] = useState<Snapshot>();
  const [target, setTarget] = useState<Workspace>();
  const missing = incoming && target ? missingDestinations(target, incoming) : undefined;
  const [name, setName] = useState('');
  const [sent, setSent] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!pending) return;
    let finished = false;
    let attaching = false;
    let paired: string | undefined;
    const page = transferPage(direction);
    function end(message = '') {
      finished = true;
      setPending(undefined);
      setError(message);
    }
    function receive(message: unknown, sender: chrome.runtime.MessageSender, reply: (response: unknown) => void) {
      if (
        finished ||
        attaching ||
        !pending ||
        Date.now() >= pending.until ||
        !trustedPage(workspacePage) ||
        sender.id !== vaultId ||
        sender.url !== page ||
        sender.origin !== 'chrome-extension://' + vaultId ||
        sender.frameId !== 0 ||
        !sender.documentId ||
        sender.tab?.id !== pending.tab ||
        sender.tab.incognito !== false ||
        !sender.tab.active
      )
        return;

      if (message === reviewRequest) {
        if (pending.outgoing) {
          reply(validateSnapshot(pending.outgoing));
          setSent(true);
          end();
        } else {
          paired = sender.documentId;
          reply(received);
        }
      } else if (!pending.outgoing && paired === sender.documentId) {
        if (pending.list) {
          const start = delivery(message);
          if (start?.action !== 'start') return;
          attaching = true;
          const { space, name } = pending.list;
          const until = pending.until;
          follow(
            space,
            name,
            start.link,
            start.snapshot,
            () => !finished && Date.now() < until && trustedPage(workspacePage),
          ).then(
            () => {
              reply(received);
              setSent(true);
              end();
            },
            (e) => {
              reply(null);
              end(errorText(e));
            },
          );
          return true;
        }
        try {
          const snapshot = validateSnapshot(message);
          setIncoming(snapshot);
          reply(received);
          end();
        } catch {
          end('Vault sent an invalid snapshot. Start again.');
        }
      }
    }
    function removed(id: number) {
      if (id === pending?.tab && !finished) end('The Vault tab closed. Start again.');
    }
    const timer = setTimeout(() => end('The five-minute request expired. Start again.'), pending.until - Date.now());
    chrome.runtime.onMessageExternal.addListener(receive);
    chrome.tabs.onRemoved.addListener(removed);
    return () => {
      finished = true;
      clearTimeout(timer);
      chrome.tabs.onRemoved.removeListener(removed);
      chrome.runtime.onMessageExternal.removeListener(receive);
    };
  }, [pending, direction]);

  async function proceed(event: Event) {
    if (working) return;
    setError('');
    setWorking(true);
    try {
      requireGesture(event, workspacePage);
      if (incoming) {
        if (target) await addDestinations(target, incoming);
        else await importSpace(name, incoming);
        close();
      } else {
        const list = following ? { name: name.trim(), space } : undefined;
        if (list && (!list.name || space.following?.some((s) => s.name.toLowerCase() === list.name.toLowerCase())))
          throw Error('Choose an unused name for the shared list.');
        if (saving && additions(eligible(space), selected).length)
          throw Error('A selected destination is no longer in this workspace. Start again.');
        const outgoing = saving ? snapshotOf(selected) : undefined;
        const tab = await chrome.tabs.create({ url: transferPage(direction) });
        if (tab.id == null || tab.incognito !== false) throw Error('Could not open a regular Vault tab.');
        setPending({ tab: tab.id, until: Date.now() + 5 * 60_000, outgoing, list });
      }
    } catch (e) {
      if (target) setTarget(undefined);
      setError(errorText(e));
    } finally {
      setWorking(false);
    }
  }

  const title = following
    ? 'Follow a Vault snapshot'
    : updating
      ? 'Update snapshot in Vault'
      : saving
        ? 'Save snapshot to Vault'
        : 'Import snapshot from Vault';
  return (
    <Dialog title={title} close={close}>
      {sent ? (
        <p role="status">
          {following
            ? 'Following this list on Home. Stop following there at any time.'
            : 'Destinations sent for review. Finish saving in Vault.'}
        </p>
      ) : pending ? (
        <p role="status">
          Continue in the Vault tab within five minutes. Keep this dialog open until the review is complete.
        </p>
      ) : following ? (
        <>
          <p>
            Show a read-only list in <bdi>{space.name}</bdi>. Choose a snapshot and approve future updates in Vault. The
            browser keeps its latest destinations in plain text on this device, including while Vault is locked.
          </p>
          <p>
            Only an unlocked Vault synced to your browser account can refresh the list. Changes never open a site or
            connect a server. Your own links stay separate.
          </p>
          <Label className="grid min-w-0 gap-2 leading-snug">
            List name on this device
            <Input
              autoComplete="off"
              maxLength={60}
              value={name}
              disabled={working}
              onChange={(e) => setName(e.target.value)}
            />
          </Label>
        </>
      ) : incoming ? (
        <>
          <p>Check each destination. Imported links stay in this local browser profile even after Vault access ends.</p>
          <Label className="grid min-w-0 gap-2 leading-snug">
            Destination
            <NativeSelect
              className="w-full min-w-0"
              value={target ? 'current' : 'new'}
              disabled={working}
              onChange={(e) => setTarget(e.target.value === 'current' ? space : undefined)}
            >
              <option value="new">New workspace</option>
              <option value="current">Add missing links to {target?.name ?? space.name}</option>
            </NativeSelect>
          </Label>
          {missing && (
            <p>
              {missing.length
                ? 'Only these missing destinations will be added. Existing links stay as they are.'
                : 'This workspace already has all the destinations.'}
            </p>
          )}
          <ul>
            {(missing ?? incoming.resources).map((resource) => (
              <li key={describe(resource)}>
                <p>
                  <bdi>{describe(resource)}</bdi>
                </p>
              </li>
            ))}
          </ul>
          {!target && (
            <Label className="grid min-w-0 gap-2 leading-snug">
              New workspace name
              <Input autoComplete="off" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            </Label>
          )}
        </>
      ) : saving ? (
        <>
          {updating && (
            <p>Choose the complete list for the next revision. Review additions and removals in Vault before saving.</p>
          )}
          <p>
            Select up to {maxDestinations} destinations. Check that these hosts are safe to share. HTTPS links become
            site home pages. Links with queries or fragments and local files are excluded.
          </p>
          {resources.length ? (
            <>
              <strong role="status">
                {selected.length} of {resources.length} selected
              </strong>
              <div className="source-links">
                {resources.map((resource) => {
                  const active = selected.includes(resource);
                  return (
                    <Label className="grid min-w-0 gap-2 leading-snug" key={describe(resource)}>
                      <Checkbox
                        checked={active}
                        disabled={working || (!active && selected.length >= maxDestinations)}
                        onCheckedChange={(checked) =>
                          setSelected(checked ? [...selected, resource] : selected.filter((r) => r !== resource))
                        }
                      />
                      <bdi dir="ltr">{describe(resource)}</bdi>
                    </Label>
                  );
                })}
              </div>
            </>
          ) : (
            <p>No eligible destinations. Pin an HTTPS site or add a server first.</p>
          )}
        </>
      ) : (
        <p>
          Choose a saved snapshot in Vault. Review it here before creating a workspace or adding missing links. No
          destination opens automatically.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <footer className="actions">
        <Button variant="outline" className="ui-control" type="button" disabled={working} onClick={close}>
          {sent ? 'Done' : 'Cancel'}
        </Button>
        {!pending && !sent && (
          <Button
            type="button"
            className="ui-control"
            disabled={
              working ||
              (following && !name.trim()) ||
              (saving && !selected.length) ||
              (!!incoming && (target ? !missing?.length : !name.trim()))
            }
            onClick={(event) => proceed(event.nativeEvent)}
          >
            <KeyRound />
            {incoming ? (target ? 'Add missing links' : 'Create workspace') : 'Continue in Vault'}
          </Button>
        )}
      </footer>
    </Dialog>
  );
}
