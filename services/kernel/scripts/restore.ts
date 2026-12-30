// Isolated application recovery. Only emit redacted status codes when loading composition.
export {};
try {
  await import('reylo/register');
  const { restore } = await import('./restore/command.ts');
  await restore(process.argv.slice(2));
} catch {
  // Never send connection strings, SQL, keys, account locators or driver errors to operator logs.
  console.error(JSON.stringify({ state: 'closed', reason: 'recovery-operation-failed' }));
  process.exitCode = 1;
}
