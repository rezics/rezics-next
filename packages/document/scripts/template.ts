// SPDX-License-Identifier: Apache-2.0
/** Offline JSON interface for editors, agents and template owners leaving a service. */
import { checkDocument } from '../src/snapshot.ts';
import {
  instantiateTemplate,
  isTemplateDefinition,
  prepareTemplate,
  templateInputSchema,
  templateKind,
  templateProblem,
  templateSchema,
} from '../src/templates.ts';

function contents(value: unknown) {
  if (
    value &&
    typeof value === 'object' &&
    'archiveVersion' in value &&
    value.archiveVersion === 1 &&
    'draft' in value &&
    value.draft &&
    typeof value.draft === 'object' &&
    'definition' in value.draft
  )
    return value.draft.definition;
  return value;
}
export function templateTool(command: string, raw: unknown) {
  const input = command === 'validate' || command === 'fields' ? contents(raw) : raw;
  switch (command) {
    case 'schema':
      return templateSchema;
    case 'prepare':
      if (!checkDocument(input)) throw new TypeError('document');
      return prepareTemplate(input);
    case 'validate': {
      const problem = templateProblem(input);
      if (problem) return { valid: false, problem };
      return { valid: true };
    }
    case 'fields':
      if (!isTemplateDefinition(input)) throw new TypeError('definition');
      return { kind: templateKind(input), inputSchema: templateInputSchema(input) };
    case 'fill': {
      if (
        !input ||
        typeof input !== 'object' ||
        !('definition' in input) ||
        !('inputs' in input) ||
        Object.keys(input).length !== 2 ||
        !input.inputs ||
        typeof input.inputs !== 'object' ||
        Array.isArray(input.inputs)
      )
        throw new TypeError('request');
      const definition = contents(input.definition);
      if (!isTemplateDefinition(definition)) throw new TypeError('definition');
      return instantiateTemplate(definition, input.inputs as Record<string, unknown>);
    }
    default:
      throw new TypeError('command');
  }
}

async function stdin() {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0;
  let json = '';
  for await (const chunk of Bun.stdin.stream()) {
    length += chunk.byteLength;
    if (length > 2 * 1024 * 1024) throw new RangeError('size');
    json += decoder.decode(chunk, { stream: true });
  }
  return JSON.parse(json + decoder.decode()) as unknown;
}

if (import.meta.main) {
  const command = process.argv[2] ?? '';
  if (!['schema', 'prepare', 'validate', 'fields', 'fill'].includes(command)) {
    console.error('Usage: bun packages/document/scripts/template.ts schema|prepare|validate|fields|fill < input.json');
    process.exitCode = 2;
  } else {
    try {
      const result = templateTool(command, command === 'schema' ? null : await stdin());
      console.log(JSON.stringify(result));
      if ('valid' in result && !result.valid) process.exitCode = 1;
    } catch (error) {
      const problem =
        error && typeof error === 'object' && 'problem' in error ? error.problem : { code: 'invalid_input' };
      console.error(JSON.stringify({ valid: false, problem }));
      process.exitCode = 1;
    }
  }
}
