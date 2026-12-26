import variant from '@jitl/quickjs-singlefile-cjs-release-sync';
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';
import { evaluateWasm } from './wasm-provider.ts';
import { ProviderError, requestLimit, valueLimit, type ProviderRequest } from './provider-protocol.ts';

// This module is a one-request executable. Only the parent selects the worker and controls its lifetime.
function evaluate(wasm: QuickJSWASMModule, script: string, { data, compileOnly }: ProviderRequest) {
  const runtime = wasm.newRuntime();
  try {
    runtime.setMemoryLimit(12 * 1024 * 1024);
    runtime.setMaxStackSize(256 * 1024);
    const deadline = performance.now() + 100;
    runtime.setInterruptHandler(() => performance.now() >= deadline);
    const context = runtime.newContext();
    try {
      // No host functions or module loader. Serialization and getters share the guest deadline.
      const result = context.evalCode(
        '"use strict"; JSON.stringify((' + script + '\n)(JSON.parse(' + JSON.stringify(data) + ')))',
        'provider.js',
        { type: 'global', compileOnly },
      );
      if (result.error) {
        result.error.dispose();
        if (performance.now() >= deadline) throw new ProviderError('timeout');
        throw new ProviderError(compileOnly ? 'syntax' : 'script');
      }
      try {
        if (performance.now() >= deadline) throw new ProviderError('timeout');
        if (compileOnly) return '';
        if (context.typeof(result.value) !== 'string') throw new ProviderError('json');
        const output = context.getString(result.value);
        if (Buffer.byteLength(output) > valueLimit) throw new ProviderError('size');
        return output;
      } finally {
        result.value.dispose();
      }
    } finally {
      context.dispose();
    }
  } finally {
    runtime.dispose();
  }
}

async function run() {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of process.stdin) {
    const bytes = Buffer.from(chunk);
    length += bytes.length;
    if (length > requestLimit) throw new ProviderError('size');
    chunks.push(bytes);
  }
  const request: ProviderRequest = JSON.parse(Buffer.concat(chunks).toString());
  const { scripts, data, compileOnly } = request;
  if (
    typeof compileOnly !== 'boolean' ||
    typeof data !== 'string' ||
    Buffer.byteLength(data) > valueLimit ||
    !Array.isArray(scripts) ||
    !scripts.length ||
    scripts.length > (compileOnly ? 64 : 1) ||
    scripts.some((script) =>
      typeof script === 'string' ? script.length > 32768 : !script || typeof script.wasm !== 'string',
    )
  )
    throw new ProviderError('syntax');
  let quickJS: QuickJSWASMModule | undefined;
  let output = '';
  for (const script of scripts) {
    if (typeof script === 'string') {
      quickJS ??= await newQuickJSWASMModuleFromVariant(variant);
      output = evaluate(quickJS, script, request);
    } else {
      output = evaluateWasm(script.wasm, request);
    }
  }
  return 'ok\n' + output;
}

void run().then(
  (output) => process.stdout.write(output),
  (error: unknown) => process.stdout.write(error instanceof ProviderError ? error.code : 'unavailable'),
);
