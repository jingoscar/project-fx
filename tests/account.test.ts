import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The Supabase client's fetch wrapper: diagnostics without bodies or credentials, and the refusal code that lets an
// unexpected sign-out tell "signed in on another iPhone" from a transient failure.
const mocks = vi.hoisted(() => ({ notify: vi.fn(), fetcher: undefined as typeof fetch | undefined }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: (_url: string, _key: string, options: { global: { fetch: typeof fetch } }) => { mocks.fetcher = options.global.fetch; return { auth: {} }; },
}));
vi.mock('expo-secure-store', () => ({}));
vi.mock('expo-apple-authentication', () => ({}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'id' }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('../src/data/storage', () => ({ readPrefix: async () => [], writeAtomic: async () => {} }));
vi.mock('../src/notifications', () => ({ notify: mocks.notify, setExpectedSignOut: async () => true }));
const refresh = 'https://example.supabase.co/auth/v1/token?grant_type=refresh_token';
async function client() {
  const account = await import('../src/services/account');
  account.supabase();
  return { ...account, fetcher: mocks.fetcher! };
}
beforeEach(() => {
  vi.resetModules(); vi.resetAllMocks();
  mocks.notify.mockResolvedValue(true);
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'test-key');
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Supabase fetch wrapper', () => {
  it('recognises a refresh refused because the session was signed out elsewhere, leaving the body for auth-js', async () => {
    const body = JSON.stringify({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status: 400 })));
    const { fetcher, refreshRevoked } = await client();
    const response = await fetcher(refresh, { method: 'POST', body: '{"refresh_token":"secret"}' });
    expect(await response.text()).toBe(body);
    expect(refreshRevoked()).toBe(true);
    const [entry] = mocks.notify.mock.calls.at(-1)!;
    expect(entry).toMatchObject({ title: 'Token refresh request failed', category: 'diagnostic' });
    expect(JSON.stringify(entry)).not.toMatch(/secret|Refresh Token Not Found/);
  });
  it('reads older error bodies, and clears the refusal after a successful refresh', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid Refresh Token: Refresh Token Not Found' }), { status: 400 }));
    vi.stubGlobal('fetch', fetch);
    const { fetcher, refreshRevoked } = await client();
    await fetcher(refresh, { method: 'POST' });
    expect(refreshRevoked()).toBe(true);
    fetch.mockResolvedValueOnce(new Response('{}', { status: 200 }));
    await fetcher(refresh, { method: 'POST' });
    expect(refreshRevoked()).toBe(false);
  });
  it('does not treat a reused or rate-limited refresh token as signed out elsewhere', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error_code: 'refresh_token_already_used' }), { status: 400 })));
    const { fetcher, refreshRevoked } = await client();
    await fetcher(refresh, { method: 'POST' });
    expect(refreshRevoked()).toBe(false);
  });
  it('rethrows network failures with a controlled diagnostic only', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Network request failed: token=secret'); }));
    const { fetcher, refreshRevoked } = await client();
    await expect(fetcher(refresh, { method: 'POST' })).rejects.toThrow('Network request failed');
    expect(refreshRevoked()).toBe(false);
    expect(JSON.stringify(mocks.notify.mock.calls)).not.toContain('secret');
  });
});
