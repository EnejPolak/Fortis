import type { User } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";

function metaName(user: User): string {
  const meta = user.user_metadata ?? {};
  const full =
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (typeof meta.name === "string" && meta.name.trim()) ||
    "";
  if (full) return full;
  const given = typeof meta.given_name === "string" ? meta.given_name.trim() : "";
  const family =
    typeof meta.family_name === "string" ? meta.family_name.trim() : "";
  return [given, family].filter(Boolean).join(" ").trim();
}

function metaAvatar(user: User): string {
  const meta = user.user_metadata ?? {};
  if (typeof meta.avatar_url === "string" && meta.avatar_url.trim()) {
    return meta.avatar_url.trim();
  }
  if (typeof meta.picture === "string" && meta.picture.trim()) {
    return meta.picture.trim();
  }
  return "";
}

/**
 * Fill empty profile name/avatar from OAuth metadata.
 * Never overwrites customer-edited non-empty fields.
 * Does not touch phone, addresses, or is_admin.
 */
export async function fillProfileFromOAuthMetadata(
  supabase: SupabaseClient,
  user: User
): Promise<void> {
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("full_name, avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    console.error("profile oauth fill select", error.message);
    return;
  }

  const name = metaName(user);
  const avatar = metaAvatar(user);
  const updates: Record<string, string> = {};

  if (name && !(profile?.full_name && String(profile.full_name).trim())) {
    updates.full_name = name;
  }
  if (avatar && !(profile?.avatar_url && String(profile.avatar_url).trim())) {
    updates.avatar_url = avatar;
  }

  if (Object.keys(updates).length === 0) return;

  const { error: upErr } = await supabase
    .from("profiles")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", user.id);

  if (upErr) {
    console.error("profile oauth fill update", upErr.message);
  }
}
