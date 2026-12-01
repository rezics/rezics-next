import type { Decorator } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { literaryGrainExample } from '../../features/catalogue/literary-reader/examples';

const client = new QueryClient();

// The example factory widens the population kind to string; every grain example is the global population.
export function grainExample(type?: 'schema:Book' | 'schema:BookSeries' | 'bf:Instance') {
  const population: { kind: 'global' } = { kind: 'global' };
  const example = literaryGrainExample(type);
  return { ...example, context: { ...example.context, population } };
}

export const literaryReaderContext: Decorator = (Story) => (
  <QueryClientProvider client={client}>
    <div className="mx-auto max-w-5xl p-4">
      <Story />
    </div>
  </QueryClientProvider>
);
