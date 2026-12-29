import { identityPeers } from '@rezics/ui/short-identifier';
import { Identifier } from './identifier';
import {
  reviewExtensionPermissions,
  type ExtensionEdit,
  type ExtensionOrigin,
  type ExtensionPermission,
  type ExtensionPermissionReview,
  type ExtensionReview,
  type WorkbenchExtension,
} from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useRef, useState } from 'react';
import { extensionProviders } from './marketplace-model';

function Origin({ source, example = false }: { source: ExtensionOrigin; example?: boolean }) {
  return (
    <div className="grid gap-1 text-sm wrap-anywhere">
      {source.kind === 'github' ? (
        <>
          <p>
            GitHub · <strong>{source.repository}</strong> · {source.tag} · {source.asset}
          </p>
          <NativeDisclosure label="Verify GitHub release">
            <p>
              Repository #{source.repositoryId} · Release #{source.releaseId} · Asset #{source.assetId}
            </p>
          </NativeDisclosure>
          {source.catalogue && (
            <>
              <p>
                REZICS publisher ·{' '}
                <strong>
                  <bdi>{source.catalogue.publisher}</bdi>
                </strong>
              </p>
              <p>Signed release · Verify that you trust the author before granting permissions.</p>
              <NativeDisclosure label="Publisher and signature">
                <p>
                  Account <Identifier full value={source.catalogue.accountId} label="Publisher account" />
                </p>
                <p>
                  Ed25519 public key · <code>{source.catalogue.publicKey}</code>
                </p>
                <p>
                  Signature · <code>{source.catalogue.signature}</code>
                </p>
                <p>
                  Asset · <code>{source.url}</code>
                </p>
              </NativeDisclosure>
            </>
          )}
        </>
      ) : example ? (
        <p>Launcher checked this file against the included example. Review its access before installing.</p>
      ) : (
        <p>Local file · Compare this SHA-256 with the value from a trusted author.</p>
      )}
      <p className="muted">
        SHA-256 <code className="block select-all">{source.sha256}</code>
      </p>
    </div>
  );
}

function effect(permission: ExtensionPermission) {
  switch (permission.kind) {
    case 'libraries':
      return 'Add a Library layout.';
    case 'servers':
      return (
        <>
          List{' '}
          <code className="select-all" dir="ltr">
            {permission.address}
          </code>
          .
        </>
      );
    case 'games':
      return (
        <>
          Recognize games by <code>{permission.executable}</code>.
          {permission.evidence && (
            <>
              {' '}
              Check for files <code>{permission.evidence.join(', ')}</code>.
            </>
          )}
          {permission.saveDirectories && (
            <>
              {' '}
              Suggest save folders for review <code>{permission.saveDirectories.join(', ')}</code>.
            </>
          )}
        </>
      );
    case 'collection':
      return (
        <>
          Add a collection for games matching <code>{permission.executable}</code>
          {permission.evidence && (
            <>
              {' '}
              and <code>{permission.evidence.join(', ')}</code>
            </>
          )}
          .
        </>
      );
    case 'settings':
      return 'Store a switch for this extension on this device.';
    case 'resources':
      return (
        <>
          Manage reviewed ZIP resources for <code>{permission.modId}</code> in <code>{permission.folder}</code> of a
          Minecraft instance.
        </>
      );
    case 'views':
      return (
        <>
          Show text in {permission.location === 'game' ? 'game details' : permission.location}
          {permission.game ? (
            <>
              {' '}
              for <code>{permission.game}</code>
            </>
          ) : (
            permission.location !== 'library' && ' for all games'
          )}
          .
        </>
      );
    case 'surfaces':
      if (permission.control)
        return (
          <>
            Show {permission.control} in the {permission.slot} panel
            {permission.game && (
              <>
                {' '}
                for <code>{permission.game}</code>
              </>
            )}
            .
          </>
        );
      return (
        <>
          {permission.mode === 'replace' ? 'Replace' : 'Extend'} the {permission.slot} panel
          {permission.game && (
            <>
              {' '}
              for <code>{permission.game}</code>
            </>
          )}
          .
        </>
      );
    case 'commands':
      return (
        <>
          Run a command with your input and this extension’s settings
          {permission.game ? (
            <>
              {' '}
              for <code>{permission.game}</code>. It also receives the game name and type
              {permission.game === 'rezics.minecraft' && ', Minecraft version and loader'}.
            </>
          ) : (
            ' in Library.'
          )}
        </>
      );
    case 'loaders':
      return (
        <>
          List and import <code>{permission.extensions.join(', ')}</code> files in <code>{permission.directory}</code>{' '}
          for <code>{permission.game}</code>.{' '}
          {permission.strategy === 'rename' ? (
            'Rename files to enable or disable mods.'
          ) : !permission.stateFile ? (
            'Include these names in the primary load order.'
          ) : (
            <>
              Read and edit{' '}
              <code>
                {permission.directory}/{permission.stateFile}
              </code>
              .
              {permission.strategy === 'script' &&
                ' A script receives this file’s contents, mod names, selections and extension settings.'}
            </>
          )}
        </>
      );
  }
}

function PermissionList({ title, items }: { title: string; items: ExtensionPermission[] }) {
  if (!items.length) return null;
  const peers = identityPeers(
    items,
    (item) => item.id,
    (item) => [item.title, item.kind],
  );
  return (
    <div className="grid gap-1">
      <h4 className="font-semibold">{title}</h4>
      <ul className="grid list-disc gap-1 pl-5">
        {items.map((item) => (
          <li
            key={[item.kind, item.id, 'directory' in item && item.directory, 'control' in item && item.control].join(
              '/',
            )}
          >
            <bdi>{item.title}</bdi>{' '}
            {peers.has(item.id) && <Identifier value={item.id} peers={peers.get(item.id)} label="Permission" />} ·{' '}
            {effect(item)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Permissions({ review, comparing }: { review: ExtensionPermissionReview; comparing: boolean }) {
  const { added, retained, removed } = review;
  const active = [...added, ...retained];
  const scripts = active.some(
    (item) => item.kind === 'commands' || (item.kind === 'loaders' && item.strategy === 'script'),
  );
  return (
    <div className="grid gap-2 text-sm wrap-anywhere">
      {comparing && !added.length && <p className="font-semibold">No additional permissions</p>}
      <PermissionList title={comparing ? 'New permissions' : 'What this extension can do'} items={added} />
      <PermissionList title="Permissions removed" items={removed} />
      <PermissionList title="Permissions kept" items={retained} />
      {scripts && (
        <p className="muted">
          Scripts have no direct access to files, credentials or the network.
          {comparing && ' Script behavior can change even when permissions stay the same.'}
        </p>
      )}
      {active.some((item) => item.kind === 'loaders') && (
        <p className="muted">Review each change before Launcher writes mod files. Games may run code from mods.</p>
      )}
      <p className="muted">Permission model v{review.version}</p>
    </div>
  );
}

export function ExtensionTrust({
  review,
  installed = false,
  example = false,
  previous,
}: {
  review: ExtensionReview;
  installed?: boolean;
  example?: boolean;
  previous?: ExtensionOrigin | undefined;
}) {
  const { manifest, source, permissions } = review;
  const providers = extensionProviders(manifest);
  return (
    <div className="@container grid gap-3 text-sm wrap-anywhere">
      <div className="grid gap-4 @2xl:grid-cols-[2fr_3fr]">
        <div className="grid content-start gap-2">
          {manifest.description && (
            <p className="whitespace-pre-wrap">
              <bdi>{manifest.description}</bdi>
            </p>
          )}
          {(source.kind !== 'github' || !source.catalogue) && (
            <p>Declared publisher · {manifest.id.split('.')[0]} (unverified)</p>
          )}
          <Origin source={source} example={example} />
          {providers.length > 0 && (
            <NativeDisclosure label={'Code · ' + [...new Set(providers.map((item) => item.runtime))].join(' and ')}>
              <ul className="divide-y">
                {providers.map((item) => (
                  <li key={item.kind + item.target} className="grid gap-1 py-2">
                    <strong>{item.title}</strong>
                    <span>
                      {item.runtime} · {item.kind} · {item.game}
                    </span>
                    <code className="text-xs select-all">{item.target}</code>
                  </li>
                ))}
              </ul>
            </NativeDisclosure>
          )}
          {review.replaces &&
            previous &&
            (previous.sha256 === source.sha256 ? (
              <p>Same SHA-256 as the installed copy.</p>
            ) : (
              <NativeDisclosure label="Compare installed SHA-256">
                <code className="select-all">{previous.sha256}</code>
              </NativeDisclosure>
            ))}
        </div>
        <Permissions
          review={installed || !permissions ? reviewExtensionPermissions(manifest) : permissions}
          comparing={!installed && !!review.replaces}
        />
      </div>
    </div>
  );
}

export function ExtensionRollbackAction({
  extension,
  disabled,
  edit,
}: {
  extension: WorkbenchExtension;
  disabled: boolean;
  edit: (change: ExtensionEdit) => void;
}) {
  const [reviewing, setReviewing] = useState<string>();
  const details = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const { manifest, revision, rollback } = extension;
  if (!rollback) return null;
  const open = reviewing === revision;
  return (
    <div className="grid gap-2 justify-items-start">
      <Button
        variant={extension.revocation ? 'default' : 'outline'}
        size="sm"
        disabled={disabled}
        ref={trigger}
        aria-expanded={open}
        aria-controls={open ? details : undefined}
        onClick={() => setReviewing(open ? undefined : revision)}
      >
        {'Review rollback to ' + rollback.version}
      </Button>
      {open && (
        <section
          id={details}
          className="grid min-w-0 gap-3 border-l-2 border-border pl-3 text-sm wrap-anywhere"
          aria-label="Review rollback"
        >
          <h4 className="font-semibold">
            Restore <bdi>{manifest.name}</bdi> {rollback.version} in this Launcher profile?
          </h4>
          <p>
            This replaces {manifest.name} {manifest.version} and its settings with {rollback.version} and its saved
            settings. Your preference stays {extension.enabled ? 'enabled' : 'disabled'}. This uses the only saved copy
            and leaves games and mods alone.
          </p>
          <Origin source={rollback.source} />
          <Permissions review={rollback.permissions} comparing />
          <div className="actions">
            <Button
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={() => {
                setReviewing(undefined);
                trigger.current?.focus();
              }}
            >
              Cancel rollback
            </Button>
            <Button
              size="sm"
              disabled={disabled}
              onClick={() => edit({ action: 'rollback', id: manifest.id, revision })}
            >
              Roll back to {rollback.version}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
