export const developmentKernelTransport = import.meta.env.DEV
  ? {
      origin: 'http://kernel.local',
      fetch: (async (input, init) => {
        const { createFakeKernelFetch } = await import('./fake.ts');
        const { default: fixtures } = await import('./fixtures.json');
        return createFakeKernelFetch(fixtures as unknown as Parameters<typeof createFakeKernelFetch>[0])(input, init);
      }) as typeof fetch,
    }
  : undefined;
