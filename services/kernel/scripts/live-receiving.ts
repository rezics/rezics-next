export {};
try {
  await import('reylo/register');
  const { liveReceiving } = await import('./restore/live-command.ts');
  await liveReceiving(process.argv.slice(2));
} catch {
  console.error(JSON.stringify({ state: 'closed', reason: 'live-receiving-failed' }));
  process.exitCode = 1;
}
