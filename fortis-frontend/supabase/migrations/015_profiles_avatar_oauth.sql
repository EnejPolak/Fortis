-- Optional avatar for OAuth providers (Google picture URL).
-- Name/avatar are filled only when empty — never overwrite customer edits.

alter table public.profiles
  add column if not exists avatar_url text;

comment on column public.profiles.avatar_url is
  'Optional avatar URL from OAuth (e.g. Google). Filled only when empty.';

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta_name text;
  meta_avatar text;
begin
  meta_name := nullif(trim(coalesce(new.raw_user_meta_data->>'full_name', '')), '');
  if meta_name is null then
    meta_name := nullif(trim(coalesce(new.raw_user_meta_data->>'name', '')), '');
  end if;
  if meta_name is null then
    meta_name := nullif(
      trim(
        concat_ws(
          ' ',
          nullif(trim(coalesce(new.raw_user_meta_data->>'given_name', '')), ''),
          nullif(trim(coalesce(new.raw_user_meta_data->>'family_name', '')), '')
        )
      ),
      ''
    );
  end if;

  meta_avatar := nullif(trim(coalesce(new.raw_user_meta_data->>'avatar_url', '')), '');
  if meta_avatar is null then
    meta_avatar := nullif(trim(coalesce(new.raw_user_meta_data->>'picture', '')), '');
  end if;

  insert into public.profiles (id, full_name, avatar_url)
  values (new.id, coalesce(meta_name, ''), meta_avatar)
  on conflict (id) do nothing;

  return new;
end;
$$;
