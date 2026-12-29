import { createBrowserVideoClient } from '@rezics/client/video';
import { sessionCsrfToken } from '../reader/lifetime/index';

export { VideoClientError } from '@rezics/client/video';
export const videoClient = createBrowserVideoClient(sessionCsrfToken);
