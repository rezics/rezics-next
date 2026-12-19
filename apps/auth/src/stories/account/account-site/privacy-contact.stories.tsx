import { AuthShell } from '../../../frame';
import { PrivacyContactContent } from '../../../routes/privacy-contact';

export default {
  title: 'Account/Account Site/Privacy Contact',
  id: 'account-site-privacy-contact',
  parameters: {
    docs: { description: { component: 'The public Auth page when the preview has no configured contact address.' } },
  },
};

export const PublicPreview = {
  render: () => (
    <AuthShell>
      <PrivacyContactContent contact={null} />
    </AuthShell>
  ),
};
