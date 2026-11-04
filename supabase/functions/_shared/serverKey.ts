// Projects expose the server key under the legacy name or the newer named-key variables.
export function serverKey() {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY');
  if (legacy) return legacy;
  try {
    const named = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
    return named.default ?? Object.values(named)[0];
  } catch { return undefined; }
}
