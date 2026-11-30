export declare function createSteamPlaytimeLookup(key: string, fetcher?: typeof fetch): (input: {
    steamId: string;
    appId: string;
}, deadline: number, signal: AbortSignal) => Promise<number>;
export type SteamPlaytimeLookup = ReturnType<typeof createSteamPlaytimeLookup>;
