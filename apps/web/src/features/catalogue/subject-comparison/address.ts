export const subjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Only named catalogue fields can travel with a public comparison. Never carry picker text or statements.
export const requirementFields = {
  format: 'wdt:P437',
  language: 'schema:inLanguage',
  translator: 'schema:translator',
  pages: 'schema:numberOfPages',
  work: 'schema:exampleOfWork',
  isbn: 'schema:isbn',
  application: 'rezics:releaseOfSoftware',
  current: 'rezics:currentSoftwareRelease',
  version: 'schema:softwareVersion',
  license: 'rezics:softwareLicense',
  client: 'rezics:clientOf',
  distribution: 'rezics:distributedOn',
  components: 'rezics:softwarePart',
  guide: 'rezics:documentation',
  notes: 'rezics:releaseNotes',
  files: 'rezics:hasFile',
  publisher: 'schema:publisher',
  date: 'schema:datePublished',
} as const;

// One separator, code, optional dot and SHA-256 hex per field.
const maxNeeds = Object.keys(requirementFields).reduce((size, name) => size + name.length + 66, 0);

export function readRequirements(value: string) {
  if (!value || value.length > maxNeeds) return;
  const fields = new Map<string, string>();
  for (const part of value.split('-')) {
    const match = /^([a-z]+)(?:\.([0-9a-f]{64}))?$/.exec(part);
    if (!match || !Object.hasOwn(requirementFields, match[1]!) || fields.has(match[1]!)) return;
    fields.set(match[1]!, match[2] ?? '');
  }
  return fields;
}

export type ComparisonView = 'all' | 'shared' | 'different' | 'single';
export type ComparisonSearch = {
  left?: string;
  right?: string;
  view?: ComparisonView;
  needs?: string;
  story?: 'find' | 'routes';
};

/** Omitted sides open the chooser. A present but malformed side must never become a blank form. */
export function comparisonSearch(input: Record<string, unknown>): ComparisonSearch | undefined {
  const { left, right, view, needs, story } = input;
  if (
    Object.keys(input).some(
      (key) => key !== 'left' && key !== 'right' && key !== 'view' && key !== 'needs' && key !== 'story',
    ) ||
    (story !== undefined && ((story !== 'find' && story !== 'routes') || view !== undefined || needs !== undefined)) ||
    (needs !== undefined &&
      (!left || !right || left === right || typeof needs !== 'string' || !readRequirements(needs))) ||
    (left !== undefined && (typeof left !== 'string' || !subjectId.test(left))) ||
    (right !== undefined && (typeof right !== 'string' || !subjectId.test(right))) ||
    (view !== undefined && view !== 'all' && view !== 'shared' && view !== 'different' && view !== 'single')
  )
    return;
  return {
    ...(left && { left }),
    ...(right && { right }),
    ...(view && view !== 'all' && { view }),
    ...(needs && { needs }),
    ...(story && { story }),
  };
}

export function comparisonHref(locale: string, { left, right, view, needs, story }: ComparisonSearch = {}) {
  const search = new URLSearchParams();
  if (story) search.set('story', story);
  if (left) search.set('left', left);
  if (right) search.set('right', right);
  if (view && view !== 'all') search.set('view', view);
  if (needs) search.set('needs', needs);
  return `/${locale}/catalogue/compare${search.size ? '?' + search : ''}`;
}
