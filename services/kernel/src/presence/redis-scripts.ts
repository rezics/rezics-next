import { createHash } from 'node:crypto';
import type { RedisClient } from 'bun';
import { actorLifetimeMs } from './redis-bounds.ts';

// Use the server clock for every score, read boundary and expiry. Pass every accessed key explicitly.
export const presenceTopic = 'rezics:presence:changed';
export const deadlines = 'rezics:presence:due';
export const scopePrefix = 'rezics:presence:scope:';

function script<Result>(source: string) {
  const digest = createHash('sha1').update(source).digest('hex');
  return async (redis: RedisClient, keys: string[], args: (string | number)[] = []): Promise<Result> => {
    const params = [keys.length, ...keys, ...args];
    try {
      return await redis.send('EVALSHA', [digest, ...params]);
    } catch (error) {
      if (!(error instanceof Error && error.message.includes('NOSCRIPT'))) throw error;
      return redis.send('EVAL', [source, ...params]);
    }
  };
}

const clock = `
local parts = redis.call('TIME')
local now = tonumber(parts[1]) * 1000 + math.floor(tonumber(parts[2]) / 1000)
`;

export const readActor = script<[number, string]>(`${clock}
return {now, redis.call('GET', KEYS[1]) or ''}
`);

const expiry = `
local function trim(scope)
  local expired = redis.call('ZRANGEBYSCORE', scope, '-inf', now, 'LIMIT', 0, 32)
  if #expired > 0 then redis.call('ZREM', scope, unpack(expired)) end
  return #expired
end

local function schedule(index, scope)
  local first = redis.call('ZRANGE', scope, 0, 0, 'WITHSCORES')
  if #first == 0 then
    redis.call('ZREM', index, scope)
  else
    redis.call('ZADD', index, first[2], scope)
    redis.call('PEXPIRE', index, ${actorLifetimeMs})
  end
end

local function notify(channel)
  redis.call('PUBLISH', '${presenceTopic}', channel)
end
`;

// The actor record protects the complete client set. Retry if a concurrent tab changed it after the read.
// Published hints contain scope identifiers only, never the writing client or the list of participants.
export const commitActor = script<number>(`${clock}${expiry}
if (redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'PX', ${actorLifetimeMs})
local account = ARGV[3]
for i = 3, #KEYS do
  local scope = KEYS[i]
  local channel = string.sub(scope, ${scopePrefix.length + 1})
  local untilMs = tonumber(ARGV[i + 1])
  local before = redis.call('ZSCORE', scope, account)
  local active = untilMs > now
  if active then
    redis.call('ZADD', scope, untilMs, account)
    redis.call('PEXPIRE', scope, ${actorLifetimeMs})
  else
    redis.call('ZREM', scope, account)
  end
  if string.match(channel, '^realm:') or string.match(channel, '^view:') then
    trim(scope)
  else
    schedule(KEYS[2], scope)
    if (active and (not before or tonumber(before) <= now)) or (not active and before) then
      notify(channel)
    end
  end
end
return 1
`);

export const readScopes = script<[number, string[]][]>(`${clock}
local live = '(' .. now
local results = {}
for i, scope in ipairs(KEYS) do
  local count = redis.call('ZCOUNT', scope, live, '+inf')
  local ids = {}
  if ARGV[i] == 'sample' and count > 0 then
    ids = redis.call('ZREVRANGEBYSCORE', scope, '+inf', live, 'LIMIT', 0, 8)
  end
  results[i] = {count, ids}
end
return results
`);

export const dueScopes = script<string[]>(`${clock}
return redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', now, 'LIMIT', 0, 48)
`);

// Multiple API listeners may pick the same due key. Only the one that actually removes members wakes readers.
export const expireScopes = script<number>(`${clock}${expiry}
for i = 2, #KEYS do
  local scope = KEYS[i]
  if trim(scope) > 0 then notify(string.sub(scope, ${scopePrefix.length + 1})) end
  schedule(KEYS[1], scope)
end
return #KEYS - 1
`);

// Keep this transient budget out of persistent mutation ledgers. Refused attempts never extend the window.
export const spendBudget = script<number>(`
local spent = tonumber(redis.call('GET', KEYS[1]) or '0')
if spent >= tonumber(ARGV[1]) then
  return math.max(1, math.ceil(redis.call('PTTL', KEYS[1]) / 1000))
end
redis.call('INCR', KEYS[1])
if spent == 0 then redis.call('PEXPIRE', KEYS[1], ARGV[2]) end
return 0
`);

// A private, single-recipient lease. Comparing the entire record prevents a delayed action
// from cancelling or revealing a replacement. A terminal status never extends its lifetime.
export const changeInvitation = script<[string, number]>(`
local raw = redis.call('GET', KEYS[1]) or ''
if ARGV[1] == 'change' then
  if raw ~= ARGV[2] then return {'',0} end
  if ARGV[3] == 'offer' then
    redis.call('SET',KEYS[1],ARGV[4],'PX',300000)
  else
    if raw == '' then return {'',0} end
    redis.call('SET',KEYS[1],ARGV[4],'KEEPTTL')
  end
  raw = ARGV[4]
end
return {raw,redis.call('PTTL',KEYS[1])}
`);
