import { expect } from 'bun:test';
import { ConversionError } from '../src/index.ts';

export function expectErrorAt(convert: () => unknown, pointer: string) {
  try {
    convert();
  } catch (error) {
    if (!(error instanceof ConversionError)) throw error;
    expect(error.pointer).toBe(pointer);
    return error;
  }
  throw new Error(`Expected conversion to reject ${pointer}`);
}
