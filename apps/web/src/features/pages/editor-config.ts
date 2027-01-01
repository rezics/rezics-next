import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { EVENT_LIMITS } from '@rezics/filter';
import {
  APPEARANCE,
  UI_LOCALES,
  isBookList,
  isListTab,
  pickText,
  platformRegistry,
  validateComposition,
  walkStructuralContent,
} from '@rezics/composition';
import type { BookFeedRead, CompositionDocument, CompositionRegistry } from '@rezics/composition';
import type { ComponentConfig, Config, Field } from '@puckeditor/core';
import { m } from '../../paraglide/messages.js';
import { bookReference } from './book-reference-field';
import { presentationMessageOptions } from './view-labels';
import { bookOrderLabels } from './book-order-labels';
import { typeListItems } from './type-list-field';

type Schema = {
  '~kind'?: string;
  '~optional'?: boolean;
  '~safety'?: string;
  const?: unknown;
  anyOf?: Schema[];
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: unknown;
  patternProperties?: unknown;
  items?: Schema;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  minItems?: number;
  maxItems?: number;
};

type EditorNode = {
  type: string;
  props: Record<string, unknown>;
  _localizedValues?: Record<string, unknown>;
  [key: string]: unknown;
};

export type PageEditorData = {
  root: { props: Record<string, unknown>; _compositionRootProps?: Record<string, unknown>; [key: string]: unknown };
  content: EditorNode[];
  [key: string]: unknown;
};

const appearanceNames = Object.keys(APPEARANCE) as (keyof typeof APPEARANCE)[];

function asSchema(value: unknown): Schema {
  return value as Schema;
}

function schemaProperties(schema: Schema): Record<string, Schema> {
  return schema.properties ?? {};
}

function enumeration(schema: Schema): unknown[] | null {
  if (schema['~kind'] === 'Literal' && Object.hasOwn(schema, 'const')) return [schema.const];
  if (schema['~kind'] !== 'Union' || !schema.anyOf?.length) return null;
  if (!schema.anyOf.every((member) => member['~kind'] === 'Literal' && Object.hasOwn(member, 'const'))) return null;
  return schema.anyOf.map((member) => member.const);
}

function localized(schema: Schema): boolean {
  return schema['~safety'] === 'localizedText';
}

function curie(schema: Schema): boolean {
  return schema['~kind'] === 'String' && schema['~safety'] === 'curie';
}

function href(schema: Schema): boolean {
  return schema['~kind'] === 'String' && schema['~safety'] === 'href';
}

function subjectId(schema: Schema): boolean {
  return schema['~kind'] === 'String' && schema['~safety'] === 'subjectId';
}

function curieArray(schema: Schema): boolean {
  return schema['~kind'] === 'Array' && schema.items !== undefined && curie(schema.items);
}

function closedObject(schema: Schema | undefined): schema is Schema {
  return (
    schema !== undefined &&
    schema['~kind'] === 'Object' &&
    schema.additionalProperties === false &&
    schema.patternProperties === undefined
  );
}

function unsupported(component: string, prop: string): never {
  throw new TypeError(`Unsupported schema for ${component}.${prop}`);
}

function displayName(locale: string): string {
  return new Intl.DisplayNames([locale], { type: 'language' }).of(locale) ?? locale;
}

function objectChoices(schema: Schema): boolean {
  return schema['~kind'] === 'Union' && !!schema.anyOf?.length && schema.anyOf.every(closedObject);
}
function optionalJsonInput(schema: Schema): boolean {
  // Optional records such as TypeList.discovery must stay absent until authored.
  return (
    schema['~kind'] === 'PublicFilter' ||
    schema['~kind'] === 'GeoSearch' ||
    (closedObject(schema) && schema['~optional'] === true)
  );
}

function integerBounds(schema: Schema): { lower: number; upper: number } {
  const lower = Math.max(
    schema.minimum === undefined ? Number.NEGATIVE_INFINITY : Math.ceil(schema.minimum),
    schema.exclusiveMinimum === undefined ? Number.NEGATIVE_INFINITY : Math.floor(schema.exclusiveMinimum) + 1,
  );
  const upper = Math.min(
    schema.maximum === undefined ? Number.POSITIVE_INFINITY : Math.floor(schema.maximum),
    schema.exclusiveMaximum === undefined ? Number.POSITIVE_INFINITY : Math.ceil(schema.exclusiveMaximum) - 1,
  );
  if (lower > upper) throw new TypeError('Integer schema has no valid default');
  return { lower, upper };
}

function localizedField() {
  return {
    type: 'object' as const,
    objectFields: Object.fromEntries(
      UI_LOCALES.map((locale) => [locale, { type: 'textarea' as const, label: displayName(locale) }]),
    ),
  };
}

function fieldFor(schema: Schema, component: string, prop: string, locale = 'en'): Record<string, unknown> {
  if (optionalJsonInput(schema)) return { type: 'textarea' };
  const values = enumeration(schema);
  if (values !== null) {
    return {
      type: 'select',
      options: values.map((value) => ({ label: String(value), value })),
    };
  }

  if (localized(schema)) return localizedField();

  if (schema['~kind'] === 'Integer') {
    const { lower, upper } = integerBounds(schema);
    return {
      type: 'number',
      ...(Number.isFinite(lower) ? { min: lower } : {}),
      ...(Number.isFinite(upper) ? { max: upper } : {}),
      step: 1,
    };
  }

  if (objectChoices(schema) || schema['~safety'] === 'plainText') return { type: 'textarea' };
  if (curie(schema) || href(schema) || subjectId(schema)) return { type: 'text' };

  if (curieArray(schema)) {
    return {
      type: 'array',
      ...(component === 'TypeList' && prop === 'types'
        ? typeListItems(locale)
        : { arrayFields: { value: { type: 'text' } }, defaultItemProps: { value: 'schema:name' } }),
      ...(schema.minItems !== undefined ? { min: schema.minItems } : {}),
      ...(schema.maxItems !== undefined ? { max: schema.maxItems } : {}),
    };
  }

  const itemSchema = schema['~kind'] === 'Array' ? schema.items : undefined;
  if (closedObject(itemSchema)) {
    return {
      type: 'array',
      arrayFields: Object.fromEntries(
        Object.entries(schemaProperties(itemSchema)).map(([field, fieldSchema]) => [
          field,
          fieldFor(fieldSchema, component, `${prop}.${field}`, locale),
        ]),
      ),
      ...(schema.minItems !== undefined ? { min: schema.minItems } : {}),
      ...(schema.maxItems !== undefined ? { max: schema.maxItems } : {}),
      defaultItemProps: defaultFor(itemSchema, component, prop, locale),
    };
  }

  if (schema['~kind'] === 'Boolean') {
    return {
      type: 'radio',
      options: [
        { label: 'true', value: true },
        { label: 'false', value: false },
      ],
    };
  }

  return unsupported(component, prop);
}

function integerDefault(schema: Schema): number {
  const { lower, upper } = integerBounds(schema);
  if (Number.isFinite(lower)) return lower;
  return upper < 0 ? upper : 0;
}

function defaultFor(schema: Schema, component: string, prop: string, locale: string): unknown {
  const values = enumeration(schema);
  if (values !== null) return values[0];
  if (localized(schema)) return { [UI_LOCALES.includes(locale as (typeof UI_LOCALES)[number]) ? locale : 'en']: '' };
  if (schema['~kind'] === 'Integer') return integerDefault(schema);
  if (objectChoices(schema)) return JSON.stringify(defaultFor(schema.anyOf![0]!, component, prop, locale));
  if (schema['~safety'] === 'plainText') return '';
  if (href(schema)) return '/';
  if (curie(schema)) return 'schema:name';
  if (subjectId(schema)) return '00000000-0000-8000-8000-000000000000';
  if (curieArray(schema)) {
    if (component === 'TypeList' && prop === 'types') return [typeListItems(locale).defaultItemProps];
    const count = Math.max(0, schema.minItems ?? 0);
    if (schema.maxItems !== undefined && count > schema.maxItems) {
      throw new TypeError(`No valid default for ${component}.${prop}`);
    }
    return Array.from({ length: count }, (_, index) => ({ value: `schema:property${index + 1}` }));
  }
  const itemSchema = schema['~kind'] === 'Array' ? schema.items : undefined;
  if (closedObject(itemSchema)) {
    const count = Math.max(0, schema.minItems ?? 0);
    if (schema.maxItems !== undefined && count > schema.maxItems) {
      throw new TypeError(`No valid default for ${component}.${prop}`);
    }
    return Array.from({ length: count }, () => defaultFor(itemSchema, component, prop, locale));
  }
  if (closedObject(schema)) {
    return Object.fromEntries(
      Object.entries(schemaProperties(schema)).map(([field, fieldSchema]) => [
        field,
        defaultFor(fieldSchema, component, `${prop}.${field}`, locale),
      ]),
    );
  }
  if (schema['~kind'] === 'Boolean') return false;
  return unsupported(component, prop);
}

type RegistryComponent = { schema: Schema; slots: readonly string[] };

function registryComponents(registry: CompositionRegistry): Map<string, RegistryComponent> {
  const components = new Map<string, RegistryComponent>();
  for (const component of registry.components) {
    components.set(component.type, { schema: asSchema(component.props), slots: component.slots });
  }
  return components;
}

function transformLocalized(
  value: unknown,
  direction: 'to' | 'from',
  path: (string | number)[],
  originals: Record<string, unknown>,
): unknown {
  const key = JSON.stringify(path);
  if (direction === 'from') {
    if (typeof value === 'string') {
      originals[key] = value;
      return { en: value };
    }
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      originals[key] = { ...value };
      return { ...value };
    }
    return value;
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;

  const source = originals[key];
  const sourceMap = typeof source === 'string' ? { en: source } : source;
  // Keep authored key order for the draft comparison, and retain languages with no editor control.
  const retained =
    sourceMap !== null && typeof sourceMap === 'object' && !Array.isArray(sourceMap)
      ? Object.fromEntries(
          Object.entries(sourceMap).filter(
            ([locale]) => Object.hasOwn(value, locale) || !UI_LOCALES.includes(locale as (typeof UI_LOCALES)[number]),
          ),
        )
      : {};
  // A blank existing locale is saved text; a blank newly visited control adds no translation.
  const entries = Object.entries({ ...retained, ...value }).filter(
    ([locale, text]) => text !== '' || Object.hasOwn(retained, locale),
  );
  if (typeof source === 'string' && entries.every(([locale]) => locale === 'en')) {
    return entries.length === 0 ? '' : entries[0]![1];
  }
  return entries.length > 0 ? Object.fromEntries(entries) : { en: '' };
}

function transformValue(
  value: unknown,
  schema: Schema,
  direction: 'to' | 'from',
  path: (string | number)[],
  localizedValues: Record<string, unknown>,
): unknown {
  if (optionalJsonInput(schema) || objectChoices(schema)) {
    if (direction === 'from') return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    if (optionalJsonInput(schema) && value === '') return undefined;
    if (typeof value !== 'string') return value;
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  if (localized(schema)) {
    return transformLocalized(value, direction, path, localizedValues);
  }

  if (curieArray(schema) && Array.isArray(value)) {
    return direction === 'from'
      ? value.map((item) => (typeof item === 'string' ? { value: item } : item))
      : value.map((item) => {
          if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
            return (item as Record<string, unknown>).value;
          }
          return item;
        });
  }

  const itemSchema = schema['~kind'] === 'Array' ? schema.items : undefined;
  if (closedObject(itemSchema) && Array.isArray(value)) {
    return value.map((item, index) =>
      item !== null && typeof item === 'object' && !Array.isArray(item)
        ? transformValue(item, itemSchema, direction, [...path, index], localizedValues)
        : item,
    );
  }

  if (closedObject(schema) && value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const result = { ...(value as Record<string, unknown>) };
    for (const [prop, propSchema] of Object.entries(schemaProperties(schema))) {
      if (Object.hasOwn(result, prop)) {
        result[prop] = transformValue(result[prop], propSchema, direction, [...path, prop], localizedValues);
      }
    }
    return result;
  }

  return value;
}

function transformNode(
  node: EditorNode,
  direction: 'to' | 'from',
  components: Map<string, RegistryComponent>,
  surface: 'page' | 'zone' = 'page',
): EditorNode {
  const definition = components.get(node.type);
  const schema = definition?.schema;
  const slots = definition?.slots ?? [];
  const props: Record<string, unknown> = { ...node.props };
  const localizedValues = direction === 'to' ? (node._localizedValues ?? {}) : {};

  if (schema !== undefined) {
    // Zone authors assign the original language explicitly, including inside registered slots.
    const untagged =
      surface === 'zone' && (node.type === 'Heading' || node.type === 'Text') && typeof props.text === 'string';
    for (const [prop, propSchema] of Object.entries(schemaProperties(schema))) {
      if (untagged && prop === 'text') continue;
      // Editorial notes are always maps. Keep translations attached to the entry on reorder.
      if (node.type === 'BookEditorial' && prop === 'entries') continue;
      // The timeline editor owns the complete discriminated scope, including hidden draft fields.
      if (node.type === 'EventTimeline' && prop === 'scope') continue;
      if (Object.hasOwn(props, prop)) {
        props[prop] = transformValue(props[prop], propSchema, direction, [prop], localizedValues);
        if (optionalJsonInput(propSchema) && props[prop] === undefined) delete props[prop];
        if (direction === 'to' && node.type === 'TypeList' && prop === 'statisticLabel') {
          const label = props[prop];
          const values = label && typeof label === 'object' ? Object.values(label) : [label];
          if (values.every((text) => typeof text === 'string' && !text.trim())) delete props[prop];
        }
      }
    }
  }

  for (const slot of slots) {
    const children = props[slot];
    if (Array.isArray(children)) {
      props[slot] = children.map((child) =>
        child !== null && typeof child === 'object' && !Array.isArray(child)
          ? transformNode(child as EditorNode, direction, components, surface)
          : child,
      );
    }
  }

  return {
    type: node.type,
    props,
    ...(direction === 'from' && Object.keys(localizedValues).length > 0 ? { _localizedValues: localizedValues } : {}),
  };
}

function listChoices(nodes: CompositionDocument['content'], locale: string) {
  const options = presentationMessageOptions(locale);
  let orders: ReturnType<typeof bookOrderLabels> | undefined;
  let sorts: ReturnType<typeof listOrderLabels> | undefined;
  const choices = nodes.map(({ props }) => {
    const title = props.title as string | Record<string, string>;
    const name = title && pickText(title, locale).text.trim();
    const label =
      name ||
      (orders ??= bookOrderLabels(locale))[props.order as BookFeedRead['order']] ||
      (sorts ??= listOrderLabels(locale))[props.sort as keyof ReturnType<typeof listOrderLabels>] ||
      m.curation_type({}, options);
    return { value: props.id, label };
  });
  const peers = identityPeers(
    choices,
    (choice) => choice.value,
    (choice) => [choice.label],
  );
  return choices.map(({ value, label }) => ({
    value,
    label: peers.has(value) ? label + ' · ' + shortenIdentifier(value, peers.get(value)) : label,
  }));
}

function* independentLists(registry: CompositionRegistry, document: CompositionDocument) {
  const independent = {
    ...registry,
    components: registry.components.filter(({ type }) => type !== 'ListTabs'),
  };
  for (const node of walkStructuralContent(independent, document.content)) {
    if (node.type === 'TypeList' && isListTab(node)) yield node;
  }
}

/** The source must be an independent, non-geographic Work list on this page. */
export function* bookSourceLists(registry: CompositionRegistry, document: CompositionDocument) {
  for (const node of independentLists(registry, document)) {
    if (isBookList(node) && node.props.id) yield node;
  }
}

export function bookSources(registry: CompositionRegistry, document: CompositionDocument, locale: string) {
  return listChoices([...bookSourceLists(registry, document)], locale);
}

export function listTabChoices(children: unknown, locale: string) {
  if (!Array.isArray(children)) return [];
  // Normalize Puck's type rows and cleared optional JSON fields just as Save does.
  const tabs = toComposition({ root: { props: {} }, content: children }).content.filter(isListTab);
  return listChoices(
    tabs.filter(({ props }) => props.id),
    locale,
  );
}

export function listOrderLabels(locale: string) {
  const options = presentationMessageOptions(locale);
  return {
    name: m.release_search_sort_name({}, options),
    collections: m.bd_canvas_collections({}, options),
    distance: m.search_sort_distance({}, options),
  };
}

type EditorComponent = Omit<ComponentConfig, 'render'> & { render: () => null };

function listTabs(
  registry: CompositionRegistry,
  locale: string,
  currentDocument?: () => CompositionDocument,
): EditorComponent {
  const language = UI_LOCALES.find((item) => item === locale) ?? 'en';
  const options = presentationMessageOptions(locale);
  const active = bookReference(
    m.bd_order_active({}, options),
    m.bd_order_choose_tab({}, options),
    m.bd_order_add_tab({}, options),
  );
  return {
    label: m.bd_canvas_tabs({}, options),
    fields: {
      title: { ...localizedField(), label: m.bd_order_title({}, options) },
      active,
      children: { type: 'slot', allow: ['TypeList', 'BookFeed'] },
    },
    // Puck preserves supplied child IDs on insertion. Issue a fresh pair for every group.
    get defaultProps() {
      const [first] = currentDocument ? independentLists(registry, currentDocument()) : [];
      const source = first?.props;
      const types = source?.types ?? [typeListItems(locale).defaultItemProps.value];
      const children = (['name', 'collections'] as const).map((sort) => ({
        type: 'TypeList',
        props: {
          id: crypto.randomUUID(),
          title: Object.fromEntries(UI_LOCALES.map((key) => [key, listOrderLabels(key)[sort]])),
          types,
          ...(source?.filter === undefined ? {} : { filter: source.filter }),
          sort,
          limit: 6,
        },
      }));
      return {
        title: { [language]: '' },
        active: children[0]!.props.id,
        children: fromComposition({ root: { props: {} }, content: children }, registry).content,
      };
    },
    resolveFields({ props }, { fields }) {
      return { ...fields, active: { ...active, options: listTabChoices(props.children, locale) } };
    },
    permissions: { duplicate: false },
    render: () => null,
  };
}

/** Build Puck's editor fields and valid initial props directly from the platform schemas. */
export function editorConfig(
  registry: CompositionRegistry,
  {
    locale,
    currentDocument,
    surface,
  }: { locale: string; currentDocument?: () => CompositionDocument; surface?: 'page' | 'zone' },
): Config {
  const components: Record<string, unknown> = {};
  for (const component of registry.components) {
    if (component.type === 'EventTimeline' && surface !== 'zone') continue;
    const schema = asSchema(component.props);
    if (component.type === 'ListTabs') {
      components[component.type] = listTabs(registry, locale, currentDocument);
      continue;
    }
    const fields: Record<string, unknown> = {};
    const defaultProps: Record<string, unknown> = {};

    for (const [prop, propSchema] of Object.entries(schemaProperties(schema))) {
      if (component.type === 'TypeList' && prop === 'statisticLabel' && surface !== 'zone') continue;
      if (component.type === 'EventTimeline' && prop === 'scope') {
        defaultProps.scope = { axis: 'calendar' };
        continue;
      }
      fields[prop] = fieldFor(propSchema, component.type, prop, locale);
      // An optional prop starts absent, so a new node does not carry a filter or type nobody chose.
      if (schema.required?.includes(prop)) defaultProps[prop] = defaultFor(propSchema, component.type, prop, locale);
    }
    for (const slot of component.slots) {
      fields[slot] = { type: 'slot' };
      defaultProps[slot] = [];
    }

    const config: EditorComponent = { fields: fields as Record<string, Field>, defaultProps, render: () => null };
    if (component.type === 'EventTimeline') defaultProps.limit = EVENT_LIMITS.defaultPage;
    if (component.type === 'TypeList' && config.fields?.sort?.type === 'select') {
      const labels = listOrderLabels(locale);
      if (config.fields.statisticLabel)
        config.fields.statisticLabel.label = m.zone_statistic_label({}, presentationMessageOptions(locale));
      config.fields.sort.label = m.bd_order_sort({}, presentationMessageOptions(locale));
      config.fields.sort.options = config.fields.sort.options.map(({ value, label }) => ({
        value,
        label: labels[value as keyof typeof labels] ?? label,
      }));
    }
    if (component.type === 'BookFeed') {
      const options = presentationMessageOptions(locale);
      config.label = m.bd_canvas_feed({}, options);
      const source = bookReference(
        m.bd_order_source({}, options),
        m.bd_order_choose_source({}, options),
        m.bd_order_add_source({}, options),
      );
      const labels = bookOrderLabels(locale);
      const feed = config.fields!;
      feed.source = source;
      feed.title!.label = m.bd_order_title({}, options);
      feed.limit!.label = m.bd_order_limit({}, options);
      if (feed.order?.type === 'select') {
        feed.order.label = m.bd_order_sort({}, options);
        feed.order.options = feed.order.options.map(({ value }) => ({
          value,
          label: labels[value as BookFeedRead['order']],
        }));
      }
      config.resolveFields = (_, { fields, appState }) => ({
        ...fields,
        source: {
          ...source,
          options: bookSources(registry, toComposition(appState.data as PageEditorData, registry), locale),
        },
      });
      // Never silently rebind an existing feed when its declared source disappears.
      if (currentDocument) {
        config.defaultProps = {
          ...defaultProps,
          get source() {
            const [first] = bookSourceLists(registry, currentDocument());
            return first?.props.id ?? '';
          },
        };
      }
    }
    components[component.type] = config;
  }

  const root = asSchema(registry.root);
  const appearance = root.properties?.appearance;
  const appearanceProperties = appearance === undefined ? {} : schemaProperties(appearance);
  const rootFields: Record<string, unknown> = {};
  for (const name of appearanceNames) {
    const schema = appearanceProperties[name];
    if (schema !== undefined) rootFields[name] = fieldFor(schema, 'root', name, locale);
  }

  return { components, root: { fields: rootFields } } as Config;
}

/** Convert a composition document into the props layout Puck uses for editing. */
export function fromComposition(
  document: CompositionDocument,
  registry: CompositionRegistry = platformRegistry,
  surface: 'page' | 'zone' = 'page',
): PageEditorData {
  const source = document as unknown as {
    root?: { props?: Record<string, unknown> };
    content?: EditorNode[];
  };
  const sourceProps = source.root?.props ?? {};
  const components = registryComponents(registry);
  const sourceAppearance = sourceProps.appearance;
  const rootProps: Record<string, unknown> = {};
  if (sourceAppearance !== null && typeof sourceAppearance === 'object' && !Array.isArray(sourceAppearance)) {
    for (const name of appearanceNames) {
      if (Object.hasOwn(sourceAppearance, name)) {
        rootProps[name] = (sourceAppearance as Record<string, unknown>)[name];
      }
    }
  }
  return {
    root: { props: rootProps, _compositionRootProps: sourceProps },
    content: (source.content ?? []).map((node) => transformNode(node, 'from', components, surface)),
  };
}

/** Drop Puck's editor metadata and restore composition's nested appearance and schema values. */
export function toComposition(
  data: PageEditorData,
  registry: CompositionRegistry = platformRegistry,
): CompositionDocument {
  const components = registryComponents(registry);
  const rootProps: Record<string, unknown> = {};
  const sourceRootProps = data.root._compositionRootProps;
  if (sourceRootProps !== undefined) {
    for (const [name, value] of Object.entries(sourceRootProps)) {
      if (name !== 'appearance') rootProps[name] = value;
    }
  }
  const appearance: Record<string, unknown> = {};
  const sourceAppearance = sourceRootProps?.appearance;
  let hasSourceAppearance = sourceRootProps !== undefined && Object.hasOwn(sourceRootProps, 'appearance');
  let sourceHadAppearanceToken = false;
  if (sourceAppearance !== null && typeof sourceAppearance === 'object' && !Array.isArray(sourceAppearance)) {
    for (const [name, value] of Object.entries(sourceAppearance as Record<string, unknown>)) {
      if (!appearanceNames.includes(name as keyof typeof APPEARANCE)) appearance[name] = value;
      else sourceHadAppearanceToken = true;
    }
  } else if (hasSourceAppearance) {
    rootProps.appearance = sourceAppearance;
    hasSourceAppearance = false;
  }
  for (const name of appearanceNames) {
    if (Object.hasOwn(data.root.props, name)) appearance[name] = data.root.props[name];
  }
  if (
    Object.keys(appearance).length > 0 ||
    (hasSourceAppearance && !sourceHadAppearanceToken && Object.keys(appearance).length === 0)
  ) {
    rootProps.appearance = appearance;
  }

  return {
    root: { props: rootProps },
    content: data.content.map((node) =>
      transformNode(node, 'to', components),
    ) as unknown as CompositionDocument['content'],
  };
}

/** The composition validator remains the sole authority for whether a page can publish. */
export function publishErrors(registry: CompositionRegistry, data: PageEditorData) {
  return validateComposition(registry, toComposition(data, registry));
}
