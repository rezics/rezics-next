import type { Plugin } from 'vite';

export const webDevRestartEnv = 'REZICS_WEB_SUPERVISED_RESTART';
export const webDevRestartExit = 83;
export const webDevRestartMessage = 'rezics:web-dev-restart';

async function exitForDevRestart(): Promise<void> {
  const send = process.send;
  if (!send) return;
  await new Promise<void>((resolve, reject) => {
    send.call(process, webDevRestartMessage, (error) => (error ? reject(error) : resolve()));
  });
  process.exit(webDevRestartExit);
}

/** Replace the serving process only after Vite accepts a full configuration restart. */
export function supervisedWebRestart(exitForRestart = exitForDevRestart): Plugin {
  let replaced = false;
  return {
    name: 'supervised-web-restart',
    apply: 'serve',
    configureServer(server) {
      const restart = server.restart.bind(server);
      server.restart = async (forceOptimize) => {
        await restart(forceOptimize);
        // An invalid replacement configuration leaves the current server running.
        if (!replaced) return;
        replaced = false;
        await server.close();
        await exitForRestart();
      };
    },
    closeServer({ reason }) {
      if (reason === 'restart') replaced = true;
    },
  };
}
