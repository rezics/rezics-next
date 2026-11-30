import type { Plugin } from 'vite';

export const webDevRestartEnv = 'REZICS_WEB_SUPERVISED_RESTART';
export const webDevRestartExit = 83;

/** End the lifetime of a live Worker and browser module graph after Vite accepts a full restart. */
export function supervisedWebRestart(): Plugin {
  let replaced = false;
  return {
    name: 'supervised-web-restart',
    apply: 'serve',
    configureServer(server) {
      const restart = server.restart.bind(server);
      server.restart = async (forceOptimize) => {
        await restart(forceOptimize);
        // Vite retains the serving instance when the replacement configuration fails to load.
        if (!replaced) return;
        replaced = false;
        await server.close();
        process.exit(webDevRestartExit);
      };
    },
    closeServer({ reason }) {
      if (reason === 'restart') replaced = true;
    },
  };
}
