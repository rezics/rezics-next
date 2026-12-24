import { type Ref, useMemo, useState } from 'react';
import { diffLines } from 'diff';
import { ArrowLeft, ArrowUpRight, Download, Pencil, ShieldCheck } from 'lucide-react';
import { grants } from '@rezics/browser-sdk';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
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
import type { ManagerState, Edit } from './catalogue';
import { Distribution } from './distribution';
import { useManagerServices } from './services';

export function href(page: string, release: Release) {
  return '#' + page + '/' + encodeURIComponent(release.packageId) + '/' + release.version;
}

type ReviewProps = {
  page: string;
  title: string;
  heading: Ref<HTMLHeadingElement>;
  state: ManagerState;
  release: Release;
  busy: boolean;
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
      <AlertDialogTrigger disabled={busy} render={<Button variant="ghost" />}>
        {label}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>
          {label} · {release.name} {release.version}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {installed
            ? 'This removes site access, saved values and pending requests. The release stays in your catalogue. Reload open pages to stop existing code.'
            : 'The local source will be removed. Download a copy first if you want to keep it.'}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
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

export function Review({ page, title, heading, state, release, submit, busy, edit }: ReviewProps) {
  const { download } = useManagerServices();
  const { book, available, failed } = state;
  const versions = book.releases
    .filter((row) => row.packageId === release.packageId)
    .sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }));
  const newest = latest(versions, release.packageId);
  const entry = book.installed.find((row) => row.packageId === release.packageId);
  const installed = entry && versions.find((row) => sameRelease(entry, row));
  const selected = installed === release ? entry : undefined;
  const previous = installed !== release ? installed : undefined;
  const [sites, setSites] = useState(selected?.sites ?? []);
  const changed =
    !selected || selected.sites.length !== sites.length || selected.sites.some((site) => !sites.includes(site));
  const bundled = release.namespace === bundledNamespace;
  const blocked = failed.includes(release.packageId);
  const apply = (chosen: string[], enabled: boolean) => submit({ type: 'apply', release, sites: chosen, enabled });
  const missing =
    previous &&
    [...previous.sites, ...previous.grants].filter((item) => ![...release.sites, ...release.grants].includes(item));
  return (
    <article className="review">
      <header>
        <a className="link back" href={'#' + page}>
          <ArrowLeft size={16} />
          Back to {title}
        </a>
        <div className="line">
          <h2 tabIndex={-1} ref={heading}>
            {release.name}
          </h2>
          {selected && (
            <FieldLabel>
              <Switch
                checked={selected.enabled}
                disabled={busy || (!selected.enabled && (!selected.sites.length || !available))}
                onCheckedChange={(enabled) => apply(selected.sites, enabled)}
              />
              {selected.enabled ? (blocked || !available ? 'Paused' : 'Enabled') : 'Disabled'}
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
        <div className="tools">
          <span>Version</span>
          {versions.map((row) => (
            <a
              key={row.version}
              href={href(page, row)}
              aria-current={row === release ? 'page' : undefined}
              className={buttonVariants({ variant: release === row ? 'secondary' : 'ghost', size: 'sm' })}
            >
              {row.version}
              {row === installed && ' · Installed'}
            </a>
          ))}
          {selected && newest !== release && newest && (
            <a className="link" href={href(page, newest)}>
              Review update <ArrowUpRight size={15} />
            </a>
          )}
        </div>
      </header>

      <div className="source">
        <div className="line">
          <h3>{previous ? `Changes from ${previous.version}` : 'Source'}</h3>
          <div className="tools">
            <Button size="sm" variant="ghost" onClick={() => edit(release)}>
              <Pencil />
              {bundled ? 'Make a copy' : 'Edit'}
            </Button>
            <Button
              size="sm"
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
        </div>
        <Code source={release.source} previous={previous?.source} />
      </div>
      <FormSection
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
                <FieldLabel htmlFor={site}>
                  {site.slice(8, -2)}
                  {previous && !previous.sites.includes(site) && <strong>New</strong>}
                </FieldLabel>
              </Field>
            ))}
          </div>
        </FieldSet>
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
          {missing && missing.length > 0 && <p>Removed from this version — {missing.join(', ')}</p>}
          {previous && (
            <p className="notice">
              Replacing {previous.version} clears saved script values and pending requests. Select sites again.
            </p>
          )}
        </div>
        <FormActions>
          {(changed || !selected) && (
            <Button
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
              className={buttonVariants({ variant: 'outline', className: 'cancel' })}
              href={busy ? undefined : href(page, previous)}
              aria-disabled={busy}
            >
              Cancel
            </a>
          )}
          {(selected ? changed : !previous && sites.length > 0) && (
            <Button variant="outline" disabled={busy} onClick={() => setSites(selected?.sites ?? [])}>
              Cancel
            </Button>
          )}
          {selected && !changed && selected.sites.length > 0 && (
            <Button variant="outline" disabled={busy} onClick={() => apply([], false)}>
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
