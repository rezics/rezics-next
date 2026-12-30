import { AppJourney } from '../connected-applications/app-journey';
import { exampleAddress, PrivacyContactExample } from './privacy-contact-example';

export default {
  title: 'Account/Account Site/Privacy Contact',
  id: 'account-site-privacy-contact',
  parameters: {
    docs: { description: { component: 'Public contact destinations use reserved example addresses.' } },
  },
};

function example(contact: string | null) {
  return {
    render: () => (
      <AppJourney start="/privacy-contact" scenario="signedOut">
        <PrivacyContactExample contact={contact} />
      </AppJourney>
    ),
  };
}
export const PublicPreview = example(null);
export const Email = example(exampleAddress);
export const Website = example('https://privacy.example.test/requests/personal-account-data-access-and-retention');
