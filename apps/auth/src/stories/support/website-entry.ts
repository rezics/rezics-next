export const storyWebsite = {
  websiteOrigin: 'https://website.recovery-story.invalid',
  assign: () => {
    throw new Error('Unexpected Website navigation');
  },
};

export const websiteQuery =
  '?' +
  new URLSearchParams({
    client_id: 'rezics-website',
    response_type: 'code',
    redirect_uri: storyWebsite.websiteOrigin + '/auth/callback',
    scope: 'openid offline_access',
    resource: 'https://api.example.invalid',
    state: 's'.repeat(43),
    nonce: 'n'.repeat(43),
    code_challenge: 'c'.repeat(43),
    code_challenge_method: 'S256',
  });
