import type { Buffer } from 'node:buffer';

export declare function nativePageStyles(font: 'file' | 'inline'): string;
export declare function pageTheme(mode: 'attribute' | 'system'): string;
export declare function readPageFont(): Buffer;
export declare function readPageFontLicense(): string;
