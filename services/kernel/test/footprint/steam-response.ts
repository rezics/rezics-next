export function steamResponse(request: (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>): typeof fetch {
  return Object.assign(request, {
    preconnect() {
      throw new Error('Steam fixtures must not open network connections');
    },
  });
}
