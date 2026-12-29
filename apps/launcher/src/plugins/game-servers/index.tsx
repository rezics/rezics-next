import { gameServersPlugin, type ServerLibrary } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { Plus, RefreshCw } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Failure, Pending, useRemote } from '../../renderer/actions';
import { ConfirmAction } from '../../renderer/confirm-action';
import { ServerEditor, ServerReview, type Draft, type Review, type ServerInstallationProps } from './server-dialogs';
import { ExtensionLists, LocalList, RezicsServers, type Api, type RowActions } from './server-lists';
import './servers.css';

function ServerBrowser({
  api,
  instances,
  preferred,
  sessionActive,
  InstallationPicker,
  extensions,
}: ServerInstallationProps & {
  api: Api;
  preferred: string | undefined;
  extensions(): void;
}) {
  const local = useRemote(useCallback(() => api.readGameServers(), [api]));
  const [tab, select] = useState('Saved');
  const [draft, edit] = useState<Draft>();
  const [review, view] = useState<Review>();
  const [notice, notify] = useState('');
  const state = local.data;
  const writable = !!state && !local.pending && !local.error;
  const actions: RowActions = {
    api,
    review: view,
    writable,
    save: (server, id) => {
      if (state) edit({ server, ...(id && { id }), revision: state.revision });
    },
  };
  function changed(next: ServerLibrary) {
    local.accept(next);
    edit(undefined);
    notify(next.saved.length < (state?.saved.length ?? 0) ? 'Removed from Saved.' : 'Saved on this device.');
  }
  return (
    <section className="server-browser" aria-label="Server browser">
      <div className="actions justify-between">
        <h1>Servers</h1>
        <div className="actions">
          <Button
            variant="ghost"
            aria-label="Refresh local servers"
            title="Refresh local servers"
            disabled={local.pending}
            onClick={local.reload}
          >
            <RefreshCw aria-hidden />
          </Button>
          <Button disabled={!writable} onClick={() => state && edit({ revision: state.revision })}>
            <Plus aria-hidden />
            Add server
          </Button>
        </div>
      </div>
      <Failure error={local.error} retry={local.reload} />
      {local.pending && <Pending>Reading local servers…</Pending>}
      {notice && <p role="status">{notice}</p>}
      <Tabs
        value={tab}
        onValueChange={(value) => {
          select(String(value));
          notify('');
        }}
      >
        <TabsList aria-label="Server source">
          {['Saved', 'Recent', 'REZICS', 'Extensions'].map((name) => (
            <TabsTrigger key={name} value={name}>
              {name}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="Saved">
          {state && (
            <LocalList
              actions={actions}
              rows={state.saved.map(({ id, server }) => ({ key: id, name: server.name, server, savedId: id }))}
              empty={
                <>
                  <p>Add a server by address or save one from REZICS or an extension.</p>
                  <Button variant="outline" onClick={() => select('REZICS')}>
                    Browse REZICS
                  </Button>
                </>
              }
            />
          )}
        </TabsContent>
        <TabsContent value="Recent">
          {state && (
            <LocalList
              actions={actions}
              rows={state.recent.map(({ server, at, instanceId }) => ({
                key: instanceId + '/' + server.address,
                name: server.name,
                server,
                preferred: instanceId,
                detail:
                  'Started ' +
                  new Date(at).toLocaleString() +
                  ' · ' +
                  (instances.find((item) => item.id === instanceId)?.name ?? 'Installation unavailable'),
              }))}
              empty={<p>Choose “Remember this launch” when joining with Minecraft to keep it here.</p>}
              tools={
                <ConfirmAction
                  label="Clear recent"
                  disabled={!writable}
                  destructive
                  title="Clear recent launches?"
                  description="Remove all recent server launches on this device. Saved servers will remain."
                  confirm={async () =>
                    local.accept(await api.changeGameServers({ action: 'clear-recent', revision: state.revision }))
                  }
                />
              }
            />
          )}
        </TabsContent>
        <TabsContent value="REZICS">
          <RezicsServers actions={actions} />
        </TabsContent>
        <TabsContent value="Extensions">
          <ExtensionLists actions={actions} extensions={extensions} />
        </TabsContent>
      </Tabs>
      {draft && <ServerEditor api={api} draft={draft} close={() => edit(undefined)} changed={changed} />}
      {review && (
        <ServerReview
          api={api}
          instances={instances}
          sessionActive={sessionActive}
          InstallationPicker={InstallationPicker}
          review={{ ...review, preferred: review.preferred ?? preferred }}
          close={() => view(undefined)}
          launched={(message) => {
            view(undefined);
            notify(message);
            local.reload();
          }}
        />
      )}
    </section>
  );
}

export const gameServersFrontend = { manifest: gameServersPlugin, panels: {}, Browser: ServerBrowser };
