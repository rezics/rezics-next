import { read } from './project-read.ts';

// A reviewed list is an alternative to spelling out each --file. A model or an intake
// report is never accepted here as an instruction to read further paths.
export async function selection(files?: string[], manifest?: string): Promise<string[]> {
  if (manifest === undefined) return files ?? [];
  if (files) throw new Error('Use --manifest or repeated --file arguments.');
  const paths = await read(manifest);
  if (!Array.isArray(paths) || !paths.length || paths.length > 2048 || paths.some((path) => typeof path !== 'string'))
    throw new Error('Choose a JSON array of relative file paths.');
  return paths;
}
