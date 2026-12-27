-- =====================================================================
-- DIVA SKATE: daftar WAKTU TERBAIK untuk 500 M dan 1000 M (main sendiri).
-- Rekor 200 M lama TIDAK diubah/dihapus (tetap di tabel lamanya).
-- Jalankan SEKALI di Supabase: Dashboard > SQL Editor > New query > Run.
-- Aman dijalankan ulang.
-- =====================================================================

create table if not exists public.skate_times (
  race        text        not null,
  name        text        not null,
  time        numeric     not null,
  created_at  timestamptz not null default now(),
  primary key (race, name)
);
alter table public.skate_times enable row level security;

-- Simpan waktu (hanya disimpan bila lebih cepat dari waktu terbaik pemain itu).
create or replace function public.skate_time_submit(p_race text, p_name text, p_time numeric)
returns json language plpgsql security definer set search_path = public as $$
declare mn numeric;
begin
  if p_race not in ('tt500', 'tt1000', 'ds200', 'dtt200') then
    return json_build_object('ok', false, 'err', 'race');
  end if;
  mn := case p_race when 'tt1000' then 45 when 'tt500' then 22 else 8 end; -- di bawah waktu tercepat yang mungkin di game (27 Des 2026)
  if p_time is null or p_time < mn or p_time > 3600 or coalesce(btrim(p_name), '') = '' then
    return json_build_object('ok', false, 'err', 'time');
  end if;
  insert into public.skate_times (race, name, time) values (p_race, left(btrim(p_name), 16), round(p_time, 3))
  on conflict (race, name) do update set time = excluded.time, created_at = now()
    where excluded.time < public.skate_times.time;
  return json_build_object('ok', true);
end $$;

-- Top 10 per mata lomba.
create or replace function public.skate_time_top(p_race text)
returns json language sql security definer set search_path = public as $$
  select json_build_object('ok', true, 'rows', coalesce(json_agg(t), '[]'::json))
  from (select name, time from public.skate_times where race = p_race order by time asc limit 10) t;
$$;

grant execute on function public.skate_time_submit(text, text, numeric) to anon, authenticated;
grant execute on function public.skate_time_top(text) to anon, authenticated;

-- Sejak v2.13 game memakai fungsi di bawah ini: waktu hanya diterima dari akun yang sedang login.
-- Perlu tabel skate_accounts (akun) dan skate_best (rekor 200 m).
-- Kirim waktu terbaik: hanya diterima dari akun yang sedang login (token sesi diperiksa).
create or replace function public.skate_time_send(p_race text, p_name text, p_token text, p_time numeric)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare nm text; mn numeric; t numeric;
begin
  if p_race is null or p_race not in ('tt500','tt1000','ds200','dtt200') then
    return jsonb_build_object('ok', false, 'err', 'race');
  end if;
  select a.name into nm from public.skate_accounts a
   where a.name_key = lower(btrim(coalesce(p_name,''))) and p_token = any(a.tokens);
  if not found then return jsonb_build_object('ok', false, 'err', 'session'); end if;
  mn := case p_race when 'tt1000' then 45 when 'tt500' then 22 else 5 end;
  if p_time is null or p_time < mn or p_time > 3600 then
    return jsonb_build_object('ok', false, 'err', 'time');
  end if;
  nm := left(btrim(nm), 16); t := round(p_time, 3);
  if p_race in ('ds200','dtt200') then
    insert into public.skate_best as b (race, name, time_s, updated_at) values (p_race, nm, t, now())
      on conflict (race, name) do update set time_s = excluded.time_s, updated_at = now()
      where excluded.time_s < b.time_s;
  else
    insert into public.skate_times as s (race, name, time) values (p_race, nm, t)
      on conflict (race, name) do update set time = excluded.time, created_at = now()
      where excluded.time < s.time;
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.skate_time_send(text, text, text, numeric) from public;
grant execute on function public.skate_time_send(text, text, text, numeric) to anon, authenticated;
