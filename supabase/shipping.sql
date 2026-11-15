-- Run after schema.sql and admin.sql. Existing orders are unchanged.
create table if not exists public.shipping_settings (
  id text primary key default 'default' check (id = 'default'),
  default_fee numeric(12,2) not null default 250 check (default_fee >= 0 and default_fee <= 9999999),
  allow_other_cities boolean not null default true
);
create table if not exists public.shipping_rates (
  city text primary key check (city = trim(city) and char_length(city) between 2 and 80),
  fee numeric(12,2) not null check (fee >= 0 and fee <= 9999999),
  supported boolean not null default true
);
create unique index if not exists shipping_rates_city_normalized on public.shipping_rates (lower(regexp_replace(trim(city), '\s+', ' ', 'g')));
insert into public.shipping_settings (id) values ('default') on conflict do nothing;
alter table public.shipping_settings enable row level security;
alter table public.shipping_rates enable row level security;
grant select on public.shipping_settings, public.shipping_rates to anon, authenticated, service_role;
drop policy if exists "public shipping settings" on public.shipping_settings;
create policy "public shipping settings" on public.shipping_settings for select using (true);
drop policy if exists "public shipping rates" on public.shipping_rates;
create policy "public shipping rates" on public.shipping_rates for select using (true);

-- One transaction replaces all settings; only existing admins can call it.
create or replace function public.admin_save_shipping(p_default_fee numeric, p_allow_other_cities boolean, p_cities jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if p_default_fee is null or p_default_fee < 0 or p_default_fee > 9999999 or p_default_fee <> round(p_default_fee, 2)
    or p_allow_other_cities is null or jsonb_typeof(p_cities) is distinct from 'array' then
    raise exception 'Invalid shipping settings';
  end if;
  if jsonb_array_length(p_cities) > 500 then raise exception 'Too many cities'; end if;
  -- Serialize concurrent saves, including removal and insertion of city rates.
  perform 1 from public.shipping_settings where id = 'default' for update;
  if exists (select 1 from jsonb_array_elements(p_cities) r where
    jsonb_typeof(r->'city') is distinct from 'string' or
    char_length(trim(r->>'city')) not between 2 and 80 or
    (r->>'city') !~ '^[[:alpha:][:space:].''-]+$' or
    jsonb_typeof(r->'supported') is distinct from 'boolean' or
    jsonb_typeof(r->'fee') is distinct from 'number' or
    (r->>'fee')::numeric < 0 or (r->>'fee')::numeric > 9999999 or
    (r->>'fee')::numeric <> round((r->>'fee')::numeric, 2)
  ) then raise exception 'Invalid city shipping rate'; end if;
  update public.shipping_settings set default_fee = p_default_fee, allow_other_cities = p_allow_other_cities where id = 'default';
  -- Delete only removed cities. Supabase safe-update mode requires a WHERE clause.
  delete from public.shipping_rates
    where city not in (
      select regexp_replace(trim(r->>'city'), '\s+', ' ', 'g')
      from jsonb_array_elements(p_cities) r
    );
  insert into public.shipping_rates (city, fee, supported)
    select regexp_replace(trim(r->>'city'), '\s+', ' ', 'g'), (r->>'fee')::numeric, (r->>'supported')::boolean from jsonb_array_elements(p_cities) r where true
    on conflict (city) do update set fee = excluded.fee, supported = excluded.supported;
end; $$;
revoke all on function public.admin_save_shipping(numeric, boolean, jsonb) from public, anon;
grant execute on function public.admin_save_shipping(numeric, boolean, jsonb) to authenticated;

create or replace function public.get_shipping_settings()
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('defaultFee', s.default_fee, 'allowOtherCities', s.allow_other_cities,
    'cities', coalesce((select jsonb_agg(jsonb_build_object('city', city, 'fee', fee, 'supported', supported) order by city) from public.shipping_rates), '[]'::jsonb))
  from public.shipping_settings s where s.id = 'default';
$$;
revoke all on function public.get_shipping_settings() from public;
grant execute on function public.get_shipping_settings() to anon, authenticated, service_role;
