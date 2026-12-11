import { AuthShell } from '../../../frame';
import { PrivacyContactContent } from '../../../routes/privacy-contact';
import { authLocale, reviewParameters } from '../../support/auth-story';

export default {
  title: 'Account/Account Site/Privacy Contact',
  id: 'account-site-privacy-contact',
  parameters: {
    ...reviewParameters,
    docs: { description: { component: 'The public Auth page when the preview has no configured contact address.' } },
  },
  decorators: [authLocale],
};

export const PublicPreview = {
  render: () => (
    <AuthShell>
      <PrivacyContactContent contact={null} />
    </AuthShell>
  ),
};
