/** The two native Vite servers coexist with workerd, Kernel and Chromium in one command cgroup. */
export function nativeViteEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    ...env,
    // Rolldown and Rayon size separate native thread pools from the host CPU count.
    ROLLDOWN_WORKER_THREADS: env.ROLLDOWN_WORKER_THREADS ?? env.TOKIO_WORKER_THREADS ?? '4',
    RAYON_NUM_THREADS: env.RAYON_NUM_THREADS ?? '4',
  };
}

/** The client and SSR builds share one 8 GiB allocation across V8 and native thread pools. */
export function nativeWebBuildEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return nativeViteEnvironment({
    ...env,
    TOKIO_WORKER_THREADS: env.TOKIO_WORKER_THREADS ?? '2',
    RAYON_NUM_THREADS: env.RAYON_NUM_THREADS ?? '2',
    MALLOC_ARENA_MAX: env.MALLOC_ARENA_MAX ?? '2',
    MALLOC_TRIM_THRESHOLD_: env.MALLOC_TRIM_THRESHOLD_ ?? '131072',
  });
}
