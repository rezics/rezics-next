export function realmBanEpisodeFixture<T extends { accountId: string; at: string }>(
  realmId: string,
  ban: T,
  episode = '0192f3a0-6c1e-7b2a-9d4e-000000019000',
) {
  return {
    ...ban,
    unban: {
      state: 'permitted',
      realmId,
      accountId: ban.accountId,
      episode,
      observedAt: ban.at,
      membershipRestored: false,
    } as const,
  };
}
