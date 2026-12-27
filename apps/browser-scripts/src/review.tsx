import { type Ref, useEffect, useMemo, useRef, useState } from 'react';
import { diffLines } from 'diff';
import { ArrowLeft, ArrowUpRight, Download, Pencil, RefreshCw, ShieldCheck } from 'lucide-react';
import { grants, type Request } from '@rezics/browser-sdk';
import type { ReleaseRef } from '@rezics/distribution/solver';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
import { ActionBar } from '@rezics/ui/toolbar';
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { Switch } from '@rezics/ui/shadcn/switch';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { bundledNamespace, latest, sameRelease, type Release } from './release';
import type { ManagerState, Edit, Installation } from './catalogue';
import { Distribution } from './distribution';
import { useManagerServices } from './services';

function hostNames(sites: string[]) {
  return sites.map((site) => site.slice(8, -2)).join(', ');
}

export function href(page: string, release: Release) {
  return '#' + page + '/' + encodeURIComponent(release.packageId) + '/' + release.version;
}

export function installationStatus(state: ManagerState, entry: Installation) {
  if (!entry.enabled) return { label: entry.sites.length ? 'Disabled' : 'Disabled · No site access' };
  if (!state.available) return { label: 'Enabled · Chrome user scripts unavailable' };
  if (state.failed.includes(entry.packageId)) return { label: 'Enabled · Could not start', failed: true };
  return { label: 'Enabled · Ready on selected sites' };
}

export type StartResult = { action: 'saved' | 'retry'; release: ReleaseRef; revision: string };

function startMessage(action: StartResult['action'], state: ManagerState, entry: Installation) {
  const { failed } = installationStatus(state, entry);
  if (action === 'saved') {
    if (failed) return 'Settings saved, but startup failed. Reload open pages to clear earlier changes.';
    if (entry.enabled && !state.available) return 'Settings saved. Turn on Allow User Scripts in Chrome to run it.';
    return 'Settings saved. Reload open pages to apply changes.';
  }
  if (!entry.enabled) return 'The script is now disabled.';
  if (!state.available) return 'Check Allow User Scripts in Chrome Extensions.';
  if (failed) return 'Retry failed. Check site access and try again.';
  return 'Retry succeeded. Reload open pages to run the script.';
}

type ReviewProps = {
  page: string;
  title: string;
  heading: Ref<HTMLHeadingElement>;
  state: ManagerState;
  inbox: Request[];
  outside: boolean;
  release: Release;
  busy: boolean;
  result?: StartResult;
  retry: () => void;
  clearSearch: () => void;
  submit: (edit: Edit) => void;
  edit: (release: Release) => void;
};

function Code({ source, previous }: { source: string; previous?: string }) {
  const changes = useMemo(
    () => previous && diffLines(previous, source, { maxEditLength: 450, timeout: 100 }),
    [previous, source],
  );
  if (!previous) return <pre tabIndex={0}>{source}</pre>;
  if (!changes)
    return (
      <>
        <p>The change is too large for a line comparison. Review both versions below.</p>
        <h3>Installed</h3>
        <pre tabIndex={0}>{previous}</pre>
        <h3>Selected</h3>
        <pre tabIndex={0}>{source}</pre>
      </>
    );
  return (
    <>
      <pre tabIndex={0}>
        {changes.map((change, index) => {
          const sign = change.added ? '+ ' : change.removed ? '− ' : '  ';
          return (
            <span key={index} className={change.added ? 'added' : change.removed ? 'removed' : undefined}>
              {change.value.replace(/^(?!$)/gm, sign)}
            </span>
          );
        })}
      </pre>
      <NativeDisclosure label="Full source">
        <pre tabIndex={0}>{source}</pre>
      </NativeDisclosure>
    </>
  );
}

function Remove({
  release,
  installed,
  submit,
  busy,
}: Pick<ReviewProps, 'release' | 'submit' | 'busy'> & { installed: boolean }) {
  const [open, setOpen] = useState(false);
  const label = installed ? 'Uninstall' : 'Delete release';
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger disabled={busy} render={<Button variant="ghost" className="ui-control" />}>
        {label}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>
          {label} · {release.name} {release.version} ({release.namespace})
        </AlertDialogTitle>
        <AlertDialogDescription>
          {installed
            ? 'This removes site access, saved values and pending requests. The release stays in your catalogue. Reload open pages to stop existing code.'
            : 'The local source will be removed. Download a copy first if you want to keep it.'}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel className="ui-control">Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className="ui-control"
            onClick={() => {
              setOpen(false);
              submit({ type: installed ? 'uninstall' : 'delete', release });
            }}
          >
            {label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function Review({
  page,
  title,
  heading,
  state,
  inbox,
  outside,
  release,
  submit,
  busy,
  edit,
  retry,
  result,
  clearSearch,
}: ReviewProps) {
  const { download } = useManagerServices();
  const { book, available } = state;
  const versions = book.releases
    .filter((row) => row.packageId === release.packageId)
    .sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }));
  const newest = latest(versions, release.packageId);
  const entry = book.installed.find((row) => row.packageId === release.packageId);
  const installed = entry && versions.find((row) => sameRelease(entry, row));
  const selected = installed === release ? entry : undefined;
  const previous = installed !== release ? installed : undefined;
  const update = selected && newest !== release ? newest : undefined;
  const alternatives = versions.filter((row) => row !== release && row !== installed && row !== update);
  const pending = entry ? inbox.filter((item) => item.installation === entry.channel).length : 0;
  const removedSites = previous?.sites.filter((site) => !release.sites.includes(site)) ?? [];
  const [sites, setSites] = useState(selected?.sites ?? []);
  const changed =
    !selected || selected.sites.length !== sites.length || selected.sites.some((site) => !sites.includes(site));
  const bundled = release.namespace === bundledNamespace;
  const status = entry && installationStatus(state, entry);
  const otherFailures = result ? state.failed.filter((id) => id !== release.packageId) : [];
  const other = book.releases.find(
    (row) => row.packageId === otherFailures[0] && book.installed.some((item) => sameRelease(item, row)),
  );
  const access = useRef<HTMLElement>(null);
  const outcome = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!result) return;
    outcome.current?.focus({ preventScroll: true });
    outcome.current?.closest('header')?.scrollIntoView({ block: 'nearest' });
  }, [result]);
  const apply = (chosen: string[], enabled: boolean) => submit({ type: 'apply', release, sites: chosen, enabled });
  const lostSites = entry?.sites.filter((site) => !sites.includes(site)) ?? [];
  const removedGrants = previous?.grants.filter((grant) => !release.grants.includes(grant)) ?? [];
  const versionLinks = alternatives.map((row) => (
    <a key={row.version} className="link ui-touch-target" href={href(page, row)}>
      {row.version}
      {row === newest && ' · Latest'}
    </a>
  ));
  return (
    <article className="review">
      <header>
        <a className="link back ui-touch-target" href={'#' + page}>
          <ArrowLeft size={16} />
          Back to {title}
        </a>
        <div className="line">
          <h2 tabIndex={-1} ref={heading}>
            {release.name}
          </h2>
          {selected && (
            <FieldLabel className="ui-control-lg">
              <Switch
                checked={selected.enabled}
                disabled={busy || (!selected.enabled && (!selected.sites.length || !available))}
                onCheckedChange={(enabled) => apply(selected.sites, enabled)}
              />
              Enable this script
            </FieldLabel>
          )}
        </div>
        {release.description && <p>{release.description}</p>}
        <div className="byline">
          {bundled ? <strong>Bundled</strong> : <strong>Local file</strong>}
          <span>{release.namespace}</span>
          {release.author && <span>By {release.author}</span>}
          <span>{release.license ?? 'No license listed'}</span>
        </div>
        {selected && status && (
          <div className={status.failed ? 'startup notice' : 'startup'}>
            <div ref={outcome} role="status" tabIndex={-1}>
              <div className="tools">
                <b>{release.version} · Installed</b>
                <span>{status.label}</span>
              </div>
              {result && <p>{startMessage(result.action, state, selected)}</p>}
              {!selected.sites.length && available && <p>Save at least one site before enabling this script.</p>}
              {changed && status.failed && <p>Retry uses saved site access.</p>}
            </div>
            {(status.failed || (!selected.sites.length && available)) && (
              <div className="tools">
                {status.failed && (
                  <Button size="sm" className="ui-control-sm" variant="outline" disabled={busy} onClick={retry}>
                    <RefreshCw />
                    Retry start
                  </Button>
                )}
                <Button
                  size="sm"
                  className="ui-control-sm"
                  variant="ghost"
                  onClick={() => {
                    access.current?.focus({ preventScroll: true });
                    access.current?.scrollIntoView({ block: 'start' });
                  }}
                >
                  Site access
                </Button>
              </div>
            )}
          </div>
        )}
        {outside && <p role="status">This script is outside the current {title} filters.</p>}
        {other && (
          <div className="other-failure" role="status">
            <a href={href('installed', other)} onClick={clearSearch}>
              {other.name} {other.version} ({other.namespace})
            </a>{' '}
            could not start.
            {otherFailures.length > 1 && (
              <a className="link ui-touch-target" href="#installed" onClick={clearSearch}>
                {otherFailures.length - 1} more in Installed
              </a>
            )}
          </div>
        )}
        {previous && entry ? (
          <div className="comparison">
            <div className="tools">
              <b>
                {versions.indexOf(release) < versions.indexOf(previous) ? 'Update' : 'Downgrade'} to {release.version}
              </b>
              <a className="link ui-touch-target" href={href(page, previous)}>
                {previous.version} · Installed ·{' '}
                {entry.enabled && available && !status?.failed ? 'Enabled' : status?.label}
              </a>
            </div>
            <p>
              Replacing {previous.version} clears saved script values and {pending || 'any'} pending{' '}
              {pending === 1 ? 'request' : 'requests'}. Choose sites again.{' '}
              {!entry.enabled && 'The script stays disabled.'}
            </p>
          </div>
        ) : update ? (
          <a className="link ui-touch-target" href={href(page, update)}>
            Review update to {update.version} <ArrowUpRight size={15} />
          </a>
        ) : (
          !selected && (
            <b>
              Version {release.version}
              {release === newest && ' · Latest'}
            </b>
          )
        )}
        {alternatives.length > 1 ? (
          <NativeDisclosure label={`Other versions (${alternatives.length})`}>
            <div className="tools">{versionLinks}</div>
          </NativeDisclosure>
        ) : (
          alternatives.length === 1 && <div className="tools">Other version {versionLinks}</div>
        )}
      </header>

      <div className="source">
        <ActionBar label={release.name} context={<h3>{previous ? `Changes from ${previous.version}` : 'Source'}</h3>}>
          <div className="tools">
            <Button size="sm" className="ui-control-sm" variant="ghost" onClick={() => edit(release)}>
              <Pencil />
              {bundled ? 'Make a copy' : 'Edit'}
            </Button>
            <Button
              size="sm"
              className="ui-control-sm"
              variant="outline"
              onClick={() =>
                download(
                  `${release.name.replace(/[^\p{L}\p{N}_-]+/gu, '-')}-${release.version}.user.js`,
                  release.source,
                )
              }
            >
              <Download />
              Download
            </Button>
          </div>
        </ActionBar>
        <Code source={release.source} previous={previous?.source} />
      </div>
      <FormSection
        ref={access}
        tabIndex={-1}
        title={
          <span className="tools">
            <ShieldCheck size={17} />
            Site access
          </span>
        }
        description="A script can read and change pages on each selected host. Only enable code you trust."
      >
        {!selected && <p>Choose at least one site.</p>}
        <FieldSet>
          <FieldLegend className="sr-only">Selected HTTPS sites</FieldLegend>
          <div className="site-list">
            {release.sites.map((site) => (
              <Field key={site} orientation="horizontal">
                <Checkbox
                  id={site}
                  checked={sites.includes(site)}
                  disabled={busy}
                  onCheckedChange={(on) => setSites(on ? [...sites, site] : sites.filter((item) => item !== site))}
                />
                <FieldLabel className="ui-control-sm" htmlFor={site}>
                  {site.slice(8, -2)}
                  {previous &&
                    (entry?.sites.includes(site) ? (
                      <strong>Saved</strong>
                    ) : (
                      !previous.sites.includes(site) && <strong>New</strong>
                    ))}
                </FieldLabel>
              </Field>
            ))}
          </div>
        </FieldSet>
        {removedSites.length > 0 && <p>No longer requested · {hostNames(removedSites)}</p>}
        <div>
          <h3>Script permissions</h3>
          {release.grants.length === 0 ? (
            <p>No SDK access requested.</p>
          ) : (
            <dl>
              {release.grants.map((grant) => (
                <div key={grant}>
                  <dt>
                    {grant}
                    {previous && !previous.grants.includes(grant) && <strong> New</strong>}
                  </dt>
                  <dd>{grants[grant]}</dd>
                </div>
              ))}
            </dl>
          )}
          {removedGrants.length > 0 && (
            <p>
              Permissions removed in {release.version} · {removedGrants.join(', ')}
            </p>
          )}
        </div>
        {previous && (
          <div className="comparison" aria-live="polite">
            <b>
              {release.name} · {release.namespace} · {previous.version} → {release.version}
            </b>
            <p>{sites.length ? `Selected sites · ${hostNames(sites)}` : 'No sites selected yet.'}</p>
            {lostSites.length > 0 && <p>Will lose access · {hostNames(lostSites)}</p>}
            <p>Saved values and pending requests will be cleared.</p>
          </div>
        )}
        <FormActions>
          {(changed || !selected) && (
            <Button
              className="ui-control"
              disabled={
                busy ||
                (!sites.length && !selected) ||
                (!available && sites.some((site) => !selected?.sites.includes(site)))
              }
              onClick={() => apply(sites, sites.length > 0 && (entry?.enabled ?? true))}
            >
              {selected
                ? sites.length
                  ? 'Save site access'
                  : 'Revoke site access'
                : previous
                  ? entry?.enabled
                    ? 'Replace and enable'
                    : 'Replace disabled script'
                  : 'Install and enable'}
            </Button>
          )}
          {previous && (
            <a
              className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
              href={busy ? undefined : href(page, previous)}
              aria-disabled={busy}
            >
              Cancel
            </a>
          )}
          {(selected ? changed : !previous && sites.length > 0) && (
            <Button
              variant="outline"
              className="ui-control"
              disabled={busy}
              onClick={() => setSites(selected?.sites ?? [])}
            >
              Cancel
            </Button>
          )}
          {selected && !changed && selected.sites.length > 0 && (
            <Button variant="outline" className="ui-control" disabled={busy} onClick={() => apply([], false)}>
              Revoke all sites
            </Button>
          )}
          {(selected || !bundled) && <Remove {...{ release, submit, busy }} installed={!!selected} />}
        </FormActions>
      </FormSection>
      <Distribution release={release} />
    </article>
  );
}
