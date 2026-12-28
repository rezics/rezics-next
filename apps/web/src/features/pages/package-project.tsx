import { compareProjects, readProject, type ProjectManifest } from '@rezics/distribution/project';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { FolderOpen } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { FileDigestValue } from '../catalogue/file-digest-value';
import { ProjectRequirements } from './package-requirements';
import { ProjectCreditReview } from './package-credits';

type Catalogue = NonNullable<ProjectManifest['catalogue']>;
type RecordNode = Catalogue['nodes'][number];

export function PreviousProject({
  packageId,
  context,
  locale,
  current,
  previous,
  select,
}: {
  packageId: string;
  context: string;
  locale: string;
  current: () => boolean;
  previous: ProjectManifest | undefined;
  select: (value: ProjectManifest | undefined) => void;
}) {
  const o = { locale: locale as never };
  const picker = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const hint = useId();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Only a validated, single-root Catalogue selection may replace the last usable local record.
  async function open(file: File) {
    if (!current() || busy) return;
    setError('');
    setBusy(true);
    try {
      if (!file.size || file.size > 8 * 1024 * 1024) throw new Error('Invalid project size.');
      const json = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      const result = await readProject(JSON.parse(json));
      const catalogue = result.catalogue;
      if (!catalogue?.edges || result.orders.length || result.local) throw new Error('Expected a catalogue project.');
      if (!current()) return;
      const roots = catalogue.edges.filter((edge) => edge.kind === 'root');
      if (
        catalogue.context !== context ||
        roots.length !== 1 ||
        !roots[0]?.to ||
        roots[0].requirement.packageId !== packageId
      ) {
        setError(m.package_project_mismatch({}, o));
        return;
      }
      select(result);
    } catch {
      if (current()) setError(m.package_project_invalid({}, o));
    } finally {
      if (current()) setBusy(false);
    }
  }

  return (
    <div className="min-w-0 space-y-1 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center gap-2">
        <input
          hidden
          type="file"
          accept=".json,application/json"
          aria-label={m.package_project_open({}, o)}
          ref={picker}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void open(file);
          }}
        />
        <Button
          type="button"
          variant="outline"
          ref={trigger}
          className="h-auto min-h-10 max-w-full whitespace-normal"
          aria-describedby={hint}
          aria-disabled={busy}
          onClick={() => {
            if (!busy) picker.current?.click();
          }}
        >
          <FolderOpen aria-hidden />
          {m.package_project_open({}, o)}
        </Button>
        {previous && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            className="h-auto min-h-10 max-w-full whitespace-normal"
            onClick={() => {
              select(undefined);
              setError('');
              trigger.current?.focus();
            }}
          >
            {m.package_project_close({}, o)}
          </Button>
        )}
      </div>
      <p className="text-muted-foreground" id={hint}>
        {m.package_project_guidance({}, o)}
      </p>
      {busy && <p role="status">{m.candidate_loading({}, o)}</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

type Side = { project: ProjectManifest; catalogue: Catalogue; label: string; prior: boolean };

export function ProjectEvidence({
  previous,
  proposed,
  locale,
  name,
  show,
  current,
}: {
  previous: ProjectManifest | undefined;
  proposed: ProjectManifest | null | undefined;
  locale: string;
  name: (id: string) => string;
  show: (id: string) => ReactNode;
  current: () => boolean;
}) {
  const o = { locale: locale as never };
  const diff = previous && proposed ? compareProjects(previous, proposed) : undefined;
  const same = diff && diff.from === diff.to;
  const sides: Side[] = [];
  if (previous?.catalogue && !same)
    sides.push({
      project: previous,
      catalogue: previous.catalogue,
      label: m.package_project_previous({}, o),
      prior: true,
    });
  if (proposed?.catalogue)
    sides.push({
      project: proposed,
      catalogue: proposed.catalogue,
      label: m.package_project_current({}, o),
      prior: false,
    });
  if (!sides.length) return null;
  const nodes = sides.flatMap(({ catalogue }) => catalogue.nodes);
  const records = new Map(
    sides.map(({ catalogue }) => [catalogue, new Map(catalogue.nodes.map((node) => [node.id, node]))]),
  );
  const peers = identityPeers(
    nodes,
    (row) => row.id,
    (row) => [row.label],
  );
  const hashes = nodes.flatMap((node) => node.artifacts.map(({ sha256 }) => sha256));
  const updates = new Map<string, readonly string[]>(diff?.updates.map(({ ref, fields }) => [ref, fields]));
  const uncertain = sides.some(({ catalogue }) => catalogue.partial || catalogue.omissions.length > 0);
  const changed = (node: RecordNode) => updates.get('subject:' + node.id);
  const comparing = sides.length === 2;
  // Keep terms with their owner. A licence can change under an identical release and file pin.
  const hasEvidenceRow = (node: RecordNode) =>
    node.type === 'schema:MediaObject' ||
    node.artifacts.length > 0 ||
    node.unpinned ||
    node.partial ||
    changed(node)?.some((field) => ['files', 'version', 'terms', 'availability'].includes(field));
  const evidenceRows = (catalogue: Catalogue) =>
    catalogue.nodes.filter((node) => (!comparing || changed(node)) && hasEvidenceRow(node));

  const pinKey = (pin: RecordNode['artifacts'][number]) => pin.sha256 + ':' + pin.size;
  const pins = sides.map(({ catalogue }) => new Set(catalogue.nodes.flatMap((node) => node.artifacts.map(pinKey))));
  function selection(side: Side | undefined) {
    if (!side) return;
    return {
      edges: side.catalogue.edges,
      label: side.label,
      multiple: side.catalogue.lock.releases.length > 1,
      reference: side.prior ? (id: string) => title(side.catalogue, id) : show,
    };
  }

  function group(label: string, changed: boolean, render: (side: Side) => ReactNode) {
    return (
      <section className="min-w-0 space-y-2 border-t pt-3">
        <h4 className="font-semibold">
          {label}
          {changed && <span className="ms-2 text-primary">· {m.package_project_changed({}, o)}</span>}
        </h4>
        <div className={comparing ? 'grid min-w-0 gap-4 @min-[40rem]:grid-cols-2' : ''}>
          {sides.map((side) => (
            <div key={side.label} className="min-w-0 space-y-1">
              {comparing && <p className="text-xs font-medium text-muted-foreground">{side.label}</p>}
              {render(side)}
            </div>
          ))}
        </div>
      </section>
    );
  }

  function title(catalogue: Catalogue, id: string) {
    const label = records.get(catalogue)?.get(id)?.label ?? name(id);
    return (
      <>
        {label && label !== id && <bdi>{label}</bdi>}
        {(!label || label === id || peers.has(id)) && (
          <>
            {' '}
            <ResourceIdentifier value={id} peers={peers.get(id)} locale={locale} />
          </>
        )}
      </>
    );
  }

  function terms(node: RecordNode) {
    const values = [...node.rights.names, ...node.rights.licenses];
    return values.length ? (
      values.map((value, i) => (
        <p key={i}>
          <bdi>{value}</bdi>
        </p>
      ))
    ) : (
      <p className="text-muted-foreground">{m.asset_licence_missing({}, o)}</p>
    );
  }

  function evidence(catalogue: Catalogue, node: RecordNode, editor?: ReactNode) {
    const fields = changed(node);
    const fileOwners = catalogue.links.filter((link) => link.property === 'rezics:hasFile' && link.to === node.id);
    return (
      <li key={node.id} className={editor ? 'grid min-w-0 gap-2 border-t py-3 sm:grid-cols-2 sm:gap-5' : 'min-w-0'}>
        <div className="min-w-0">
          <div className="font-medium">
            {title(catalogue, node.id)}
            {fields && !fields.includes('terms') && (
              <span className="ms-2 text-xs text-muted-foreground">
                {uncertain && (fields.includes('removed') || fields.includes('added'))
                  ? m.package_project_unknown({}, o)
                  : fields.includes('added')
                    ? m.package_project_added({}, o)
                    : fields.includes('removed')
                      ? m.package_project_removed({}, o)
                      : m.package_project_changed({}, o)}
              </span>
            )}
          </div>
          {fileOwners.map((link, i) => (
            <p key={i} className="text-muted-foreground">
              {title(catalogue, link.from)}
            </p>
          ))}
          {(editor || fields?.includes('version')) && (
            <p className="text-muted-foreground">{m.changes_revision({ revision: node.revision }, o)}</p>
          )}
          {node.artifacts.map((pin) => (
            <div key={pin.sha256}>
              <FileDigestValue {...pin} locale={locale} peers={hashes} full={false} />
              {comparing && !editor && fields && (
                <p className="text-xs text-muted-foreground">
                  {pins.every((set) => set.has(pinKey(pin)))
                    ? m.package_project_pin_both({}, o)
                    : m.package_project_pin_only({}, o)}
                </p>
              )}
            </div>
          ))}
          {(node.unpinned || (node.type === 'schema:MediaObject' && !node.artifacts.length)) && (
            <p>{m.package_project_missing({}, o)}</p>
          )}
          {fields?.includes('terms') && (
            <p className="font-medium">
              {m.subject_source_licence({}, o)} · {m.package_project_changed({}, o)}
            </p>
          )}
          {terms(node)}
          {node.partial && <p>{m.package_project_incomplete({}, o)}</p>}
        </div>
        {editor}
      </li>
    );
  }

  const unchanged = comparing && proposed?.catalogue?.nodes.filter((node) => !changed(node));
  return (
    <div className="@container min-w-0 space-y-4 text-sm wrap-anywhere">
      {same && <p role="status">{m.package_project_same({}, o)}</p>}
      {diff?.definitionsChanged && <p>{m.package_project_definitions({}, o)}</p>}
      {group(m.package_project_release({}, o), !!diff?.releases.length, ({ project, catalogue, label, prior }) => (
        <>
          {!comparing && <p className="text-muted-foreground">{label}</p>}
          {catalogue.lock.releases.map(({ releaseId }) => {
            const release = records.get(catalogue)!.get(releaseId)!;
            return (
              <div key={releaseId}>
                {prior ? title(catalogue, releaseId) : show(releaseId)}
                {!hasEvidenceRow(release) && terms(release)}
              </div>
            );
          })}
          <p className="text-xs text-muted-foreground">
            SHA-256{' '}
            <ResourceIdentifier
              label={label}
              locale={locale}
              value={project.sha256}
              peers={sides.map((side) => side.project.sha256)}
            />
          </p>
          {(catalogue.partial || catalogue.omissions.length > 0) && (
            <p>
              {m.package_project_incomplete({}, o)}{' '}
              {catalogue.omissions.map((id) => (
                <span key={id}>{title(catalogue, id)} </span>
              ))}
            </p>
          )}
        </>
      ))}
      <ProjectRequirements
        previous={selection(sides.find((side) => side.prior))}
        proposed={selection(sides.find((side) => !side.prior))}
        locale={locale}
        uncertain={uncertain}
      />
      {sides.some(({ catalogue }) => catalogue.links.some((link) => link.property !== 'rezics:hasFile')) &&
        group(m.package_project_contents({}, o), !!diff?.contentsChanged, ({ catalogue }) => (
          <ul className="space-y-2">
            {catalogue.links.map(({ from, property, to }, i) => {
              if (property === 'rezics:hasFile') return null;
              const item = records.get(catalogue)?.get(to);
              return (
                <li key={i}>
                  {(catalogue.lock.releases.length > 1 || from !== catalogue.lock.releases[0]?.releaseId) && (
                    <>{title(catalogue, from)} → </>
                  )}
                  {title(catalogue, to)}
                  {!item ? <> · {m.package_project_unknown({}, o)}</> : !hasEvidenceRow(item) && terms(item)}
                </li>
              );
            })}
          </ul>
        ))}
      {sides.some(({ catalogue }) => evidenceRows(catalogue).length) &&
        group(m.package_project_evidence({}, o), comparing, ({ catalogue }) => (
          <ul className="space-y-3">{evidenceRows(catalogue).map((node) => evidence(catalogue, node))}</ul>
        ))}
      {unchanged && unchanged.length > 0 && proposed?.catalogue && (
        <NativeDisclosure label={m.package_project_unchanged({}, o) + ' (' + unchanged.length + ')'}>
          <ul className="space-y-3">{unchanged.map((node) => evidence(proposed.catalogue!, node))}</ul>
        </NativeDisclosure>
      )}
      {comparing && <p>{m.package_project_credits({}, o)}</p>}
      <div className="flex flex-wrap gap-2">
        {sides.map(({ catalogue, project, prior, label }) => (
          <ProjectCreditReview
            key={project.sha256}
            project={project}
            locale={locale}
            current={current}
            label={label}
            action={
              prior
                ? m.package_credit_previous({}, o)
                : comparing
                  ? m.package_credit_proposed({}, o)
                  : m.package_credit_title({}, o)
            }
            peers={sides.map((side) => side.project.sha256)}
            reference={(id) => title(catalogue, id)}
            itemName={({ id, label }) => (peers.has(id) ? label + ' · ' + shortenIdentifier(id, peers.get(id)) : label)}
            row={(node, editor) => evidence(catalogue, node, editor)}
          />
        ))}
      </div>
    </div>
  );
}
