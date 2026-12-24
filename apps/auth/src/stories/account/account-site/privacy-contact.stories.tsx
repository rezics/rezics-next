import { AuthShell } from '../../../frame';
import { PrivacyContactContent } from '../../../routes/privacy-contact';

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
      <AuthShell>
        <PrivacyContactContent contact={contact} />
      </AuthShell>
    ),
  };
}
export const PublicPreview = example(null);
export const Email = example('mailto:privacy@example.test');
export const Website = example('https://privacy.example.test/requests/personal-account-data-access-and-retention');
