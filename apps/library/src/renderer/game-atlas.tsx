import {
  gameAtlasLinkLimit,
  type GameAtlas,
  type GameAtlasApi,
  type GameAtlasLink,
  type Instance,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ExternalLink } from 'lucide-react';
import { useCallback, useId, useState } from 'react';
import { Failure, Pending, useAction, useRemote } from './actions';
import { ConfirmAction } from './confirm-action';
import { useConnection, useOfflineMode } from './launcher-mode';

type Props = { api: GameAtlasApi; instance: Instance };

export function GameAtlasPanel({ api, instance }: Props) {
  const read = useRemote(useCallback(() => api.readGameAtlas(instance.id), [api, instance.id]));
  if (read.pending) return <Pending>Reading the local Atlas link…</Pending>;
  if (!read.data || read.error) return <Failure error={read.error} retry={read.reload} />;
  return (
    <AtlasSelection
      key={read.data.version ?? 'empty'}
      api={api}
      instance={instance}
      selection={read.data}
      accept={read.accept}
      reload={read.reload}
    />
  );
}

function LinkDetails({ link }: { link: GameAtlasLink }) {
  return (
    <div className="grid min-w-0 gap-1 wrap-anywhere" role="status">
      <strong>Revision {link.revision}</strong>
      <div className="actions text-sm">
        {link.sheet && (
          <span>
            Sheet <bdi>{link.sheet}</bdi>
          </span>
        )}
        {link.at !== undefined && <span>Time {link.at}</span>}
        {link.branch && (
          <span>
            Branch <bdi>{link.branch}</bdi>
          </span>
        )}
        {link.marker && (
          <span>
            Marker <bdi>{link.marker}</bdi>
          </span>
        )}
        {link.layers && (
          <span>
            Visible layers <bdi>{link.layers.join(', ') || 'None'}</bdi>
          </span>
        )}
      </div>
      <code className="muted max-h-24 overflow-y-auto select-all wrap-anywhere" dir="ltr">
        {link.href}
      </code>
    </div>
  );
}

function AtlasSelection({
  api,
  instance,
  selection: { version, link },
  accept,
  reload,
}: Props & { selection: GameAtlas; accept: (value: GameAtlas) => void; reload: () => void }) {
  const field = useId();
  const online = useConnection();
  const offline = useOfflineMode();
  const action = useAction();
  const [editing, setEditing] = useState(!link);
  const [input, setInput] = useState(link?.href ?? '');
  const [errorCleared, setErrorCleared] = useState(false);

  function run(work: () => Promise<unknown>) {
    setErrorCleared(false);
    void action.run(work);
  }

  return (
    <section className="stack min-w-0" aria-labelledby={field + '-title'}>
      <h2 id={field + '-title'}>Atlas for this installation</h2>
      {link && <LinkDetails link={link} />}
      {!link && version && <Failure error="The saved link is invalid. Replace it or forget it on this device." />}
      <div className="actions">
        {link && version && !editing && (
          <Button
            disabled={!online || action.pending}
            onClick={() => run(() => api.openGameAtlas(instance.id, version))}
          >
            Open Atlas <ExternalLink aria-hidden="true" />
          </Button>
        )}
        <Button
          variant="outline"
          disabled={!online || action.pending}
          onClick={() => run(() => api.discoverGameAtlases(instance.id, instance.subjectId ?? null))}
        >
          {instance.subjectId ? 'Find atlases for this game' : 'Browse atlases'} <ExternalLink aria-hidden="true" />
        </Button>
        {link && !editing && (
          <Button variant="outline" disabled={action.pending} onClick={() => setEditing(true)}>
            Edit link
          </Button>
        )}
        {version && (!editing || !link) && (
          <ConfirmAction
            label="Forget link"
            title="Forget this Atlas link?"
            description="This removes the shortcut from this installation and its Overlay. Your exploration progress stays unchanged."
            disabled={action.pending}
            confirm={async () => accept(await api.setGameAtlas(instance.id, version, null))}
          />
        )}
      </div>
      {editing && (
        <form
          className="grid min-w-0 gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              accept(await api.setGameAtlas(instance.id, version, input.trim()));
              setEditing(false);
            });
          }}
        >
          <Field className="min-w-0">
            <FieldLabel htmlFor={field}>Atlas link</FieldLabel>
            <p className="muted" id={field + '-hint'}>
              Choose a revision in the Atlas reader, then copy its link here. The link can include a sheet, branch or
              marker.
            </p>
            <Input
              id={field}
              name="atlas-link"
              aria-describedby={field + '-hint'}
              dir="ltr"
              autoComplete="off"
              spellCheck={false}
              maxLength={gameAtlasLinkLimit}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              disabled={action.pending}
              required
            />
          </Field>
          <div className="actions">
            <Button type="submit" disabled={!input.trim() || action.pending}>
              Save link
            </Button>
            {link && (
              <Button
                type="button"
                variant="ghost"
                disabled={action.pending}
                onClick={() => {
                  setInput(link.href);
                  setEditing(false);
                  setErrorCleared(true);
                }}
              >
                Cancel
              </Button>
            )}
          </div>
        </form>
      )}
      {!errorCleared && action.error && (
        <div className="grid gap-2">
          <Failure error={action.error} />
          <Button className="justify-self-start" size="sm" variant="outline" onClick={reload}>
            Reload saved link
          </Button>
        </div>
      )}
      <p className="muted">
        Launcher keeps the link on this device and makes it available in Overlay. Your browser handles access, your
        account and your playthrough.
      </p>
      {!online ? (
        <p className="muted" role="status">
          No connection. You can still save, edit or forget the link.
        </p>
      ) : (
        offline && <p className="muted">Opening a browser uses the network. REZICS Library stays in offline mode.</p>
      )}
    </section>
  );
}
