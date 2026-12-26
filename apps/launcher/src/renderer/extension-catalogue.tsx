import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Identifier } from './identifier';
import type {
  CatalogueSelection,
  ExtensionOrigin,
  Page,
  WorkbenchExtension,
  WorkbenchState,
} from '@rezics/launcher-contract';
import { satisfiesExtensionVersion } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useState, type ReactNode } from 'react';
import type { ListedVersions, Listings, ListingStatus, MarketplaceApi } from '../shared/marketplace';
import { Failure, Pending, useAction } from './actions';
import { useDeviceAccount } from './launcher-mode';

type Controls = {
  api: Partial<MarketplaceApi>;
  disabled: boolean;
  review: (selection: CatalogueSelection) => void;
};

// Pages are fetched only by an explicit action. Preserve the previous page when a request fails.
function Browse<T>({
  load,
  label,
  disabled,
  children,
}: {
  load: (cursor?: string) => Promise<Page<T>>;
  label: string;
  disabled: boolean;
  children: (items: T[]) => ReactNode;
}) {
  const action = useAction();
  const [result, setResult] = useState<{ page: Page<T>; cursors: string[] }>();
  const locked = disabled || action.pending;
  function request(cursors: string[]) {
    void action.run(async () => setResult({ page: await load(cursors.at(-1)), cursors }));
  }
  const next = result?.page.nextCursor;
  return (
    <>
      <Button variant="outline" disabled={locked} onClick={() => request([])}>
        {label}
      </Button>
      {action.pending && <Pending>Reading the REZICS catalogue…</Pending>}
      <Failure error={action.error} />
      {result && (
        <section className="market-community" aria-label={label + ' results'}>
          <div className="section-heading">
            <strong>REZICS · Page {result.cursors.length + 1}</strong>
            <Button variant="ghost" size="sm" disabled={action.pending} onClick={() => setResult(undefined)}>
              Hide results
            </Button>
          </div>
          {children(result.page.items)}
          <div className="actions">
            {!!result.cursors.length && (
              <Button
                variant="outline"
                size="sm"
                disabled={locked}
                onClick={() => request(result.cursors.slice(0, -1))}
              >
                Previous page
              </Button>
            )}
            {next && (
              <Button variant="outline" size="sm" disabled={locked} onClick={() => request([...result.cursors, next])}>
                Next page
              </Button>
            )}
          </div>
        </section>
      )}
    </>
  );
}

function ReportForm({
  send,
  disabled,
  selection,
  account,
}: {
  send: MarketplaceApi['reportExtensionListing'];
  disabled: boolean;
  selection: CatalogueSelection;
  account: string | undefined;
}) {
  const action = useAction();
  const field = useId();
  const [reason, setReason] = useState('');
  const [sent, setSent] = useState<string>();
  if (sent)
    return (
      <p role="status">
        Report submitted <Identifier value={sent} label="Report" />
      </p>
    );
  if (!account) return <p>Sign in to REZICS with permission to report extensions.</p>;
  return (
    <div className="grid gap-2">
      <label htmlFor={field}>
        Describe the problem with this release, <bdi>{selection.releaseId}</bdi>. REZICS receives your account, the
        release and this message. Leave out private details.
      </label>
      <Input
        id={field}
        name="reportReason"
        maxLength={1000}
        disabled={action.pending}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <Button
        className="justify-self-start"
        variant="outline"
        size="sm"
        disabled={disabled || action.pending || !reason.trim()}
        onClick={() =>
          void action.run(async () => {
            const receipt = await send(selection, reason.trim(), account);
            setSent(receipt.reportId);
            setReason('');
          })
        }
      >
        Send report
      </Button>
      <Failure error={action.error} />
    </div>
  );
}

function Report({ api, disabled, selection }: Pick<Controls, 'api' | 'disabled'> & { selection: CatalogueSelection }) {
  const account = useDeviceAccount();
  const [open, setOpen] = useState(false);
  if (!api.reportExtensionListing) return null;
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        aria-expanded={open}
        disabled={disabled && !open}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Close report' : 'Report release'}
      </Button>
      {open && (
        <ReportForm
          key={account}
          account={account}
          selection={selection}
          disabled={disabled}
          send={api.reportExtensionListing}
        />
      )}
    </>
  );
}

function Versions({
  title,
  api,
  id,
  installed,
  disabled,
  review,
}: Controls & { title: string; id: string; installed: WorkbenchExtension | undefined }) {
  const list = api.listExtensionVersions;
  if (!list) return null;
  return (
    <Browse<ListedVersions['items'][number]>
      label={'REZICS releases for ' + title}
      disabled={disabled}
      load={(cursor) => list(id, cursor)}
    >
      {(items) =>
        items.length ? (
          <ul className="rows">
            {items.map(({ artifact, targets, proof, version }) => {
              const selection = { packageId: id, releaseId: artifact.tag, signature: proof.signature };
              const source = installed?.source;
              const same = source?.sha256 === artifact.sha256;
              const current = source?.kind === 'github' && source.catalogue?.signature === proof.signature;
              const older = installed && satisfiesExtensionVersion(version, '<' + installed.manifest.version);
              return (
                <li key={proof.signature} className="row-item grid gap-1 py-3">
                  <strong>
                    {artifact.repository} · {artifact.tag} · {artifact.asset}
                  </strong>
                  {targets.length > 0 && <p>Game targets · {targets.join(', ')}</p>}
                  <p className="muted">
                    SHA-256 · <code>{artifact.sha256}</code>
                  </p>
                  <div className="actions">
                    {current ? (
                      <span>Installed</span>
                    ) : same ? (
                      <span>Matching bytes installed independently</span>
                    ) : source?.kind === 'file' ? (
                      <span>Remove the local copy before switching to GitHub.</span>
                    ) : older ? (
                      <span>
                        {installed?.rollback?.source.sha256 === artifact.sha256
                          ? 'Available from Review rollback on this device.'
                          : 'Older than the installed release.'}
                      </span>
                    ) : (
                      <Button variant="outline" size="sm" disabled={disabled} onClick={() => review(selection)}>
                        {installed ? 'Review update to ' : 'Review '}
                        {version} from GitHub
                      </Button>
                    )}
                    <Report api={api} disabled={disabled} selection={selection} />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p role="status">No published releases on this page.</p>
        )
      }
    </Browse>
  );
}

export function CatalogueSearch({ query, state, ...controls }: Controls & { query: string; state: WorkbenchState }) {
  const search = controls.api.searchExtensionCatalogue;
  if (!search || !controls.api.previewListedExtension) return null;
  return (
    <Browse<Listings['items'][number]>
      label="Search REZICS"
      disabled={controls.disabled}
      load={(cursor) => search(query, cursor)}
    >
      {(items) => {
        const peers = identityPeers(
          items,
          (row) => row.id,
          (row) => [row.title, row.publisher],
        );
        return items.length ? (
          <ul className="rows">
            {items.map((item) => {
              const installed = state.extensions.find((entry) => entry.manifest.id === item.id);
              return (
                <li className="row-item grid justify-items-start gap-2 py-3" key={item.id}>
                  <div>
                    <strong>
                      <bdi>{item.title}</bdi> · <bdi>{item.publisher}</bdi>
                    </strong>
                    {peers.has(item.id) && <Identifier value={item.id} peers={peers.get(item.id)} label="Extension" />}
                    {installed && <p className="muted">Installed {installed.manifest.version}</p>}
                    {item.summary && (
                      <p>
                        <bdi>{item.summary}</bdi>
                      </p>
                    )}
                  </div>
                  <Versions
                    {...controls}
                    title={
                      item.title + (peers.has(item.id) ? ' ' + shortenIdentifier(item.id, peers.get(item.id)) : '')
                    }
                    id={item.id}
                    installed={installed}
                  />
                </li>
              );
            })}
          </ul>
        ) : (
          <p role="status">No extensions found. Try the beginning of a title or leave the search empty.</p>
        );
      }}
    </Browse>
  );
}

function ReleaseStatus({
  api,
  disabled,
  selection,
  backup,
  revoked,
}: Pick<Controls, 'api' | 'disabled'> & {
  selection: CatalogueSelection;
  backup: boolean;
  revoked: boolean;
}) {
  const action = useAction();
  const [result, setResult] = useState<ListingStatus>();
  const check = api.checkExtensionListing;
  if (!check) return null;
  return (
    <div className="grid gap-1">
      <div className="actions">
        <span>
          {backup ? 'Rollback copy' : 'Installed'} · {selection.releaseId}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled || action.pending}
          onClick={() => void action.run(async () => setResult(await check(selection)))}
        >
          {backup ? 'Check rollback status' : 'Check REZICS status'}
        </Button>
        <Report api={api} disabled={disabled} selection={selection} />
      </div>
      {action.pending && <Pending>Checking release status…</Pending>}
      <Failure error={action.error} />
      {result && !revoked && (
        <p role={result.state === 'revoked' ? 'alert' : 'status'}>
          Last check · {result.state}. {result.reason && <bdi>{result.reason} </bdi>}
          {result.state === 'withdrawn' && 'Your local copy is unchanged.'}
        </p>
      )}
    </div>
  );
}

export function InstalledListing({ extension, ...controls }: Controls & { extension: WorkbenchExtension }) {
  const id = extension.manifest.id;
  function selection(source: ExtensionOrigin | undefined) {
    if (source?.kind === 'github' && source.catalogue)
      return { packageId: id, releaseId: source.tag, signature: source.catalogue.signature };
  }
  const current = selection(extension.source);
  const backup = selection(extension.rollback?.source ?? extension.revokedBackup?.source);
  if (!current && !backup) return null;
  return (
    <div className="market-installed grid gap-2 justify-items-start text-sm wrap-anywhere">
      {current && (
        <ReleaseStatus
          {...controls}
          key={current.signature}
          selection={current}
          backup={false}
          revoked={!!extension.revocation}
        />
      )}
      {backup && (
        <ReleaseStatus
          {...controls}
          key={backup.signature}
          selection={backup}
          backup
          revoked={!!extension.revokedBackup}
        />
      )}
      {current && <Versions {...controls} id={id} installed={extension} />}
    </div>
  );
}
