import { fileURLToPath } from 'node:url';

/** The CLI may embed this same browser bundle at packaging time. */
export async function bundleReader(): Promise<string> {
  const result = await Bun.build({
    entrypoints: [fileURLToPath(import.meta.resolve('./browser.tsx'))],
    target: 'browser',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  const [script] = result.outputs;
  if (!result.success || !script || result.outputs.length !== 1) {
    throw new Error('Could not bundle the blog reader', { cause: result.logs });
  }
  return script.text();
}

declare const __REZICS_BLOG_BROWSER__: string | undefined;
let browserScript: Promise<string> | undefined;
export function readerScript(): Promise<string> {
  return (browserScript ??=
    typeof __REZICS_BLOG_BROWSER__ === 'string' ? Promise.resolve(__REZICS_BLOG_BROWSER__) : bundleReader());
}
