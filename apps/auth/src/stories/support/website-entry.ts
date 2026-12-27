export const storyWebsiteOrigin = 'https://website.recovery-story.invalid';
export const storyProductOrigin = 'https://notes.recovery-story.invalid';
export const storyWebsite = {
  websiteOrigins: [storyWebsiteOrigin, storyProductOrigin].join(','),
  assign: () => {
    throw new Error('Unexpected Website navigation');
  },
};

export const websiteQuery =
  '?' +
  new URLSearchParams({
    client_id: 'rezics-website',
    response_type: 'code',
    redirect_uri: storyProductOrigin + '/auth/callback',
    scope: 'openid offline_access',
    resource: 'https://api.example.invalid',
    state: 's'.repeat(43),
    nonce: 'n'.repeat(43),
    code_challenge: 'c'.repeat(43),
    code_challenge_method: 'S256',
  });
