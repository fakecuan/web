-- Batas versi game untuk RANKED dan MAIN ONLINE (27 Des 2026)
--
-- CARA MENAIKKAN BATAS, setiap kali versi baru racer/index.html tayang:
--   1. Tayangkan versi baru di GitHub Pages DAN di artifak utama, tunggu Pages selesai, lalu tunggu 10 menit
--      (salinan lama di jaringan GitHub bertahan sampai 10 menit).
--   2. Jalankan:  select skate_priv.online_set_min('2.xx');   -- isi dengan GAME_VER yang baru tayang
--   Jangan isi dengan versi yang belum tayang: semua pemain akan tertolak.
-- Kalau versi baru mengubah aturan balapan online (lintasan, hitung mundur, isi pesan antar pemain), naikkan juga NET_MIN di racer/index.html
--   ke nomor versi itu. Dengan begitu versi lama dan baru tidak pernah bertemu, juga selama batas di server belum dinaikkan.
-- MEMATIKAN BATAS:  select skate_priv.online_set_min('0');
-- MELIHAT BATAS:    select * from skate_priv.online_ver;
-- Jangan hapus skate_online_check dan skate_rank_queue_ver selama game dengan layar WAJIB UPDATE masih tayang.
--
-- Balapan yang sudah berjalan tidak terpengaruh: hasil RANKED (skate_rank_finish) tidak memeriksa versi, dan
-- room yang sedang dipakai tetap hidup sampai balapannya selesai.

create table if not exists skate_priv.online_ver(
  id boolean primary key default true check(id), min_ver text not null default '0', updated_at timestamptz not null default now());
alter table skate_priv.online_ver enable row level security;
revoke all on skate_priv.online_ver from public, anon, authenticated;
insert into skate_priv.online_ver(id, min_ver) values(true, '0') on conflict (id) do nothing;

-- '2.16' menjadi {2,16}, supaya 2.9 lebih lama dari 2.16. Isi yang bukan nomor versi dianggap paling lama.
create or replace function skate_priv.ver_arr(v text) returns int[] language sql immutable set search_path to 'pg_catalog' as $$
  select case when v ~ '^[0-9]{1,5}([.][0-9]{1,5}){0,3}$' then string_to_array(v, '.')::int[] else array[0] end $$;

create or replace function skate_priv.online_min() returns text language sql stable security definer set search_path to 'pg_catalog' as $$
  select coalesce((select min_ver from skate_priv.online_ver where id), '0') $$;

create or replace function skate_priv.online_ok(v text) returns boolean language sql stable security definer set search_path to 'pg_catalog' as $$
  select skate_priv.ver_arr(v) >= skate_priv.ver_arr(skate_priv.online_min()) $$;

create or replace function skate_priv.online_set_min(v text) returns text language plpgsql security definer set search_path to 'pg_catalog' as $$
begin
  if v is null or v !~ '^[0-9]{1,5}([.][0-9]{1,5}){0,3}$' then raise exception 'Nomor versi salah: %. Contoh yang benar: 2.17', v; end if;
  perform pg_advisory_xact_lock(771201); -- sama dengan antrean RANKED
  update skate_priv.online_ver set min_ver = v, updated_at = now() where id;
  delete from public.skate_rank_queue where true; -- yang masih memakai versi baru masuk antrean lagi sendiri dalam 1,5 detik
  return 'Batas versi sekarang ' || v;
end $$;
revoke all on function skate_priv.ver_arr(text), skate_priv.online_min(), skate_priv.online_ok(text), skate_priv.online_set_min(text) from public, anon, authenticated;

-- Ditanya game sebelum masuk lapangan atau room. "room" ikut dipakai di nama kanal, jadi versi yang berbeda batasnya tidak bertemu.
create or replace function public.skate_online_check(p_ver text) returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare m text := skate_priv.online_min();
begin
  if not skate_priv.online_ok(p_ver) then return jsonb_build_object('ok', false, 'err', 'update', 'min', m); end if;
  return jsonb_build_object('ok', true, 'min', m, 'room', 'v' || replace(m, '.', '-'));
end $$;
revoke all on function public.skate_online_check(text) from public;
grant execute on function public.skate_online_check(text) to anon, authenticated;

-- Antrean RANKED dengan versi. Isinya sama dengan skate_rank_queue_poll di supabase-rank.sql, ditambah batas versi.
create or replace function public.skate_rank_queue_ver(p_name text, p_token text, p_new boolean, p_ver text) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare k text:=skate_priv.rank_auth(p_name,p_token); a jsonb; nm text; tr int; q record; ks text[]; cd text; pj jsonb; w numeric; av int;
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 perform pg_advisory_xact_lock(771201);
 perform skate_priv.rank_settle(k);
 if not skate_priv.online_ok(p_ver) then
  delete from public.skate_rank_queue where name_key=k;
  a:=skate_priv.rank_active(k); -- lawan sudah terlanjur ditemukan sebelum batas naik: balapan itu tetap boleh diselesaikan
  if a is not null then return jsonb_build_object('ok',true,'match',a); end if;
  return jsonb_build_object('ok',false,'err','update','min',skate_priv.online_min());
 end if;
 if p_new then update public.skate_rank_entry e set st='left',delta=0 from public.skate_rank_match m where m.code=e.code and m.solo and e.name_key=k and e.st='open'; end if;
 a:=skate_priv.rank_active(k);
 if a is not null then delete from public.skate_rank_queue where name_key=k; return jsonb_build_object('ok',true,'match',a); end if;
 select name into nm from public.skate_accounts where name_key=k;
 select coalesce((select tier from public.skate_rank where name_key=k),0) into tr;
 insert into public.skate_rank_queue as z(name_key,name,tier) values(k,nm,tr)
  on conflict(name_key) do update set name=excluded.name,tier=excluded.tier,seen=now(),since=case when p_new or z.seen<now()-interval '7 seconds' then now() else z.since end;
 delete from public.skate_rank_queue where seen<now()-interval '7 seconds';
 -- yang paling lama menunggu didahulukan
 for q in select *,extract(epoch from now()-since) wt from public.skate_rank_queue order by since loop
  if not exists(select 1 from public.skate_rank_queue where name_key=q.name_key) then continue; end if;
  select array_agg(name_key) into ks from (select name_key from public.skate_rank_queue c
   where c.name_key=q.name_key or abs(c.tier-q.tier)<=(case when q.wt>=10 then 1 else 0 end)
   order by (c.name_key=q.name_key) desc,abs(c.tier-q.tier),c.since limit 6) z;
  if cardinality(ks)=6 or q.wt>=20 then
   cd:=substr(md5(random()::text||clock_timestamp()::text),1,12);
   select jsonb_agg(jsonb_build_object('n',c.name,'t',c.tier) order by c.since),round(avg(c.tier)) into pj,av from public.skate_rank_queue c where c.name_key=any(ks);
   insert into public.skate_rank_match(code,tier,solo,players) values(cd,av,cardinality(ks)=1,pj);
   insert into public.skate_rank_entry(code,name_key) select cd,unnest(ks);
   delete from public.skate_rank_queue where name_key=any(ks);
  end if;
 end loop;
 a:=skate_priv.rank_active(k);
 if a is not null then return jsonb_build_object('ok',true,'match',a); end if;
 select extract(epoch from now()-since) into w from public.skate_rank_queue where name_key=k;
 return jsonb_build_object('ok',true,'wait',round(w),'found',(select count(*) from public.skate_rank_queue c where abs(c.tier-tr)<=(case when w>=10 then 1 else 0 end)));
end $$;
revoke all on function public.skate_rank_queue_ver(text,text,boolean,text) from public;
grant execute on function public.skate_rank_queue_ver(text,text,boolean,text) to anon, authenticated;

-- Pintu antrean lama (game sebelum ada layar WAJIB UPDATE, tidak mengirim versi): dihitung sebagai versi paling lama.
create or replace function public.skate_rank_queue_poll(p_name text, p_token text, p_new boolean default false) returns jsonb language sql security definer set search_path to 'public' as $$
 select public.skate_rank_queue_ver(p_name, p_token, p_new, '0') $$;
