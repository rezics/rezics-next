import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/library/opds')({
  staticData: { publicCache: false },
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { personalOpdsDirectory } = await import('../../library/opds-directory.server');
        return personalOpdsDirectory(request);
      },
    },
  },
});
