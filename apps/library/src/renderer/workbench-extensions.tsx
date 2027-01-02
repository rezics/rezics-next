import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Identifier } from './identifier';
import type {
  CatalogueSelection,
  ExtensionDependency,
  ExtensionEdit,
  ExtensionReview,
  WorkbenchExtension,
  WorkbenchState,
} from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { FileUp, Star } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import type { MarketplaceApi, MarketplaceRepository } from '../shared/marketplace';
import { CatalogueVersions, ListingCheck } from './extension-catalogue';
import { ExtensionActivityPanel } from './extension-activity';
import { ExtensionRollbackAction, ExtensionTrust } from './extension-trust';
import { Marketplace, ShareExtension, TargetNotice } from './marketplace';
import {
  checkDependency,
  dependencyImpact,
  DependencyReview,
  hasDependencyDetails,
  InstalledDependencies,
  type DependencyActions,
} from './marketplace-dependencies';
import { allExtensions, extensionStatus, matchesExtension } from './marketplace-model';
import { Failure, Pending, useAction, useRemote } from './actions';
import { ConfirmAction } from './confirm-action';
import { useConnection } from './library-mode';

type ExtensionApi = Pick<
  DesktopApi,
  | 'listWorkbenchExtensions'
  | 'onExtensionActivityChanged'
  | 'listExtensionActivity'
  | 'clearExtensionActivity'
  | 'copyExtensionDiagnostic'
  | 'onExtensionsChanged'
  | 'chooseWorkbenchExtension'
  | 'previewGitHubExtension'
  | 'installWorkbenchExtension'
  | 'editWorkbenchExtension'
> &
  Partial<MarketplaceApi>;

type Candidate = ExtensionReview & { example?: boolean; requested?: ExtensionDependency };

function Review({
  review,
  state,
  copy,
  online,
  pending,
  install,
  cancel,
}: {
  review: Candidate;
  state: WorkbenchState | undefined;
  copy: ExtensionApi['copyMarketplaceLink'];
  online: boolean;
  pending: boolean;
  install: () => void;
  cancel: () => void;
}) {
  const { replaces } = review;
  const disconnected = review.source.kind === 'github' && !online;
  const installed = state?.extensions.find(({ manifest }) => manifest.id === review.manifest.id);
  const previous = installed?.source;
  const previousProof = previous?.kind === 'github' && previous.catalogue;
  const proof = review.source.kind === 'github' && review.source.catalogue;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section className="stack border-y border-border py-4" aria-label="Review extension">
      <h3 tabIndex={-1} ref={heading} className="wrap-anywhere">
        Review <bdi>{review.manifest.name}</bdi> ·{' '}
        {replaces && replaces.version !== review.manifest.version && <>{replaces.version} → </>}
        {review.manifest.version}
      </h3>
      <NativeDisclosure label="Verify extension in this Library profile">
        <Identifier full value={review.manifest.id} label="Extension" />
      </NativeDisclosure>
      {replaces && (
        <p className="text-sm wrap-anywhere">
          {replaces.identical
            ? 'This exact package is already installed.' +
              (installed?.rollback ? ' The saved copy of ' + installed.rollback.version + ' stays available.' : '')
            : installed?.revocation
              ? 'The revoked copy cannot be restored.' +
                (installed.rollback ? ' The saved copy of ' + installed.rollback.version + ' stays available.' : '')
              : 'Launcher saves ' +
                replaces.version +
                ' and its settings for rollback' +
                (installed?.rollback ? ', replacing the saved copy of ' + installed.rollback.version : '') +
                '.'}
          {!replaces.enabled && ' The extension will stay disabled.'}
        </p>
      )}
      {review.example && <Badge variant="secondary">Included example</Badge>}
      {review.requested && (
        <p className="muted wrap-anywhere">
          Matches the requested dependency{' '}
          <code>
            {review.requested.id} {review.requested.version}
          </code>
          . Check the publisher and permissions independently.
        </p>
      )}
      {previousProof && !proof && (
        <p role="alert">This direct update has no REZICS listing proof. Check the publisher independently.</p>
      )}
      {previousProof &&
        proof &&
        (previousProof.accountId !== proof.accountId || previousProof.publicKey !== proof.publicKey) && (
          <p role="alert">
            The publisher account or signing key changed. Check the new publisher before replacing this extension.
          </p>
        )}
      <DependencyReview plan={review.dependencyPlan} />
      <ExtensionTrust review={review} previous={previous} example={!!review.example} />
      {state && <TargetNotice manifest={review.manifest} state={state} />}
      <ShareExtension source={review.source} copy={copy} />
      {disconnected && !replaces?.identical && (
        <p role="status">
          {proof
            ? 'Reconnect to verify the REZICS listing and GitHub release.'
            : 'Reconnect to verify and install this GitHub release.'}
        </p>
      )}
      <div className="actions">
        {!replaces?.identical && (
          <Button disabled={pending || disconnected} onClick={install}>
            {replaces ? 'Replace extension' : 'Install extension'}
          </Button>
        )}
        <Button variant={replaces?.identical ? 'default' : 'outline'} disabled={pending} onClick={cancel}>
          {replaces?.identical ? 'Done' : 'Cancel'}
        </Button>
      </div>
    </section>
  );
}

function InstalledExtension({
  peers,
  extension,
  dependencies,
  disable,
  api,
  favorite,
  locked,
  edit,
  remove,
  update,
  previewListing,
  openSupport,
  toggleFavorite,
}: {
  peers: readonly string[] | undefined;
  extension: WorkbenchExtension;
  dependencies: DependencyActions;
  disable: () => Promise<unknown>;
  api: ExtensionApi;
  favorite: boolean;
  locked: boolean;
  edit: (value: ExtensionEdit) => void;
  remove: () => Promise<unknown>;
  update: (() => void) | undefined;
  previewListing: (selection: CatalogueSelection) => void;
  openSupport: (() => void) | undefined;
  toggleFavorite: () => void;
}) {
  const { state, online } = dependencies;
  const { safeMode } = state;
  const { dependencyPlan } = extension;
  const affected = dependencyPlan?.affected;
  const { manifest, enabled, revision, source, settings, rollback, revocation, revokedBackup } = extension;
  const { id, name, version, contributes } = manifest;
  const blocked = !!(revocation || dependencyPlan?.blocked);
  const saved = revokedBackup ?? rollback;
  const listed = source.kind === 'github' && source.catalogue;
  const savedListed = saved?.source.kind === 'github' && saved.source.catalogue;
  const checks = { api, disabled: !online || locked };
  const reference = peers && shortenIdentifier(id, peers);
  const title = reference ? name + ' ' + reference : name;
  const hasGameTools =
    contributes.games?.length ||
    contributes.loaders?.length ||
    contributes.resources?.length ||
    contributes.views?.some((v) => v.location === 'game') ||
    contributes.commands?.some((c) => c.game) ||
    contributes.surfaces?.some((s) => s.game);
  const scopeId = useId();
  const scope = hasGameTools
    ? 'All compatible game installations in this Library profile share this setting.'
    : 'This preference applies to the whole Library profile.';
  const scopeNote = (
    <p className="basis-full text-sm" id={scopeId}>
      {scope}
    </p>
  );
  const toggleLabel = enabled ? 'Disable' : 'Enable';
  const toggleProps = { 'aria-label': toggleLabel + ' ' + title, 'aria-describedby': scopeId };
  const toggle =
    enabled && affected?.length ? (
      <ConfirmAction
        key={'disable-' + revision}
        label="Disable"
        triggerProps={toggleProps}
        title={
          <>
            Disable <bdi>{name}</bdi>?
            {reference && (
              <code className="block text-sm font-normal" dir="ltr">
                {reference}
              </code>
            )}
          </>
        }
        description={
          <>
            {scope}
            <span className="mt-2 block font-medium text-foreground">
              These extensions will stop working until the requirements are met.
            </span>
            <span className="mt-1 block max-h-[30dvh] overflow-auto">{affected.join(', ')}</span>
          </>
        }
        disabled={locked}
        confirm={disable}
      />
    ) : (
      <Button
        variant="outline"
        size="sm"
        {...toggleProps}
        disabled={locked || (!enabled && !!revocation)}
        onClick={() =>
          edit({
            action: enabled ? 'disable' : 'enable',
            id,
            revision,
          })
        }
      >
        {toggleLabel}
      </Button>
    );
  const removeAction = (
    <ConfirmAction
      key={'remove-' + revision}
      label="Remove"
      title={`Remove ${name}?`}
      description={[
        saved
          ? 'This removes both versions and their settings. Your games and mod files stay on this device.'
          : 'This removes its settings and contributions. Your games and mod files stay on this device.',
        dependencyImpact(dependencyPlan),
      ]
        .filter(Boolean)
        .join(' ')}
      disabled={locked}
      destructive
      confirm={remove}
    />
  );
  const github = source.kind === 'github' && (
    <Button variant="outline" size="sm" disabled={locked || !update} onClick={update}>
      {revocation ? 'Look for a replacement on GitHub' : listed ? 'Check GitHub directly' : 'Check for update'}
    </Button>
  );
  return (
    <li className="row-item pb-2" id={'provider-' + id} tabIndex={-1}>
      <div className="row-content">
        <div className="row-text">
          <strong>
            {name} {peers && <Identifier value={id} peers={peers} label="Extension" />}
          </strong>
          <MetaLine className="muted" items={[version, source.kind === 'github' ? source.repository : 'Local file']} />
        </div>
        <div className="actions sm:justify-end sm:text-end">
          {!revocation && scopeNote}
          <Badge variant={enabled && !safeMode && !blocked ? 'secondary' : 'outline'}>
            {extensionStatus(extension, safeMode)}
          </Badge>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={'Favorite ' + title}
            aria-pressed={favorite}
            disabled={locked}
            onClick={toggleFavorite}
          >
            <Star aria-hidden="true" fill={favorite ? 'currentColor' : 'none'} />
          </Button>
          {!revocation && (
            <>
              {toggle}
              {github}
              {removeAction}
            </>
          )}
        </div>
      </div>
      {openSupport && hasGameTools && enabled && !safeMode && !blocked && (
        <Button variant="link" size="sm" disabled={locked} onClick={openSupport}>
          Check game support
        </Button>
      )}
      <div className="market-installed grid gap-2 justify-items-start text-sm wrap-anywhere">
        {revocation && (
          <>
            <p role="alert">
              <strong>{version} blocked on this device</strong>
              <br />
              REZICS revoked this file. {revocation.reason && <bdi>{revocation.reason}</bdi>}
            </p>
            {scopeNote}
            <div className="actions">
              <span>Saved preference · {enabled ? 'Enabled' : 'Disabled'}</span>
              {toggle}
            </div>
          </>
        )}
        {!online && (listed || savedListed) && (
          <p className="muted">Offline · Status checks are unavailable. Existing blocks still apply.</p>
        )}
        <ListingCheck extension={extension} {...checks} />
        {saved && (
          <div className="grid w-full min-w-0 justify-items-start gap-2 border-y border-border py-3">
            <strong>Saved copy · {saved.version}</strong>
            {revokedBackup ? (
              <p role="alert">
                Rollback unavailable. REZICS revoked this copy.{' '}
                {revokedBackup.reason && <bdi>{revokedBackup.reason}</bdi>}
              </p>
            ) : (
              <p>Rollback replaces {version} and its settings with this saved copy.</p>
            )}
            <ListingCheck extension={extension} {...checks} backup />
            {!revokedBackup && (
              <>
                {hasDependencyDetails(rollback?.dependencyPlan) && (
                  <NativeDisclosure
                    label={'Dependencies after rollback to ' + rollback.version}
                    open={rollback.dependencyPlan.blocked || rollback.dependencyPlan.affected.length > 0}
                  >
                    <DependencyReview plan={rollback.dependencyPlan} />
                  </NativeDisclosure>
                )}
                <ExtensionRollbackAction key={extension.revision} extension={extension} disabled={locked} edit={edit} />
              </>
            )}
          </div>
        )}
        {listed && (
          <CatalogueVersions {...checks} title={title} id={id} installed={extension} review={previewListing} />
        )}
        {revocation && (
          <>
            {github && (
              <p className="muted">The direct GitHub option downloads a release for review without REZICS proof.</p>
            )}
            <div className="actions">
              {github}
              {removeAction}
            </div>
          </>
        )}
      </div>
      {!revocation && <InstalledDependencies plan={dependencyPlan} actions={dependencies} />}
      {manifest.contributes.settings?.map((setting) => (
        <label key={setting.id} className="flex items-center gap-2 py-1 text-sm wrap-anywhere">
          <Checkbox
            name={`${id}/${setting.id}`}
            checked={settings[setting.id] ?? setting.default}
            disabled={locked}
            onCheckedChange={(value) => edit({ action: 'configure', id, revision, key: setting.id, value })}
          />
          {setting.title}
        </label>
      ))}
      <NativeDisclosure label="Source and permissions">
        <p>
          Extension <Identifier full value={id} label="Extension" />
        </p>
        <ExtensionTrust review={extension} installed />
        <TargetNotice manifest={manifest} state={state} />
        <ShareExtension source={source} copy={api.copyMarketplaceLink} />
      </NativeDisclosure>
    </li>
  );
}

export function WorkbenchExtensions({
  api,
  offline,
  initialProvider,
  initialExample,
  openSupport,
}: {
  api: ExtensionApi;
  offline: boolean;
  initialExample?: string | undefined;
  initialProvider?: string | undefined;
  openSupport?: () => void;
}) {
  const fields = useId();
  const online = useConnection();
  const [url, setUrl] = useState('');
  const [sha, setSha] = useState('');
  const [review, setReview] = useState<Candidate>();
  const [hint, setHint] = useState<ExtensionDependency>();
  const usingHint = !!hint;
  const [filter, setFilter] = useState(allExtensions);
  const [focus, setFocus] = useState<string | undefined>(initialProvider ? 'provider-' + initialProvider : undefined);
  const state = useRemote(api.listWorkbenchExtensions);
  useEffect(() => {
    if (!focus || state.pending || !state.data) return;
    const target = document.getElementById(focus);
    if (!target && initialProvider && focus === 'provider-' + initialProvider && api.previewMarketplaceExample) {
      setFilter({ ...allExtensions, query: initialProvider });
      setFocus('extension-search');
      return;
    }
    target?.focus();
    if (focus === 'extension-search') target?.scrollIntoView({ block: 'start' });
    setFocus(undefined);
  }, [api, focus, initialProvider, state.pending, state.data]);
  const [notice, setNotice] = useState('');
  const reload = state.reload;
  const generation = useRef(0);
  useEffect(
    () =>
      api.onExtensionsChanged(() => {
        generation.current += 1;
        setReview(undefined);
        if (usingHint) {
          setHint(undefined);
          setUrl('');
          setSha('');
        }
        reload();
      }),
    [api, reload, usingHint],
  );
  const action = useAction();
  const failure = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (action.error) failure.current?.focus();
  }, [action.error]);
  const locked = action.pending || !!review || state.pending;
  const installed = state.data;
  const previewExample = api.previewMarketplaceExample;
  const favorites = installed?.favorites ?? [];
  const visible =
    installed?.extensions.filter((item) => matchesExtension(filter, item.manifest, favorites, item)) ?? [];
  const peers = identityPeers(
    visible,
    (row) => row.manifest.id,
    // The toggle and its confirmation identify the extension by name.
    (row) => [row.manifest.name],
  );
  const missing = favorites.filter((id) => !installed?.extensions.some(({ manifest }) => manifest.id === id));

  function preview(
    read: () => Promise<ExtensionReview | null>,
    options: {
      updating?: WorkbenchExtension;
      repository?: MarketplaceRepository;
      example?: string;
      requested?: ExtensionDependency;
      hintedRepository?: string;
    } = {},
  ) {
    const { updating, repository, example, requested, hintedRepository } = options;
    void action.run(async () => {
      setNotice('');
      const started = generation.current;
      const next = await read();
      if (!next) return;
      if (generation.current !== started) throw new Error('Extensions changed. Review this source again.');
      if (
        repository &&
        (next.source.kind !== 'github' ||
          next.source.repositoryId !== repository.id ||
          next.source.repository.toLowerCase() !== repository.repository.toLowerCase())
      )
        throw new Error('The GitHub repository changed. Search again before reviewing the release.');
      if (example && (next.manifest.id !== example || next.source.kind !== 'file'))
        throw new Error('Choose the included example again.');
      if (requested) checkDependency(next, requested, hintedRepository);
      if (updating) {
        if (next.manifest.id !== updating.manifest.id)
          throw new Error('This GitHub release belongs to another extension.');
        if (next.source.sha256 === updating.source.sha256) {
          setNotice(`${updating.manifest.name} is up to date.`);
          return;
        }
      }
      setReview({ ...next, ...(example && { example: true }), ...(requested && { requested }) });
    });
  }

  const requestedExample = useRef(initialExample);
  useEffect(() => {
    const id = requestedExample.current;
    if (!id || !previewExample || locked || !installed || state.error) return;
    requestedExample.current = undefined;
    if (installed.extensions.some((item) => item.manifest.id === id)) {
      setFocus('provider-' + id);
      return;
    }
    preview(() => previewExample(id), { example: id });
  }, [previewExample, locked, installed, state.error]);

  function previewListing(selection: CatalogueSelection) {
    const read = api.previewListedExtension;
    if (read && online && !locked) preview(() => read(selection));
  }

  function install(revision: string) {
    void action.run(async () => {
      try {
        const { manifest, dependencyPlan, replaces } = await api.installWorkbenchExtension(revision);
        setNotice(
          `Installed ${manifest.name} ${manifest.version}.` +
            (replaces?.enabled === false
              ? ' Still disabled.'
              : dependencyPlan?.blocked
                ? ' Waiting for required dependencies.'
                : ''),
        );
        setHint(undefined);
        setUrl('');
        setSha('');
        setFilter(allExtensions);
        setFocus('provider-' + manifest.id);
      } finally {
        setReview(undefined);
        reload();
      }
    });
  }

  async function change(edit: ExtensionEdit): Promise<WorkbenchState> {
    setNotice('');
    try {
      return await api.editWorkbenchExtension(edit);
    } finally {
      reload();
    }
  }
  function edit(edit: ExtensionEdit) {
    void action.run(async () => {
      const result = await change(edit);
      if (edit.action === 'rollback') {
        const restored = result.extensions.find((item) => item.manifest.id === edit.id);
        if (restored) {
          setNotice(
            'Restored ' +
              restored.manifest.name +
              ' ' +
              restored.manifest.version +
              ' and its settings.' +
              (restored.enabled ? '' : ' Still disabled.'),
          );
          setFocus('provider-' + edit.id);
        }
      }
      if (edit.action === 'safe-mode' && !edit.enabled && result.safeMode) {
        setNotice('Safe mode is still active. Check your Library startup settings.');
      }
    });
  }
  function dependencyActions(state: WorkbenchState): DependencyActions {
    return {
      state,
      locked,
      online,
      inspect(id) {
        setFilter(allExtensions);
        setFocus('provider-' + id);
      },
      included: previewExample
        ? (requested) => preview(() => previewExample(requested.id), { example: requested.id, requested })
        : undefined,
      chooseFile: (requested) => preview(api.chooseWorkbenchExtension, { requested }),
      useHint(requested) {
        setHint(requested);
        setUrl('https://github.com/' + requested.github);
        setSha('');
        setNotice('');
        setFocus(fields + '-github');
      },
      update(requested, updating) {
        const { source } = updating;
        if (source.kind !== 'github') return;
        preview(() => api.previewGitHubExtension('https://github.com/' + source.repository, undefined, requested.id), {
          requested,
          updating,
        });
      },
    };
  }

  function toggleFavorite(id: string) {
    edit({
      action: 'favorites',
      ids: favorites.includes(id) ? favorites.filter((item) => item !== id) : [...favorites, id],
    });
  }

  return (
    <section className="stack border-b border-border pb-5" aria-labelledby={fields}>
      <div className="section-heading">
        <h2 id={fields}>Launcher extensions</h2>
        <Button
          variant="outline"
          disabled={locked}
          id={fields + '-file'}
          onClick={() => preview(api.chooseWorkbenchExtension, hint ? { requested: hint } : {})}
        >
          <FileUp aria-hidden="true" /> Open .rezext file
        </Button>
      </div>
      <form
        className={review ? 'hidden' : 'grid gap-2'}
        onSubmit={(event) => {
          event.preventDefault();
          if (!locked && url.trim() && online) {
            preview(
              async () => {
                if (hint?.github) {
                  const project = 'https://github.com/' + hint.github.toLowerCase();
                  const entered = url.trim().toLowerCase();
                  if (entered !== project && !entered.startsWith(project + '/'))
                    throw new Error('Use a release from the suggested repository or clear the hint first.');
                }
                return api.previewGitHubExtension(url.trim(), sha.trim().toLowerCase() || undefined);
              },
              hint?.github ? { requested: hint, hintedRepository: hint.github } : {},
            );
          }
        }}
      >
        <Field>
          <FieldLabel htmlFor={fields + '-github'}>GitHub repository or release URL</FieldLabel>
          {hint && (
            <div className="actions text-sm wrap-anywhere">
              <p>
                Unverified hint for{' '}
                <code>
                  {hint.id} {hint.version}
                </code>{' '}
                · {hint.github}. Verify this repository before requesting a release.
              </p>
              <Button
                variant="outline"
                type="button"
                size="sm"
                disabled={locked}
                onClick={() => {
                  setHint(undefined);
                  setUrl('');
                  setSha('');
                }}
              >
                Clear hint
              </Button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Input
              type="url"
              name="githubUrl"
              id={fields + '-github'}
              className="min-w-0 flex-[1_1_16rem]"
              placeholder="https://github.com/owner/repository"
              maxLength={512}
              value={url}
              autoComplete="off"
              spellCheck={false}
              disabled={locked}
              onChange={(event) => setUrl(event.target.value)}
            />
            <Button type="submit" disabled={locked || !online || !url.trim()}>
              Review GitHub release
            </Button>
          </div>
        </Field>
        <p className="muted">
          {!online
            ? 'No connection. Install a local file now or check GitHub later.'
            : offline
              ? 'Reviewing a release contacts GitHub once requested. No REZICS account is needed.'
              : 'Use the latest stable release, a version tag or a direct .rezext download link.'}
        </p>
        <NativeDisclosure label={sha ? 'Expected SHA-256 set' : 'Add an expected SHA-256'}>
          <Field>
            <FieldLabel htmlFor={fields + '-hash'}>Expected SHA-256 (optional)</FieldLabel>
            <Input
              id={fields + '-hash'}
              name="sha256"
              value={sha}
              maxLength={64}
              spellCheck={false}
              disabled={locked}
              onChange={(event) => setSha(event.target.value)}
            />
          </Field>
        </NativeDisclosure>
      </form>
      {review && (
        <Review
          review={review}
          state={installed}
          copy={api.copyMarketplaceLink}
          online={online}
          pending={action.pending}
          install={() => install(review.revision)}
          cancel={() => {
            setReview(undefined);
            setFocus(fields + (review.source.kind === 'file' ? '-file' : '-github'));
          }}
        />
      )}
      {action.pending && <Pending>Working on the extension…</Pending>}
      {action.error && (
        <div ref={failure} tabIndex={-1}>
          <Failure error={action.error} />
        </div>
      )}
      {notice && (
        <p className="muted wrap-anywhere" role="status">
          {notice}
        </p>
      )}
      <ExtensionActivityPanel api={api} />
      {state.pending && !installed && <Pending>Reading installed extensions…</Pending>}
      <Failure error={state.error} retry={reload} />
      {installed && (
        <>
          {previewExample && (
            <Marketplace
              api={api}
              state={installed}
              online={online}
              locked={locked}
              filter={filter}
              setFilter={setFilter}
              previewListing={previewListing}
              previewExample={(id) => preview(() => previewExample(id), { example: id })}
              previewRepository={(repository) =>
                preview(() => api.previewGitHubExtension('https://github.com/' + repository.repository), { repository })
              }
            />
          )}
          <div className="section-heading">
            <h3>Installed on this device</h3>
            <Button
              variant="outline"
              size="sm"
              disabled={locked || installed.repairs?.some((item) => item.id === 'preferences')}
              onClick={() => edit({ action: 'safe-mode', enabled: !installed.safeMode })}
            >
              {installed.safeMode ? 'Exit safe mode' : 'Start safe mode'}
            </Button>
          </div>
          {installed.safeMode && (
            <p role="status">Safe mode pauses all installed Launcher extensions. Built-in features remain available.</p>
          )}
          {installed.issues.map((message, i) => (
            <Failure key={i} error={message} />
          ))}
          {installed.repairs?.map(({ id, revision }) => (
            <div key={id} className="grid justify-items-start gap-1 text-sm">
              {id !== 'preferences' && <Identifier value={id} label="Damaged extension" />}
              <ConfirmAction
                label={id === 'preferences' ? 'Reset damaged preferences' : 'Set aside damaged extension'}
                title={id === 'preferences' ? 'Reset extension preferences?' : 'Set aside ' + id + '?'}
                description={
                  id === 'preferences'
                    ? 'Keep a local backup, clear favorites and stay in safe mode. Games and installed extensions are preserved.'
                    : 'Keep a local backup of this record and free its installation slot. Review the source again to reinstall it. Your game and mod files are preserved.'
                }
                disabled={locked}
                destructive
                confirm={() => change({ action: 'quarantine', id, revision })}
              />
            </div>
          ))}
          {!installed.extensions.length && <p className="muted">No Launcher extensions installed yet.</p>}
          {installed.extensions.length > 0 && !visible.length && (
            <p className="muted">No installed extensions match these filters.</p>
          )}
          <ul className="rows">
            {visible.map((item) => {
              const { manifest, source, revision } = item;
              return (
                <InstalledExtension
                  peers={peers.get(manifest.id)}
                  key={manifest.id}
                  extension={item}
                  openSupport={openSupport}
                  previewListing={previewListing}
                  api={api}
                  dependencies={dependencyActions(installed)}
                  disable={() => change({ action: 'disable', id: manifest.id, revision })}
                  locked={locked}
                  favorite={favorites.includes(manifest.id)}
                  edit={edit}
                  toggleFavorite={() => toggleFavorite(manifest.id)}
                  remove={() => change({ action: 'remove', id: manifest.id, revision })}
                  update={
                    online && source.kind === 'github'
                      ? () =>
                          preview(
                            () =>
                              api.previewGitHubExtension(
                                `https://github.com/${source.repository}`,
                                undefined,
                                manifest.id,
                              ),
                            { updating: item },
                          )
                      : undefined
                  }
                />
              );
            })}
          </ul>
          {missing.length > 0 && (
            <NativeDisclosure label="Favorites not installed on this device">
              <ul className="rows">
                {missing.map((id) => (
                  <li key={id} className="row-content">
                    <Identifier value={id} peers={missing} label="Missing extension" />
                    <Button size="sm" variant="ghost" disabled={locked} onClick={() => toggleFavorite(id)}>
                      Remove favorite
                    </Button>
                  </li>
                ))}
              </ul>
            </NativeDisclosure>
          )}
        </>
      )}
    </section>
  );
}
