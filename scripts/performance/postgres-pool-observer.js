// Install in the capacity preload before the application starts using node-postgres.
export function observePostgresPools(Pool, now = () => performance.now()) {
  const originalConnect = Pool.prototype.connect;
  const originalDescriptor = Object.getOwnPropertyDescriptor(Pool.prototype, 'connect');
  const byOptions = new WeakMap();
  const active = new Set();
  let serial = 0;

  function counter() {
    return { count: 0, totalMs: 0, maxMs: 0 };
  }
  function add(metric, ms) {
    metric.count++;
    metric.totalMs += ms;
    metric.maxMs = Math.max(metric.maxMs, ms);
  }
  function identify(receiver) {
    // pg-pool creates a fresh options object per pool. Borrowed receivers inherit it.
    // Identically configured pools with separate native queues therefore stay distinct.
    const options = receiver.options;
    let row = byOptions.get(options);
    if (row) return row;
    let pool = receiver;
    for (let parent = Object.getPrototypeOf(pool); parent?.options === options; parent = Object.getPrototypeOf(pool)) {
      pool = parent;
    }
    const leases = new WeakMap();
    const hold = counter();
    let activeHolds = 0;
    let lastChange = 0;
    let serviceMs = 0;
    const serviceAt = (at) => serviceMs + activeHolds * (at - lastChange);
    function changeActive(at, delta) {
      serviceMs = serviceAt(at);
      lastChange = at;
      activeHolds += delta;
    }
    const acquire = (client) => {
      const at = now();
      if (!leases.has(client)) changeActive(at, 1);
      leases.set(client, at);
    };
    const release = (_, client) => {
      const start = leases.get(client);
      if (start !== undefined) {
        const at = now();
        changeActive(at, -1);
        leases.delete(client);
        add(hold, at - start);
      }
    };
    pool.on('acquire', acquire);
    pool.on('release', release);
    const db =
      options.connectionString && URL.canParse(options.connectionString)
        ? new URL(options.connectionString).pathname
        : options.database;
    row = { id: ++serial, db, pool, acquire, release, hold, serviceAt, checkout: counter() };
    byOptions.set(options, row);
    active.add(row);
    return row;
  }
  function forget(row) {
    row.pool.removeListener('acquire', row.acquire);
    row.pool.removeListener('release', row.release);
    byOptions.delete(row.pool.options);
    active.delete(row);
  }
  function connect(...args) {
    const row = identify(this);
    const started = now();
    const record = () => add(row.checkout, now() - started);
    if (typeof args[0] === 'function') {
      const callback = args[0];
      args[0] = function (...result) {
        record();
        return callback.apply(this, result);
      };
      return originalConnect.apply(this, args);
    }
    return originalConnect.apply(this, args).finally(record);
  }
  Pool.prototype.connect = connect;
  return {
    snapshot() {
      const at = now();
      const pools = [];
      const counts = {};
      for (const row of active) {
        const { id, db, pool } = row;
        if (pool.ended) {
          forget(row);
          continue;
        }
        const physical = pool.totalCount;
        pools.push({
          id,
          db,
          max: pool.options.max,
          physical,
          leased: physical - pool.idleCount,
          waiting: pool.waitingCount,
          holdServiceMs: row.serviceAt(at),
        });
        counts['checkout' + id] = { ...row.checkout };
        counts['hold' + id] = { ...row.hold };
      }
      return { pools, counts };
    },
    stop() {
      if (Pool.prototype.connect === connect) {
        if (originalDescriptor) Object.defineProperty(Pool.prototype, 'connect', originalDescriptor);
        else delete Pool.prototype.connect;
      }
      for (const row of active) forget(row);
    },
  };
}
