import { createClient } from 'npm:@supabase/supabase-js@2';
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from 'npm:jose@6';

const appleKeys = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));
// Projects expose the server key under the legacy name or the newer named-key variables.
function serverKey() {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY');
  if (legacy) return legacy;
  try {
    const named = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
    return named.default ?? Object.values(named)[0];
  } catch { return undefined; }
}
Deno.serve(async request => {
  try {
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    const token = request.headers.get('Authorization')?.replace(/^Bearer /, '');
    if (!token) return new Response('Unauthorized', { status: 401 });
    const url = Deno.env.get('SUPABASE_URL');
    const adminKey = serverKey();
    if (!url || !adminKey) return Response.json({ error: 'not_configured' }, { status: 503 });
    const admin = createClient(url, adminKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return new Response('Unauthorized', { status: 401 });
    const clientID = Deno.env.get('APPLE_CLIENT_ID');
    const keyID = Deno.env.get('APPLE_KEY_ID');
    const teamID = Deno.env.get('APPLE_TEAM_ID');
    const key = Deno.env.get('APPLE_PRIVATE_KEY');
    // Checked only after authentication so anonymous callers learn nothing about the configuration.
    if (!clientID || !keyID || !teamID || !key) return Response.json({ error: 'not_configured' }, { status: 503 });
    const { code, identityToken } = await request.json();
    if (typeof code !== 'string' || typeof identityToken !== 'string') return new Response('Reauthenticate with Apple', { status: 400 });
    const verified = await jwtVerify(identityToken, appleKeys, { audience: clientID, issuer: 'https://appleid.apple.com' });
    const appleIdentity = data.user.identities?.find(identity => identity.provider === 'apple');
    if (!verified.payload.sub || appleIdentity?.identity_data?.sub !== verified.payload.sub) return new Response('Apple account does not match', { status: 403 });
    const privateKey = await importPKCS8(key.replaceAll('\\n', '\n'), 'ES256');
    const secret = await new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: keyID })
      .setIssuer(teamID).setSubject(clientID).setAudience('https://appleid.apple.com').setIssuedAt().setExpirationTime('5m').sign(privateKey);
    const exchange = await fetch('https://appleid.apple.com/auth/token', { method: 'POST',
      body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: clientID, client_secret: secret }) });
    if (!exchange.ok) throw new Error('Apple reauthentication failed. Please retry.');
    const credentials = await exchange.json();
    const appleToken = credentials.refresh_token ?? credentials.access_token;
    if (typeof appleToken !== 'string') throw new Error('Apple did not return a revocable token.');
    const revoke = await fetch('https://appleid.apple.com/auth/revoke', { method: 'POST',
      body: new URLSearchParams({ token: appleToken, client_id: clientID, client_secret: secret, token_type_hint: credentials.refresh_token ? 'refresh_token' : 'access_token' }) });
    if (!revoke.ok) throw new Error('Apple could not revoke access. Retry deletion.');
    const deletion = await admin.auth.admin.deleteUser(data.user.id);
    if (deletion.error) throw new Error('Account deletion failed. Please retry.');
    return Response.json({ deleted: true });
  } catch (error) {
    // Never log the request, identity tokens, Apple codes or ledger contents.
    return Response.json({ error: error instanceof Error ? error.message : 'Deletion failed.' }, { status: 500 });
  }
});
