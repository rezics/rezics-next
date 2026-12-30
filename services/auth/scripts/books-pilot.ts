/** The opt-in development writer must read its own private Thread on a draft creation receipt. */
export function booksPilotAuthorScopes(local: Record<string, string>, env = process.env) {
  const name = env.REZICS_BOOKS_PILOT;
  if (!name) return;
  const database = URL.parse(local.DATABASE_URL ?? '');
  const loopback = /^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}$/;
  if (
    env.NODE_ENV !== 'development' ||
    !/^rezics-pilot-[a-z0-9]+-pg$/.test(name) ||
    env.KERNEL_DATABASE_CONTAINER !== name ||
    env.KERNEL_DATABASE_VOLUME !== name ||
    env.KERNEL_PRESENCE_REDIS_CONTAINER !== name.replace(/-pg$/, '-presence') ||
    env.KERNEL_SEARCH_CONTAINER !== name.replace(/-pg$/, '-os') ||
    env.KERNEL_SEARCH_VOLUME !== env.KERNEL_SEARCH_CONTAINER ||
    database?.hostname !== '127.0.0.1' ||
    database.port !== env.KERNEL_DATABASE_PORT ||
    local.OPENSEARCH_URL !== 'http://127.0.0.1:' + env.KERNEL_SEARCH_PORT ||
    local.KERNEL_PRESENCE_REDIS_URL !== 'redis://127.0.0.1:' + env.KERNEL_PRESENCE_REDIS_PORT ||
    !loopback.test(local.AUTH_ISSUER ?? '') ||
    local.AUTH_ISSUER !== env.REZICS_LOCAL_STACK_ISSUER_ORIGIN ||
    !loopback.test(env.REZICS_LOCAL_STACK_KERNEL_ORIGIN ?? '') ||
    env.REZICS_LOCAL_STACK_KERNEL_ORIGIN !== 'http://' + local.KERNEL_HOSTNAME + ':' + local.KERNEL_PORT
  )
    throw new Error('Use the dedicated Books development stack with its own local stores');

  return ['subject:read', 'thread:create', 'thread:read', 'post:read', 'post:revise'];
}
