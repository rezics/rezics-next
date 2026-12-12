export const providerFlag = '--rezics-provider';
export const valueLimit = 512 * 1024;
// Request JSON escapes the serialized input once more and includes up to one manifest of scripts.
export const requestLimit = 2 * 1024 * 1024;
export type ProviderRequest = { scripts: string[]; data: string; compileOnly: boolean };

export const failures = {
  syntax: 'Invalid extension script. Check the JavaScript syntax and size.',
  timeout: 'The extension exceeded its time limit.',
  script: 'The extension failed. Check its script, inputs and memory use.',
  json: 'Return a JSON value from the extension.',
  size: 'This extension output is too large.',
  unavailable: 'The isolated extension runtime is unavailable. Try again or repair Launcher.',
  interrupted: 'The loader script stopped for game startup. Refresh mods after closing the game.',
  busy: 'Too many extensions are running. Try again shortly.',
};

export class ProviderError extends Error {
  constructor(code: keyof typeof failures) {
    super(failures[code]);
    this.code = code;
  }
  readonly code: keyof typeof failures;
}
