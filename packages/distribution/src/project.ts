import { intakePath } from './intake.ts';
import { catalogueSelection, list, orderSelection, pin, positive, readOrders, record, text } from './project-source.ts';

type Catalogue = ReturnType<typeof catalogueSelection>;
type Purchase = ReturnType<typeof readOrders>[number];
type LocalFile = { path: string; sha256: string; size: number };
type Selection = { catalogue: Catalogue | null; orders: Purchase[]; local?: LocalFile[] };

// Explicit private relative paths are stable comparison slots. They never select a file on disk.
function localSelection(value: unknown): LocalFile[] {
  const paths = new Set<string>();
  const files = list(value, 2048).map((item) => {
    const path = intakePath(text(record(item).path, 768));
    if (paths.has(path)) throw new Error('Select distinct local project paths.');
    paths.add(path);
    return { path, ...pin(item) };
  });
  if (!files.length) throw new Error('Choose local files for this project.');
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}
export type ProjectManifest = Readonly<Selection & { version: 1; sha256: string }>;

export type ProjectUsage = {
  commercial?: boolean;
  seats?: number;
  modify?: boolean;
  redistribute?: boolean;
  training?: boolean;
};

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
}

// Fingerprint a fresh projection in a deterministic field order. Integrity here detects accidental
// edits and binds a review to a selection. The caller still chooses and authenticates both sources.
async function seal({ catalogue, orders, local }: Selection): Promise<ProjectManifest> {
  if (!catalogue && !orders.length && !local?.length)
    throw new Error('Choose a package manifest, buyer orders or local files.');
  const selection = { version: 1 as const, catalogue, orders, ...(local ? { local } : {}) };
  const bytes = new TextEncoder().encode(JSON.stringify(selection));
  if (bytes.length > 4 * 1024 * 1024) throw new Error('Project exceeds 4 MiB.');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const sha256 = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return freeze({ ...selection, sha256 });
}

/** Use the distribution manifest alone or the full resolved plan with its manifest and solver edges.
 * Buyer pages must describe a single account in one book. Only the demo's final receipt is selected. */
export async function captureProject(input: {
  catalogue?: unknown;
  local?: unknown;
  buyerPages?: readonly unknown[];
  orderIds?: readonly string[];
}) {
  return seal({
    ...(input.local !== undefined ? { local: localSelection(record(input.local).files) } : {}),
    catalogue: input.catalogue === undefined ? null : catalogueSelection(input.catalogue),
    orders: orderSelection(input.buyerPages ?? [], input.orderIds),
  });
}

export async function readProject(value: unknown) {
  const document = record(value);
  if (document.version !== 1) throw new Error('Unknown project version.');
  const snapshot = await seal({
    ...(document.local !== undefined ? { local: localSelection(document.local) } : {}),
    catalogue: document.catalogue === null ? null : catalogueSelection(document.catalogue),
    orders: readOrders(document.orders),
  });
  if (snapshot.sha256 !== document.sha256) throw new Error('The reviewed project has changed.');
  return snapshot;
}

function items(project: ProjectManifest) {
  return [
    ...(project.local ?? []).map(({ path, sha256, size }) => ({
      ref: 'local:' + path,
      title: path,
      files: [{ sha256, size }],
      terms: null,
      version: null,
      relationships: null,
      availability: null,
    })),
    ...(project.catalogue?.nodes ?? []).map((node) => ({
      ref: 'subject:' + node.id,
      title: node.label,
      files: node.artifacts,
      terms: node.rights,
      version: [node.type, node.revision],
      relationships: null,
      availability: [node.partial, node.unpinned],
    })),
    ...project.orders.map(({ orderId, offer, status, revision, downloadable }) => ({
      ref: 'order:' + orderId,
      title: offer.title,
      files: offer.files,
      terms: offer.license,
      version: [offer.kind, offer.productId, offer.targetId, offer.id, offer.version],
      relationships: offer.requires,
      availability: [revision, status, downloadable],
    })),
  ];
}

function changed(a: unknown, b: unknown) {
  return JSON.stringify(a) !== JSON.stringify(b);
}

/** Changing package membership and changing an individual file under a retained pin are separate events. */
export function compareProjects(previous: ProjectManifest, next: ProjectManifest) {
  const before = previous.catalogue,
    after = next.catalogue;
  if (before && after && before.context !== after.context) throw new Error('Select the same Catalogue context.');
  function versions(data: Catalogue | null) {
    return new Map(data?.lock.releases.map((row) => [row.packageId, row.releaseId]));
  }
  const was = versions(before),
    now = versions(after);
  const releases = [...new Set([...was.keys(), ...now.keys()])].flatMap((packageId) => {
    const from = was.get(packageId) ?? null,
      to = now.get(packageId) ?? null;
    return from === to ? [] : [{ packageId, from, to }];
  });
  const oldItems = new Map(items(previous).map((item) => [item.ref, item]));
  const newItems = new Map(items(next).map((item) => [item.ref, item]));
  const updates = [];
  for (const ref of new Set([...oldItems.keys(), ...newItems.keys()])) {
    const from = oldItems.get(ref),
      to = newItems.get(ref);
    const fields = !from
      ? ['added']
      : !to
        ? ['removed']
        : (['version', 'files', 'terms', 'availability', 'relationships', 'title'] as const).filter((field) =>
            changed(from[field], to[field]),
          );
    if (fields.length) updates.push({ ref, fields });
  }
  return {
    from: previous.sha256,
    to: next.sha256,
    releases,
    updates,
    definitionsChanged: before?.release !== after?.release,
    requirementsChanged: changed(before?.edges, after?.edges),
    contentsChanged: changed(before?.links, after?.links),
    omissionsChanged: changed(before?.omissions, after?.omissions) || before?.partial !== after?.partial,
  };
}

/** Read only the supplied reference and text pairs for this exact selection. The sheet cannot prove authorship. */
export function readProjectCreditSheet(project: ProjectManifest, input: unknown): ReadonlyMap<string, string> {
  const values = new Map<string, string>();
  if (input === undefined) return values;
  const sheet = record(input);
  if (sheet.project !== project.sha256) throw new Error('Credit lines belong to a different project revision.');
  const known = new Set(items(project).map((row) => row.ref));
  for (const value of list(sheet.credits, known.size)) {
    const line = record(value),
      ref = text(line.ref, 774);
    if (!known.has(ref) || values.has(ref)) throw new Error('Unknown or repeated project credit.');
    values.set(ref, text(line.line, 2048));
  }
  return values;
}

function inventory(input: unknown) {
  const local = new Map<string, { path: string; size: number }[]>();
  for (const value of list(record(input).files, 2048)) {
    const { sha256, size } = pin(value);
    const matches: { path: string; size: number }[] = local.get(sha256) ?? [];
    matches.push({ size, path: text(record(value).path, 2048) });
    local.set(sha256, matches);
  }
  return local;
}

/** Review evidence for a proposed use. A snapshot can never authorize, purchase, install or publish. */
export function auditProject(
  project: ProjectManifest,
  options: {
    use?: ProjectUsage;
    notices?: unknown;
    intake?: unknown;
  } = {},
) {
  const noticesByRef = readProjectCreditSheet(project, options.notices);
  const local = options.intake === undefined ? undefined : inventory(options.intake);
  const usage: ProjectUsage = options.use === undefined ? {} : options.use;
  const purposes = ['commercial', 'modify', 'redistribute', 'training'] as const;
  for (const key of Object.keys(record(usage)))
    if (key !== 'seats' && !purposes.some((field) => field === key)) throw new Error('Unknown usage flag.');
  const seats = positive(usage.seats === undefined ? 1 : usage.seats, 10000);
  for (const flag of purposes)
    if (usage[flag] !== undefined && typeof usage[flag] !== 'boolean')
      throw new Error('Expected explicit usage flags.');
  const issues: { ref: string; code: string; related?: string }[] = [];
  function report(ref: string, code: string, related?: string) {
    issues.push({ ref, code, ...(related ? { related } : {}) });
  }
  for (const file of project.local ?? []) report('local:' + file.path, 'review-local-rights');
  const catalogue = project.catalogue;
  if (catalogue) {
    if (catalogue.partial) report('catalogue', 'partial-manifest');
    if (!catalogue.edges) report('catalogue', 'missing-dependency-graph');
    for (const id of catalogue.omissions) report('subject:' + id, 'omitted-evidence');
    for (const edge of catalogue.edges ?? [])
      if (edge.via === 'external')
        report(
          edge.from ? 'subject:' + edge.from.releaseId : 'catalogue',
          'recheck-external',
          edge.requirement.packageId,
        );
    const known = new Set(catalogue.nodes.map((node) => node.id));
    for (const link of catalogue.links)
      if (!known.has(link.to)) report('subject:' + link.from, 'missing-content', link.to);
    for (const node of catalogue.nodes) {
      const ref = 'subject:' + node.id;
      if (node.partial) report(ref, 'partial-record');
      if (node.type === 'rezics:Package' || node.type === 'rezics:CreativeAsset') report(ref, 'unspecified-version');
      if (node.unpinned || (!node.artifacts.length && node.type === 'schema:MediaObject'))
        report(ref, 'missing-file-pin');
      // Even a named and linked licence is a Catalogue claim. Buyer grants are scoped to their own offer.
      report(ref, node.rights.names.length || node.rights.licenses.length ? 'review-terms' : 'unknown-terms');
    }
  }
  const available = new Set(
    project.orders.filter((order) => order.downloadable && order.status !== 'refunded').map((order) => order.offer.id),
  );
  for (const { orderId, offer, downloadable, status } of project.orders) {
    const ref = 'order:' + orderId;
    if (status === 'refunded') {
      report(ref, 'refunded');
      continue;
    }
    if (status === 'held') report(ref, 'held');
    if (!downloadable) report(ref, 'recheck-delivery');
    for (const id of offer.requires) if (!available.has(id)) report(ref, 'missing-prerequisite', id);
    for (const flag of purposes) if (usage[flag] && !offer.license[flag]) report(ref, 'restricted-' + flag);
    if (seats > offer.license.seats) report(ref, 'seat-limit');
    if (offer.license.attribution && !noticesByRef.has(ref)) report(ref, 'missing-credit');
  }
  const files = new Map<string, { sha256: string; size: number; refs: string[] }>();
  for (const { ref, files: pins } of items(project)) {
    for (const { sha256, size } of pins) {
      const group = files.get(sha256) ?? { sha256, size, refs: [] as string[] };
      if (group.size !== size) throw new Error('Conflicting sizes for one project digest.');
      group.refs.push(ref);
      files.set(sha256, group);
      if (local && !local.get(sha256)?.some((file) => file.size === size)) report(ref, 'missing-local-bytes', sha256);
    }
  }
  return {
    project: project.sha256,
    use: { ...usage, seats },
    issues,
    files: [...files.values()].map((file) => ({
      ...file,
      ...(local
        ? {
            paths: (local.get(file.sha256) ?? [])
              .filter((found) => found.size === file.size)
              .map((found) => found.path),
          }
        : {}),
    })),
  };
}

const defaultCreditText = {
  title: 'Project credits draft',
  warning: 'Check the sources, terms and individual credit lines before publishing.',
  missingTerms: '[Check terms]',
  missingCredit: '[Check attribution]',
};

/** Hosts can supply the Catalogue draft prompts. Keep source text and reviewed lines verbatim.
 * Omit private order IDs, file paths and payment details. */
export function projectCredits(project: ProjectManifest, input?: unknown, prompts = defaultCreditText) {
  const lines = readProjectCreditSheet(project, input);
  const result = [prompts.title, prompts.warning];
  for (const [index, file] of (project.local ?? []).entries()) {
    result.push(
      '',
      'Local material ' + (index + 1),
      prompts.missingTerms,
      lines.get('local:' + file.path) ?? prompts.missingCredit,
    );
  }
  for (const node of project.catalogue?.nodes ?? []) {
    const terms = [...node.rights.names, ...node.rights.licenses];
    result.push(
      '',
      node.label,
      ...(terms.length ? terms : [prompts.missingTerms]),
      lines.get('subject:' + node.id) ?? prompts.missingCredit,
    );
  }
  for (const { orderId, status, offer, downloadable } of project.orders) {
    if (status === 'refunded') continue;
    result.push('', offer.title + ' · ' + offer.version, offer.license.name);
    if (status === 'held' || !downloadable) result.push('[Recheck purchase and delivery status]');
    const line = lines.get('order:' + orderId);
    if (line) result.push(line);
    else if (offer.license.attribution) result.push('[Credit required]');
  }
  return result.join('\n') + '\n';
}
