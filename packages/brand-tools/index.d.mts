import type { Buffer } from 'node:buffer';

export type BrandProduct = 'rezics' | 'browser' | 'reader' | 'launcher' | 'vault' | 'launcher-mono' | 'vault-mono';
export type IconOptions = { scale?: number; background?: string; ink?: string };
export declare function readMark(product: BrandProduct, ink?: string): Buffer;
export declare function renderPng(product: BrandProduct, size: number, options?: IconOptions): Promise<Buffer>;
export declare function writeIcon(
  product: BrandProduct,
  path: string,
  size?: number,
  options?: IconOptions,
): Promise<void>;
