import variant from '@jitl/quickjs-singlefile-cjs-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import type { ExtensionManifest } from '@rezics/launcher-contract';

let engine: ReturnType<typeof newQuickJSWASMModuleFromVariant> | undefined;

/** Run a synchronous, JSON-only provider. No module loader or native functions are registered. */
export async function evaluateProvider(script: string, input: unknown, compileOnly = false): Promise<unknown> {
  const data = JSON.stringify(input);
  if (Buffer.byteLength(data) > 512 * 1024) throw new Error('This extension input is too large.');
  const wasm = await (engine ??= newQuickJSWASMModuleFromVariant(variant));
  const runtime = wasm.newRuntime();
  try {
    runtime.setMemoryLimit(12 * 1024 * 1024);
    runtime.setMaxStackSize(256 * 1024);
    const deadline = performance.now() + 100;
    runtime.setInterruptHandler(() => performance.now() >= deadline);
    const context = runtime.newContext();
    try {
      // Both serialization and getters stay inside the guest with the same deadline.
      const result = context.evalCode(
        '"use strict"; JSON.stringify((' + script + '\n)(JSON.parse(' + JSON.stringify(data) + ')))',
        'provider.js',
        { type: 'global', compileOnly },
      );
      if (result.error) {
        result.error.dispose();
        if (compileOnly) throw new Error('Invalid extension script. Check the JavaScript syntax and size.');
        throw new Error(
          performance.now() >= deadline
            ? 'The extension exceeded its time limit.'
            : 'The extension failed. Check its script, inputs and memory use.',
        );
      }
      try {
        if (compileOnly) return;
        if (context.typeof(result.value) !== 'string') throw new Error('Return a JSON value from the extension.');
        const output = context.getString(result.value);
        if (Buffer.byteLength(output) > 512 * 1024) throw new Error('This extension output is too large.');
        return JSON.parse(output);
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

export async function checkScripts({ contributes }: ExtensionManifest) {
  for (const entry of [...(contributes.commands ?? []), ...(contributes.loaders ?? [])]) {
    if ('script' in entry) await evaluateProvider(entry.script, null, true);
  }
}
