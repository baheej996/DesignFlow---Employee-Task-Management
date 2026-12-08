export function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    "";

  const isPlaceholder =
    !url ||
    !key ||
    url.includes("your-project-ref") ||
    key.includes("your_key_here") ||
    key.includes("your_legacy_anon_key");

  return {
    url,
    key,
    isConfigured: !isPlaceholder,
  };
}
