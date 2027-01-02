import { OffsetPageNavigation } from '@rezics/ui/page-navigation';
import { DisclosureSection } from '@rezics/ui/native-disclosure';
import {
  serverLimits,
  type MinecraftStatus,
  type GameServerEntry,
  type ServerSearch,
  type ServerResults,
} from '@rezics/launcher-contract';
import { firstPickerPage, pickerPages, type PickerPosition } from '@rezics/ui/entity-picker-pages';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Bookmark, ExternalLink, Pencil, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { PluginDesktopApi } from '../../shared/desktop-commands';
import { Failure, Pager, Pending, useAction, useCatalogueRead } from '../../renderer/actions';
import { CataloguePicker } from '../../renderer/platform-picker';
import { StatusReadout, type Review } from './server-dialogs';

export type Api = PluginDesktopApi<'game-servers'>;
export type Row = {
  key: string;
  name: string;
  server?: GameServerEntry;
  savedId?: string;
  subject?: string;
  detail?: string;
  source?: string;
  preferred?: string;
};
export type RowActions = {
  api: Api;
  review(request: Review): void;
  save(server: GameServerEntry, id?: string): void;
  writable: boolean;
};

function ServerRows({ rows, actions }: { rows: Row[]; actions: RowActions }) {
  const open = useAction();
  // Compare the last page's worth of explicit checks within this source only.
  const [checks, setChecks] = useState(new Map<string, MinecraftStatus>());
  function review(server: GameServerEntry, preferred?: string) {
    const { address } = server;
    actions.review({
      server,
      preferred,
      lastStatus: checks.get(address),
      report(status) {
        setChecks((previous) => {
          const next = new Map(previous);
          next.delete(address);
          if (status) next.set(address, status);
          if (next.size > serverLimits.page) next.delete(next.keys().next().value!);
          return next;
        });
      },
    });
  }
  return (
    <>
      <Failure error={open.error} reveal />
      <ul className="server-rows">
        {rows.map(({ key, name, server, subject, detail, source, savedId, preferred }) => (
          <li key={key}>
            <div className="grid min-w-0 gap-1">
              <strong className="text-base">
                <bdi>{name}</bdi>
              </strong>
              {(server?.game || server?.version || server?.region) && (
                <span className="muted">
                  {[server.game, server.version, server.region].filter(Boolean).join(' · ')}
                </span>
              )}
              {source && <span className="text-xs font-medium">{source}</span>}
              {detail && (
                <span className="muted text-xs">
                  <bdi>{detail}</bdi>
                </span>
              )}
            </div>
            <div className="min-w-0 max-w-full">
              {server ? (
                <div className="grid min-w-0 gap-1">
                  <code className="text-xs" dir="ltr">
                    {server.address}
                  </code>
                  <StatusReadout status={checks.get(server.address)} />
                </div>
              ) : (
                <span className="muted">No public address</span>
              )}
            </div>
            <div className="actions">
              {subject && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={open.pending}
                  aria-label={'Open ' + name + ' on REZICS'}
                  title="Open on REZICS"
                  onClick={() => void open.run(() => actions.api.openServerSubject(subject))}
                >
                  <ExternalLink aria-hidden />
                  {!server && 'REZICS'}
                </Button>
              )}
              {server && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={(savedId ? 'Edit ' : 'Save ') + name}
                    disabled={!actions.writable}
                    onClick={() => actions.save(server, savedId)}
                  >
                    {savedId ? <Pencil aria-hidden /> : <Bookmark aria-hidden />}
                    {savedId ? 'Edit' : 'Save'}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={'View ' + name}
                    onClick={() => review(server, preferred)}
                  >
                    View
                  </Button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export function LocalList({
  rows,
  actions,
  empty,
  tools,
}: {
  rows: Row[];
  actions: RowActions;
  empty: ReactNode;
  tools?: ReactNode;
}) {
  const [term, setTerm] = useState('');
  const [start, move] = useState(0);
  const results = useRef<HTMLDivElement>(null);
  const words = term.toLowerCase().trim().split(/\s+/);
  const matches = rows.filter(({ name, server, source, detail }) => {
    const text = [name, server?.game, server?.address, server?.version, server?.region, source, detail]
      .join(' ')
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const size = serverLimits.page;
  const offset = start >= matches.length ? 0 : start;
  const change = (value: number) => {
    move(value);
    results.current?.focus();
  };
  if (!rows.length) return <div className="server-empty">{empty}</div>;
  return (
    <>
      <div className="actions">
        <Input
          className="min-w-0 flex-1 basis-56"
          type="search"
          aria-label="Filter servers"
          placeholder="Name, address, game or region"
          autoComplete="off"
          value={term}
          maxLength={160}
          onChange={(event) => {
            setTerm(event.target.value);
            move(0);
          }}
        />
        {tools}
      </div>
      <div className="muted text-xs" ref={results} tabIndex={-1} role="status">
        {matches.length
          ? (matches.length > size ? offset + 1 + '–' + Math.min(matches.length, offset + size) + ' of ' : '') +
            matches.length +
            (matches.length === 1 ? ' server' : ' servers')
          : 'No matches. Try another name or address.'}
      </div>
      <ServerRows rows={matches.slice(offset, offset + size)} actions={actions} />
      <OffsetPageNavigation
        label="Servers"
        offset={offset}
        size={size}
        total={matches.length}
        onOffsetChange={change}
        showRange={false}
      />
    </>
  );
}

export function ExtensionLists({ actions, extensions }: { actions: RowActions; extensions(): void }) {
  const { api } = actions;
  const lists = useCatalogueRead(useCallback(() => api.gameServerSources(), [api]));
  useEffect(() => api.onExtensionsChanged(lists.reload), [api, lists.reload]);
  if (lists.pending) return <Pending>Loading installed server lists…</Pending>;
  if (lists.error || !lists.data) return <Failure error={lists.error} retry={lists.reload} />;
  const rows = lists.data.flatMap(({ id, title, servers }) =>
    servers.map((server, i) => ({ key: id + '/' + i, source: title + ' · ' + id, server, name: server.name })),
  );
  return (
    <LocalList
      rows={rows}
      actions={actions}
      empty={
        <>
          <p>Enable an extension that provides a server list to see its servers here.</p>
          <Button variant="outline" onClick={extensions}>
            Browse extensions
          </Button>
        </>
      }
    />
  );
}

export function RezicsServers({ actions }: { actions: RowActions }) {
  const { api } = actions;
  const [game, choose] = useState<{ id: string; title: string }>();
  const [text, setText] = useState('');
  const [version, setVersion] = useState('');
  const [region, setRegion] = useState('');
  const [page, show] = useState<ServerResults & PickerPosition>();
  const { run, error, pending } = useAction();
  const summary = useRef<HTMLDivElement>(null);
  const { previous, following } = pickerPages(page, page?.next);
  function search(position = firstPickerPage) {
    const cursor = position.cursors.at(-1);
    const request: ServerSearch = {
      ...(text.trim() && { text: text.trim() }),
      ...(version.trim() && { version: version.trim() }),
      ...(region.trim() && { region: region.trim() }),
      ...(game && { gameId: game.id }),
      ...(cursor && { cursor }),
    };
    void run(async () => {
      const result = await api.searchGameServers(request);
      if (result.next && position.cursors.includes(result.next))
        throw new Error('Search again to restart server pagination.');
      show({ ...result, ...position });
      requestAnimationFrame(() => summary.current?.focus());
    });
  }
  return (
    <>
      <form
        className="actions"
        onSubmit={(event) => {
          event.preventDefault();
          search();
        }}
      >
        <Input
          type="search"
          aria-label="Server name on REZICS"
          className="min-w-0 flex-1 basis-48"
          placeholder="All public servers"
          autoComplete="off"
          maxLength={120}
          disabled={pending}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            show(undefined);
          }}
        />
        <Button type="submit" disabled={pending}>
          <Search aria-hidden />
          Search REZICS
        </Button>
      </form>
      <DisclosureSection
        label="Game, region and version"
        hint={[game?.title, region, version].filter(Boolean).join(' · ') || undefined}
        className="server-filters"
      >
        <div className="grid gap-3 pt-3">
          {game ? (
            <div className="actions">
              <strong>{game.title}</strong>
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => {
                  choose(undefined);
                  show(undefined);
                }}
              >
                Clear game
              </Button>
            </div>
          ) : (
            <Field>
              <FieldLabel htmlFor="server-game">Game</FieldLabel>
              <CataloguePicker
                gameField="server-game"
                disabled={pending}
                run={run}
                search={(value, cursor) => api.searchInstallGames(value, cursor)}
                action={() => 'Use game'}
                choose={(item) => {
                  choose(item);
                  show(undefined);
                }}
              />
            </Field>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="server-region">Exact region</FieldLabel>
              <Input
                id="server-region"
                disabled={pending}
                maxLength={serverLimits.region}
                value={region}
                onChange={(event) => {
                  setRegion(event.target.value);
                  show(undefined);
                }}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="server-version">Exact version</FieldLabel>
              <Input
                id="server-version"
                disabled={pending}
                maxLength={serverLimits.version}
                value={version}
                onChange={(event) => {
                  setVersion(event.target.value);
                  show(undefined);
                }}
              />
            </Field>
          </div>
          <div className="actions">
            <Button variant="outline" disabled={pending} onClick={() => search()}>
              Apply filters
            </Button>
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => {
                choose(undefined);
                setRegion('');
                setVersion('');
                show(undefined);
              }}
            >
              Clear filters
            </Button>
          </div>
        </div>
      </DisclosureSection>
      <Failure error={error} reveal />
      {pending && <Pending>Searching REZICS…</Pending>}
      {!page && !pending && !error && (
        <p className="muted">Search online by name, or leave it blank to browse the REZICS index.</p>
      )}
      {page && (
        <>
          <div ref={summary} tabIndex={-1} className="muted text-xs" role="status">
            Page {page.number} ·{' '}
            {page.items.length ? page.items.length + ' listed' : 'No visible servers on this page.'}
          </div>
          <ServerRows
            actions={actions}
            rows={page.items.map(({ id, name, server, description, listing }) => ({
              key: id,
              name,
              subject: id,
              ...(server && { server }),
              detail: [listing?.game, listing?.version, listing?.region, description].filter(Boolean).join(' · '),
            }))}
          />
          {!pending && (
            <Pager
              cursor={page.cursors.at(-1)}
              previous={() => previous && search(previous)}
              next={following ? () => search(following) : undefined}
            />
          )}
        </>
      )}
    </>
  );
}
