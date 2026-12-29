import type { CatalogueSelection, ExtensionManifest, ExtensionReview, WorkbenchState } from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Check, Copy, Gamepad2, Layers, Library, PanelsTopLeft, Search, Server, Terminal } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  marketplaceExamples,
  type MarketplaceApi,
  type MarketplacePage,
  type MarketplaceRepository,
} from '../shared/marketplace';
import { Failure, Pending, useAction } from './actions';
import {
  allExtensions,
  categories,
  describeExtension,
  matchesExtension,
  missingTargets,
  type MarketplaceFilter,
} from './marketplace-model';
import { CatalogueSearch } from './extension-catalogue';
import './marketplace.css';

type CopyValue = MarketplaceApi['copyMarketplaceLink'] | undefined;

function CopyButton({ copy, value, label }: { copy: CopyValue; value: string; label: string }) {
  const action = useAction();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);
  if (!copy) return null;
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        disabled={action.pending}
        aria-label={label}
        onClick={() =>
          void action.run(async () => {
            await copy(value);
            setCopied(true);
          })
        }
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        <span aria-live="polite">{copied ? 'Copied' : label}</span>
      </Button>
      <Failure error={action.error} />
    </>
  );
}

export function ShareExtension({ source, copy }: { source: ExtensionReview['source']; copy: CopyValue }) {
  if (!copy) return null;
  return (
    <div className="actions">
      {source.kind === 'github' && <CopyButton copy={copy} value={source.url} label="Copy release link" />}
      <CopyButton copy={copy} value={source.sha256} label="Copy SHA-256" />
      {source.kind === 'file' && (
        <span className="muted">Share the matching file or the name of the included example.</span>
      )}
    </div>
  );
}

export function TargetNotice({ manifest, state }: { manifest: ExtensionManifest; state: WorkbenchState }) {
  const missing = missingTargets(manifest, state);
  if (!missing.length) return null;
  return <p className="muted wrap-anywhere">Install or enable the game provider to use {missing.join(', ')}.</p>;
}

type Props = {
  api: Partial<MarketplaceApi>;
  state: WorkbenchState;
  locked: boolean;
  online: boolean;
  filter: MarketplaceFilter;
  setFilter: (filter: MarketplaceFilter) => void;
  previewExample: (id: string) => void;
  previewListing: (selection: CatalogueSelection) => void;
  previewRepository: (repository: MarketplaceRepository) => void;
};

function GitHubSearch({
  api,
  locked,
  online,
  query,
  previewRepository,
}: Pick<Props, 'api' | 'locked' | 'online' | 'previewRepository'> & { query: string }) {
  const action = useAction();
  const [result, setResult] = useState<MarketplacePage & { page: number }>();
  const search = api.searchMarketplace;
  if (!search) return null;
  function load(page: number) {
    if (search && online) void action.run(async () => setResult({ ...(await search(query, page)), page }));
  }
  const disabled = !online || locked || action.pending;
  return (
    <>
      <Button variant="outline" disabled={disabled} onClick={() => load(1)}>
        Search GitHub
      </Button>
      {action.pending && <Pending>Searching public repositories on GitHub…</Pending>}
      <Failure error={action.error} />
      {result && (
        <section className="market-community" aria-label="GitHub community results">
          <div className="section-heading">
            <h3>GitHub community · Page {result.page}</h3>
            <Button size="sm" variant="ghost" disabled={action.pending} onClick={() => setResult(undefined)}>
              Hide results
            </Button>
          </div>
          <p className="muted">
            Authors choose the topic. A repository may have no compatible release. Review permissions before installing.
          </p>
          {result.incomplete && <p role="status">GitHub search results may be incomplete.</p>}
          {!result.items.length && (
            <p role="status">
              No matching public repositories on this page. Try other words or paste a release link above.
            </p>
          )}
          <ul className="rows">
            {result.items.map((item) => (
              <li className="row-content row-item" key={item.id}>
                <div className="row-text">
                  <div className="actions">
                    <strong>{item.repository}</strong>
                    <Badge variant="outline">Unverified</Badge>
                  </div>
                  {item.description && <p className="muted">{item.description}</p>}
                </div>
                <div className="actions">
                  <CopyButton
                    copy={api.copyMarketplaceLink}
                    value={'https://github.com/' + item.repository}
                    label="Copy repository link"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={disabled}
                    aria-label={'Review latest release of ' + item.repository}
                    onClick={() => previewRepository(item)}
                  >
                    Review latest
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <div className="actions">
            {result.page > 1 && (
              <Button size="sm" variant="outline" disabled={disabled} onClick={() => load(result.page - 1)}>
                Previous repositories
              </Button>
            )}
            {result.more && (
              <Button size="sm" variant="outline" disabled={disabled} onClick={() => load(result.page + 1)}>
                Next repositories
              </Button>
            )}
          </div>
        </section>
      )}
    </>
  );
}

function exampleIcon(contributes: ExtensionManifest['contributes']) {
  if (contributes.libraries) return Library;
  if (contributes.games) return Gamepad2;
  if (contributes.servers) return Server;
  if (contributes.loaders) return Layers;
  if (contributes.commands) return Terminal;
  return PanelsTopLeft;
}

function Example({
  manifest,
  state,
  locked,
  previewExample,
}: Pick<Props, 'state' | 'locked' | 'previewExample'> & { manifest: ExtensionManifest }) {
  const Icon = exampleIcon(manifest.contributes);
  const { kinds, targets } = describeExtension(manifest);
  return (
    <li className="market-example">
      <Icon aria-hidden="true" className="market-symbol" />
      <div className="row-text">
        <strong>{manifest.name}</strong>
        <span className="muted">{[...kinds, ...targets].join(' · ')}</span>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={locked}
        aria-label={'Review ' + manifest.name}
        onClick={() => previewExample(manifest.id)}
      >
        Review
      </Button>
      <div className="market-summary">
        {manifest.description && <p>{manifest.description}</p>}
        {manifest.dependencies?.map((dependency) => (
          <p key={dependency.id} className="muted">
            {dependency.optional ? 'Optional' : 'Requires'} ·{' '}
            <code>
              {dependency.id} {dependency.version}
            </code>
          </p>
        ))}
        <TargetNotice manifest={manifest} state={state} />
      </div>
    </li>
  );
}

export function Marketplace({
  api,
  state,
  online,
  locked,
  filter,
  setFilter,
  previewExample,
  previewRepository,
  previewListing,
}: Props) {
  const { query, category } = filter;
  const [expanded, setExpanded] = useState(false);
  const installed = new Set(state.extensions.map(({ manifest }) => manifest.id));
  const examples = marketplaceExamples.filter(
    (item) => !installed.has(item.id) && matchesExtension(filter, item, state.favorites),
  );
  const hasResources =
    marketplaceExamples.some(({ contributes }) => contributes.resources) ||
    state.extensions.some(({ manifest }) => manifest.contributes.resources);
  const blocked = state.extensions.filter((item) => item.enabled && item.dependencyPlan?.blocked).length;
  const limit = !query.trim() && category === 'All' && !expanded ? 4 : examples.length;
  return (
    <section className="market" aria-label="Discover extensions">
      <div className="market-search">
        <label className="installed-search">
          <Search aria-hidden="true" />
          <span className="sr-only">Search extensions</span>
          <Input
            type="search"
            name="marketplaceQuery"
            id="extension-search"
            maxLength={97}
            autoComplete="off"
            spellCheck={false}
            value={query}
            placeholder="Search extensions by name, game or publisher"
            onChange={(event) => setFilter({ ...filter, query: event.target.value })}
          />
        </label>
        <CatalogueSearch
          key={'catalogue-' + query.trim()}
          api={api}
          disabled={!online || locked}
          state={state}
          query={query.trim()}
          review={previewListing}
        />
        <GitHubSearch
          key={'github-' + query.trim()}
          api={api}
          online={online}
          locked={locked}
          query={query.trim()}
          previewRepository={previewRepository}
        />
        <p className="muted">
          {online
            ? 'Typing filters this device. Search REZICS by title prefix or send keywords to GitHub. Leave blank to browse.'
            : 'No connection. Browse included examples and installed extensions offline.'}
        </p>
      </div>
      <div role="group" aria-label="Filter on this device" className="actions">
        {categories
          .filter((name) => {
            if (category === name) return true;
            if (name === 'Resources') return hasResources;
            if (name === 'Blocked') return blocked > 0;
            return true;
          })
          .map((name) => (
            <Button
              key={name}
              size="sm"
              variant={category === name ? 'secondary' : 'ghost'}
              aria-label={name + ' extension filter'}
              aria-pressed={category === name}
              onClick={() => setFilter({ ...filter, category: name })}
            >
              {name}
              {name === 'Blocked' && ' · ' + blocked}
            </Button>
          ))}
        {(query || category !== 'All') && (
          <Button size="sm" variant="link" onClick={() => setFilter(allExtensions)}>
            Clear filters
          </Button>
        )}
      </div>
      <div className="section-heading">
        <h3 aria-live="polite">Included examples · {examples.length}</h3>
        {examples.length > 4 && !query.trim() && category === 'All' && (
          <Button size="sm" variant="ghost" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Show fewer' : 'Show all examples'}
          </Button>
        )}
      </div>
      {examples.length ? (
        <ul className="market-examples" aria-label="Included examples">
          {examples.slice(0, limit).map((manifest) => (
            <Example
              key={manifest.id}
              manifest={manifest}
              state={state}
              locked={locked}
              previewExample={previewExample}
            />
          ))}
        </ul>
      ) : (
        <p className="muted" role="status">
          {query || category !== 'All'
            ? 'No other included examples match these filters.'
            : 'All included examples are installed.'}
        </p>
      )}
      <NativeDisclosure label="Share an extension with the community">
        <p>
          Publish one validated .rezext file as a stable GitHub release. Match the version tag to the manifest and add
          the repository topic <code>rezics-launcher-extension</code> for discovery.
        </p>
        <p className="muted mt-2">
          Copy the exact release link from the review or installed extension. Send the SHA-256 through a trusted
          channel. You can also share the original file offline.
        </p>
      </NativeDisclosure>
    </section>
  );
}
