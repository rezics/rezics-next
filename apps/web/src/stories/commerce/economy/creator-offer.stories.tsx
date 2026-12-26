import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { ShopSubmissions } from '../../../economy/asset-shop-submissions';
import { EconomyFrame } from '../../../economy/frame';
import { getLocale } from '../../../paraglide/runtime.js';

function CreatorOffer() {
  const [client] = useState(() => new QueryClient());
  const locale = getLocale();
  return (
    <QueryClientProvider client={client}>
      <div className="mx-auto max-w-4xl p-4">
        <EconomyFrame current="wallet" locale={locale}>
          <ShopSubmissions
            locale={locale}
            subject="0a300000-0000-7000-8000-000000000001"
            admission={{
              browse: false,
              sales: true,
              buy: false,
              decide: false,
              listing: false,
              credit: false,
              file: false,
              submissions: true,
              publish: true,
              subscriptions: false,
              subscribe: false,
              benefit: false,
            }}
            request={async (request) => {
              if (request.kind === 'submissions')
                return { kind: 'submissions', page: { submissions: [], next: null, currency: null } };
              if (request.kind === 'page' && request.seller)
                return {
                  kind: 'page',
                  page: {
                    assetId: 'TEST-CREDIT',
                    scale: 2,
                    feeBps: 250,
                    offers: [],
                    orders: [],
                    next: null,
                  },
                };
              return { kind: 'unavailable' };
            }}
          />
        </EconomyFrame>
      </div>
    </QueryClientProvider>
  );
}
const meta = {
  title: 'Commerce/Economy/Creator offer',
  id: 'pages-economy-creator-offer',
  component: CreatorOffer,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Prepare a creator offer and review prices and creator shares. This fixture ends before file upload.',
      },
    },
  },
} satisfies Meta<typeof CreatorOffer>;
export default meta;
export const Draft: StoryObj<typeof meta> = {};
