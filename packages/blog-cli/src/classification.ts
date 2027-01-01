import {
  pageClassificationLimits as limits,
  pageOptionLineage,
  validatePageClassification,
  type PageClassification,
  type PageFiling,
  type PageOption,
} from '@rezics/blog';
import { digest, slugs, source, type Metadata } from './project.ts';

const standard = { categories: 'Categories', tags: 'Tags', series: 'Series' };
type NewId = (name: string, label?: string) => string;

function groups(meta: Metadata) {
  const values = new Map<string, string[]>(Object.entries(meta.fields ?? {}));
  for (const [key, name] of Object.entries(standard)) {
    const list = meta[key as keyof typeof standard];
    if (list?.length) values.set(name, [...(values.get(name) ?? []), ...list]);
  }
  return values;
}

function choose(policy: PageClassification, name: string, path: string[], exactPath: boolean, create?: NewId) {
  let field = policy.fields.find((f) => f.name === name);
  if (!field && create) {
    field = { id: create(name), name, required: false, maximum: limits.maximum, options: [] };
    policy.fields.push(field);
  }
  let parent: PageOption | undefined;
  for (const label of path) {
    let option = field?.options.find((o) => o.label === label);
    if (option && exactPath && option.parentId !== parent?.id) {
      const existing = pageOptionLineage(field!, option)
        ?.map((o) => o.label)
        .join(' / ');
      throw new Error(
        `Conflicting ${name} label "${label}": "${existing}" and "${path.join(' / ')}". Use unique labels per field.`,
      );
    }
    if (!option && field && create) {
      option = { id: create(name, label), label, managerOnly: false, ...(parent && { parentId: parent.id }) };
      field.options.push(option);
    }
    if (!option) throw new Error(`Unknown ${name} option "${label}". Check spelling or run rezics-blog fields --add.`);
    parent = option;
  }
  if (!parent) throw new Error('Choose at least one category in each path.');
  return parent.id;
}

export function* headers(include: (meta: Metadata) => boolean = () => true) {
  for (const slug of slugs()) {
    const { meta } = source(slug);
    if (include(meta)) yield meta;
  }
}

/** Resolve explicit paths before direct selections regardless of filename order. Existing parents and privileges stay fixed. */
export function classification(
  entries: Iterable<Metadata>,
  initial: PageClassification = { revision: 0, fields: [] },
  newId: NewId = () => crypto.randomUUID(),
) {
  const policy = structuredClone(initial);
  const direct = new Map<string, Set<string>>();
  for (const meta of entries) {
    for (const path of meta.categoryPaths ?? []) choose(policy, 'Categories', path, true, newId);
    for (const [name, labels] of groups(meta)) {
      if (!labels.length) continue;
      const values = direct.get(name) ?? new Set<string>();
      labels.forEach((label) => values.add(label));
      direct.set(name, values);
      if (direct.size > limits.fields || values.size > limits.options)
        throw new Error('Too many local fields or labels.');
    }
    if (validatePageClassification(policy))
      throw new Error('Category paths exceed Page limits or contain invalid labels.');
  }
  for (const [name, values] of direct) {
    for (const value of values) choose(policy, name, [value], false, newId);
  }
  if (validatePageClassification(policy))
    throw new Error('Field names, option labels or totals exceed the Page policy.');
  return policy;
}

export function filing(policy: PageClassification, meta: Metadata): PageFiling {
  const choices = new Set<string>();
  for (const path of meta.categoryPaths ?? []) choices.add(choose(policy, 'Categories', path, true));
  for (const [name, labels] of groups(meta)) {
    for (const label of labels) choices.add(choose(policy, name, [label], false));
  }
  return { policyRevision: policy.revision, choices: [...choices] };
}

export function selections(policy: PageClassification, filing: PageFiling) {
  const fields = new Map<string, string[]>();
  const categoryPaths: string[][] = [];
  for (const id of filing.choices) {
    const field = policy.fields.find((f) => f.options.some((o) => o.id === id));
    if (!field) throw new Error('Review retired options in the editor before pulling.');
    const option = field.options.find((o) => o.id === id)!;
    if (field.name === 'Categories') {
      const path = pageOptionLineage(field, option);
      if (!path) throw new Error('Invalid category hierarchy.');
      categoryPaths.push(path.map((node) => node.label));
    } else fields.set(field.name, [...(fields.get(field.name) ?? []), option.label]);
  }
  return { fields: Object.fromEntries(fields), ...(categoryPaths.length > 0 && { categoryPaths }) };
}

// Pin just the selected branches. An unrelated addition should not block a writer.
export function choiceStamp(policy: PageClassification, choices: readonly string[]) {
  return digest(
    JSON.stringify(
      choices.map((id) => {
        const field = policy.fields.find((f) => f.options.some((o) => o.id === id));
        if (!field) return [id, null];
        const path = pageOptionLineage(
          field,
          field.options.find((o) => o.id === id)!,
        );
        return [field.id, field.name, path?.map((node) => [node.id, node.label, node.managerOnly])];
      }),
    ),
  );
}
