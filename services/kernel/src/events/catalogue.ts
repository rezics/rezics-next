import { memoizedValue } from '../memoized.ts';
import type { TSchema } from 'typebox';
import { Compile, type Validator } from 'typebox/compile';
import type { productEventTypes } from './product-events.ts';
import { accountEventTypes } from './account-events.ts';

type Catalogue = { schemas: Record<string, TSchema>; validators: Map<string, Validator>; sealed: boolean };

let installed: Catalogue | undefined;
function initialize(entries: Readonly<Record<string, TSchema>>): Catalogue {
  const value: Catalogue = { schemas: Object.create(null), validators: new Map(), sealed: false };
  addEventTypes(value, entries);
  installed = value;
  return value;
}

/** Only the standalone process root selects this closed producer set, before the first command.
 * A late request cannot change the catalogue or acquire additional product validators. */
export function initializeAccountEventTypes(): void {
  if (installed) throw new Error('Event catalogue already installed');
  // Install only Account declarations. Compile a schema once, on first emission.
  installed = {
    schemas: Object.freeze(Object.assign(Object.create(null), accountEventTypes())),
    validators: new Map(),
    sealed: true,
  };
}

function catalogue(): Catalogue {
  if (installed) return installed;
  const product = require('./product-events.ts') as typeof import('./product-events.ts');
  return initialize(product.productEventTypes());
}

/** Collect the declared producer contracts before process resources start. */
export function initializeEventTypes(): void {
  catalogue();
}

/** Schema view retained for consumers that inspect event contracts. */
export function EVENT_TYPES() {
  return memoizedValue(
    EVENT_TYPES,
    () => catalogue().schemas as Readonly<ReturnType<typeof productEventTypes>> & Readonly<Record<string, TSchema>>,
  );
}

function addEventTypes(target: Catalogue, entries: Readonly<Record<string, TSchema>>): void {
  if (target.sealed) throw new TypeError('The event catalogue is sealed after the first command commit');
  const pending = Object.entries(entries).map(([type, schema]) => {
    if (target.validators.has(type)) throw new TypeError(`Duplicate event type: ${type}`);
    return { type, schema, validator: Compile(schema) };
  });
  for (const { type, schema, validator } of pending) {
    Object.defineProperty(target.schemas, type, { value: schema, enumerable: true });
    target.validators.set(type, validator);
  }
}

/** Register startup-only event contracts, compiling each schema exactly once. */
export function registerEventTypes(entries: Readonly<Record<string, TSchema>>): void {
  addEventTypes(catalogue(), entries);
}

export function lookupEventType(type: string): Validator | undefined {
  const value = catalogue();
  const compiled = value.validators.get(type);
  if (compiled) return compiled;
  const schema = value.schemas[type];
  if (!schema) return;
  const validator = Compile(schema);
  value.validators.set(type, validator);
  return validator;
}

/** Called only after a command transaction has committed successfully. */
export function sealEventTypes(): void {
  const value = catalogue();
  value.sealed = true;
  Object.freeze(value.schemas);
}
