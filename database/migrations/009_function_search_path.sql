-- 009: Pin the search_path of the updated_at trigger function.
-- Supabase security advisor 0011: a function without a fixed search_path can be
-- made to resolve objects from a schema an attacker controls.
create or replace function public.update_updated_at_column()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
