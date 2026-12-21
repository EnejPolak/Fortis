/** Detect a Supabase Auth session cookie without calling getUser(). */
export function hasSupabaseAuthCookie(
  cookies: Array<{ name: string }>
): boolean {
  return cookies.some(
    (cookie) =>
      cookie.name.startsWith("sb-") && cookie.name.includes("-auth-token")
  );
}
