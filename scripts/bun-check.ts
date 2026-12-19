/** Keep every diagnostic visible to the file-level gate, even when a project has more than 50 errors. */
export function bunCheckArgs(project: string, options: { mapped: boolean; threads?: number }): string[] {
  const args = ['check', '--no-script', '--all', '--no-pretty'];
  if (options.threads !== undefined) args.push(`--threads=${options.threads}`);
  if (options.mapped) args.push('--runExternalCode', '--timing');
  return [...args, '-p', project];
}
