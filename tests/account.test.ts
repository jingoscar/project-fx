import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  signInAsync: vi.fn(),
  signInWithIdToken: vi.fn(),
  importGuest: vi.fn(),
}));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { signInWithIdToken: mocks.signInWithIdToken } }),
}));
vi.mock('expo-secure-store', () => ({}));
vi.mock('expo-apple-authentication', () => ({
  signInAsync: mocks.signInAsync, AppleAuthenticationScope: { EMAIL: 0 },
}));
vi.mock('expo-crypto', () => ({
  randomUUID: () => 'nonce', digestStringAsync: async () => 'hashed-nonce', CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('../src/data/repository', () => ({ importGuest: mocks.importGuest }));
vi.mock('../src/data/storage', () => ({}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'test-publishable-key');
  mocks.signInAsync.mockResolvedValue({ identityToken: 'test-token' });
  mocks.signInWithIdToken.mockResolvedValue({ data: { user: { id: 'alice' } }, error: null });
});

describe('Apple sign-in guest merge', () => {
  it('waits for automatic guest import before completing sign-in', async () => {
    const { signIn } = await import('../src/services/account');
    let finishImport!: () => void;
    mocks.importGuest.mockImplementation(() => new Promise<void>(resolve => { finishImport = resolve; }));
    const completed = vi.fn();
    const pending = signIn().then(completed);
    await vi.waitFor(() => expect(mocks.importGuest).toHaveBeenCalledWith('alice'));
    expect(completed).not.toHaveBeenCalled();
    finishImport();
    await pending;
    expect(completed).toHaveBeenCalledWith('alice');
  });
  it('does not import when authentication fails', async () => {
    const { signIn } = await import('../src/services/account');
    const error = new Error('Authentication failed');
    mocks.signInWithIdToken.mockResolvedValue({ data: { user: null }, error });
    await expect(signIn()).rejects.toThrow(error);
    expect(mocks.importGuest).not.toHaveBeenCalled();
  });
  it('surfaces import failures instead of reporting successful completion', async () => {
    const { signIn } = await import('../src/services/account');
    mocks.importGuest.mockRejectedValue(new Error('Storage unavailable'));
    await expect(signIn()).rejects.toThrow('Storage unavailable');
  });
});
