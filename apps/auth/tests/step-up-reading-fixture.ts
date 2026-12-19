import { readingStepUpTarget } from '@rezics/auth-contract';

// Use a valid encoded space that URLSearchParams would otherwise rewrite as "+".
const request = new URLSearchParams({
  client_id: 'app-224d88ef-8a7c-4582-bfe7-66a0771bc511',
  redirect_uri: 'https://reader.example.test/callback',
  response_type: 'code',
  scope: 'openid reading_status',
  nonce: 'n'.repeat(32),
  state: 's'.repeat(32),
  code_challenge: 'c'.repeat(43),
  code_challenge_method: 'S256',
  subject_id: '01a1a000-0000-7000-8000-000000000102',
})
  .toString()
  .replace('+', '%20');

export const readingQuery = new URL(readingStepUpTarget(request), 'https://auth.test').search;
export const readingReview = '/connect/authorize?' + request;
export const readingProfile = {
  client_id: 'rezics-auth-reading-preview',
  scope: ['library_entry:read', 'subject:read'],
};
