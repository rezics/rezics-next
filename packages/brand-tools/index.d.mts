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
export declare const extensionIcons: Readonly<Record<16 | 32 | 48 | 128, string>>;
export declare function extensionArtwork(
  product: BrandProduct,
): Promise<Array<{ type: 'asset'; fileName: string; source: Buffer }>>;
export declare function ico(render: (size: number) => Promise<Buffer>): Promise<Buffer>;
