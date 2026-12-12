import { StartClient } from '@tanstack/react-start/client';
import { hydrateRoot } from 'react-dom/client';
if (/\/changes\/?$/u.test(location.pathname)) performance.mark('w2-client');
hydrateRoot(document, <StartClient />);
