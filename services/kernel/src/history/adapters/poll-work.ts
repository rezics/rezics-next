/** Keep the native drain cadence while work advances. A quiet or failed poll checks again within 250ms. */
export function pollHistoryWork(advance: () => Promise<boolean>, failure: string) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void>;
  const tick = () => {
    running = advance()
      .catch(() => {
        console.error(failure);
        return false;
      })
      .then((active) => {
        if (!stopped) timer = setTimeout(tick, active ? 25 : 250);
      });
  };
  tick();
  return {
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      await running;
    },
  };
}
