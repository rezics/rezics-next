import { storybookTests } from '../web/scripts/storybook-tests.ts';
import { accountAliases } from './.storybook/aliases.ts';

export default storybookTests(new URL('./.storybook', import.meta.url), accountAliases);
