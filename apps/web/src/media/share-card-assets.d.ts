declare module '*.wasm?module' {
  const module: WebAssembly.Module;
  export default module;
}

declare module 'virtual:share-card-fonts' {
  const fontUrls: Record<'simplified' | 'traditional' | 'japanese' | 'korean', string>;
  export default fontUrls;
}

// jSquash 1.5 accepts a compiled module in its published JS. Its generated declaration omits that overload.
declare module '@jsquash/webp/decode.js' {
  export function init(module: WebAssembly.Module): Promise<void>;
  export default function decode(buffer: ArrayBuffer): Promise<ImageData>;
}
