-- NOTIFIKASI REKOR BARU DAN PENGUMUMAN ADMIN untuk Diva Skate. Aman dijalankan ulang. Mundur: supabase-notifikasi-mundur.sql
-- Tidak perlu APK baru: aplikasi menampilkan setiap baris baru dari skate_notifications_list (dicek HP kira-kira tiap 15 menit).
-- Fungsi lama yang berubah hanya skate_notifications_list. skate_time_send TIDAK disentuh: posisi pertama dibandingkan oleh jadwal 15 menitan.
--
-- ATURAN
-- Jam tenang: rekor dan pengumuman hanya keluar 07.00-20.00 WIB (= 09.00-22.00 WIT). HP yang mengecek di luar jam itu baru mendapatkannya paginya.
-- Rekor: hanya kalau posisi pertama BERPINDAH pemain dan sudah bertahan 30 menit. Memecahkan rekor sendiri berkali-kali = tidak ada notifikasi.
-- Ke semua pemain (yang aktif 30 hari terakhir): satu notifikasi gabungan, jeda 8 jam, jadi paling banyak 2 sehari.
-- Ke pemain yang tergeser: satu per daftar per 24 jam, paling banyak 2 sehari. Pemegang rekor baru sendiri tidak dikirimi.
-- Blokir: nama pemain tidak pernah muncul di notifikasi orang yang memblokir atau diblokirnya. Pemain yang sedang dibisukan tidak diumumkan.
-- Pengumuman: hanya akun fakecuan, paling banyak 3 per 24 jam ke HP pemain.
-- Kedaluwarsa: rekor 2 hari, pengumuman 7 hari. Barisnya dihapus setelah 30 hari.

alter table public.skate_notifications add column if not exists ref text;
alter table public.skate_notifications drop constraint if exists skate_notifications_kind_check;
alter table public.skate_notifications add constraint skate_notifications_kind_check check(kind = any(array['message','testimonial','follow','report','record','announce']));
create index if not exists skate_notifications_ref_idx on public.skate_notifications(ref) where ref is not null;

create table if not exists skate_priv.notif_conf(
  id boolean primary key default true check(id), record_on boolean not null default true, last_record timestamptz);
insert into skate_priv.notif_conf default values on conflict do nothing;
-- pilihan pemain; tidak ada baris = keduanya menyala
create table if not exists skate_priv.notif_pref(
  name_key text primary key references public.skate_accounts(name_key) on delete cascade on update cascade,
  record boolean not null default true, info boolean not null default true);
-- pemegang posisi pertama yang terakhir diketahui, dan perpindahan yang belum dikabarkan ke semua pemain
create table if not exists skate_priv.rec_state(race text primary key, name_key text not null, t numeric not null);
create table if not exists skate_priv.rec_wait(race text primary key, name_key text not null, old_key text not null, at timestamptz not null);
create table if not exists skate_priv.announces(
  id bigint generated always as identity primary key, title text not null, news_id bigint,
  created_at timestamptz not null default now(), sent integer not null default 0, cancelled_at timestamptz);
do $$ declare t text; begin
 foreach t in array array['notif_conf','notif_pref','rec_state','rec_wait','announces'] loop
  execute format('alter table skate_priv.%I enable row level security',t);
  execute format('revoke all on skate_priv.%I from public, anon, authenticated',t);
 end loop; end $$;

create or replace function skate_priv.notif_awake(at timestamptz) returns boolean language sql immutable set search_path to 'pg_catalog' as $$
 select extract(hour from at at time zone 'Asia/Jakarta') between 7 and 19 $$;

create or replace function skate_priv.rec_fmt(t numeric) returns text language sql immutable set search_path to 'pg_catalog' as $$
 select floor(round(t,2)/60)::int||':'||to_char(mod(round(t,2),60),'FM00.00') $$;

create or replace function skate_priv.rec_label(r text) returns text language sql immutable set search_path to 'pg_catalog' as $$
 select case r when 'tt500' then '500 m solo' when 'tt1000' then '1.000 m solo' when 'ds200' then 'Dobbin Sprint 200 m' when 'dtt200' then 'DTT 200 m' end $$;

-- posisi pertama tiap daftar; waktu sama = yang lebih dulu tetap di atas
create or replace function skate_priv.rec_top() returns table(race text, name_key text, t numeric, at timestamptz) language sql stable security definer set search_path to 'pg_catalog' as $$
 select distinct on (q.race) q.race, q.k, q.t, q.at from (
   select s.race, lower(s.name) k, s.time t, s.created_at at from public.skate_times s where s.race in ('tt500','tt1000')
   union all select b.race, lower(b.name), b.time_s, b.updated_at from public.skate_best b where b.race in ('ds200','dtt200')) q
 order by q.race, q.t, q.at $$;

-- keadaan awal: rekor yang sudah ada saat pemasangan tidak dikabarkan
insert into skate_priv.rec_state(race,name_key,t) select r.race, r.name_key, r.t from skate_priv.rec_top() r on conflict do nothing;

create or replace function skate_priv.notif_tick(p_now timestamptz default now()) returns void language plpgsql security definer set search_path to 'pg_catalog' as $function$
declare c record; s skate_priv.rec_state; cf skate_priv.notif_conf;
begin
 delete from public.skate_notifications where kind in ('record','announce') and created_at<p_now-interval '30 days';
 if not skate_priv.notif_awake(p_now) then return; end if;
 select * into cf from skate_priv.notif_conf for update;
 for c in select r.*, a.name from skate_priv.rec_top() r join public.skate_accounts a on a.name_key=r.name_key loop
  select * into s from skate_priv.rec_state where race=c.race;
  if not found then insert into skate_priv.rec_state(race,name_key,t) values(c.race,c.name_key,c.t); continue; end if;
  if c.name_key=s.name_key then update skate_priv.rec_state set t=c.t where race=c.race and t<>c.t; continue; end if;
  if c.t>=s.t then -- rekor lama dihapus, bukan dikalahkan
   update skate_priv.rec_state set name_key=c.name_key, t=c.t where race=c.race; delete from skate_priv.rec_wait where race=c.race; continue; end if;
  if c.at>p_now-interval '30 minutes' then continue; end if;
  update skate_priv.rec_state set name_key=c.name_key, t=c.t where race=c.race;
  if not cf.record_on or skate_priv.muted_until(c.name_key) is not null then delete from skate_priv.rec_wait where race=c.race; continue; end if;
  insert into skate_priv.rec_wait as w (race,name_key,old_key,at) values(c.race,c.name_key,s.name_key,c.at)
   on conflict (race) do update set name_key=excluded.name_key, old_key=excluded.old_key, at=excluded.at;
  insert into public.skate_notifications(recipient_key,actor_key,actor_name,kind,title,preview,created_at,ref)
   select a.name_key, case when b.x then null else c.name_key end, case when b.x then '' else c.name end, 'record',
    'Rekormu di '||skate_priv.rec_label(c.race)||' terlewati',
    case when b.x then 'Waktu tercepat sekarang ' else c.name||' sekarang tercepat dengan waktu ' end||skate_priv.rec_fmt(c.t)||'. Ayo rebut lagi!', p_now, 'kalah:'||c.race
   from public.skate_accounts a cross join lateral (select skate_priv.is_blocked(a.name_key,c.name_key) x) b
   where a.name_key=s.name_key
    and not exists(select 1 from skate_priv.notif_pref p where p.name_key=a.name_key and not p.record)
    and not exists(select 1 from public.skate_notifications n where n.recipient_key=a.name_key and n.ref='kalah:'||c.race and n.created_at>p_now-interval '24 hours')
    and (select count(*) from public.skate_notifications n where n.recipient_key=a.name_key and n.ref like 'kalah:%' and n.created_at>p_now-interval '24 hours')<2;
 end loop;

 if not cf.record_on then delete from skate_priv.rec_wait; return; end if;
 if cf.last_record>p_now-interval '8 hours' or not exists(select 1 from skate_priv.rec_wait) then return; end if;
 -- satu notifikasi per pemain: satu nama (perpindahan terbaru yang boleh dilihatnya), daftar lain disebut tanpa nama
 insert into public.skate_notifications(recipient_key,actor_key,actor_name,kind,title,preview,created_at,ref)
  select a.name_key, x.nk[1], h.name, 'record', '🏆 Rekor baru '||skate_priv.rec_label(x.r[1]),
   h.name||' sekarang tercepat dengan waktu '||skate_priv.rec_fmt(st.t)||'. Bisa kamu kalahkan?'||
   case when cardinality(x.r)>1 then ' Pemegang rekor '||regexp_replace((select string_agg(skate_priv.rec_label(l),', ' order by o) from unnest(x.r[2:]) with ordinality u(l,o)),', ([^,]*)$',' dan \1')||' juga berganti.' else '' end,
   p_now, 'rekor'
  from public.skate_accounts a
  cross join lateral (select array_agg(w.race order by w.at desc) r, array_agg(w.name_key order by w.at desc) nk from skate_priv.rec_wait w
    where w.name_key<>a.name_key and w.old_key<>a.name_key and not skate_priv.is_blocked(a.name_key,w.name_key)) x
  join public.skate_accounts h on h.name_key=x.nk[1] join skate_priv.rec_state st on st.race=x.r[1]
  where a.last_seen>p_now-interval '30 days' and not exists(select 1 from skate_priv.notif_pref p where p.name_key=a.name_key and not p.record);
 update skate_priv.notif_conf set last_record=p_now;
 delete from skate_priv.rec_wait;
end $function$;

-- daftar notifikasi: sama seperti sebelumnya, ditambah jam tenang dan masa berlaku untuk rekor dan pengumuman
create or replace function public.skate_notifications_list(p_name text, p_token text) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare k text:=lower(btrim(coalesce(p_name,''))); result jsonb; siang boolean:=skate_priv.notif_awake(now());
begin
 if not exists(select 1 from public.skate_accounts where name_key=k and p_token=any(tokens)) then
   return jsonb_build_object('ok',false,'err','session');
 end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',id,'kind',kind,'sender',actor_name,'title',title,'preview',preview,'created_at',created_at
 ) order by created_at desc),'[]'::jsonb)
 into result from public.skate_notifications where recipient_key=k and read_at is null
 and case kind when 'record' then siang and created_at>now()-interval '2 days' when 'announce' then siang and created_at>now()-interval '7 days'
  else created_at>now()-interval '90 days' end;
 return jsonb_build_object('ok',true,'list',result);
end $function$;

-- pemain: baca atau ubah pilihannya. Yang dimatikan juga hilang dari loncengnya.
create or replace function public.skate_notif_pref(p_name text, p_token text, p_record boolean default null, p_info boolean default null) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
declare k text:=skate_priv.rank_auth(p_name,p_token); r skate_priv.notif_pref;
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 if p_record is not null or p_info is not null then
  insert into skate_priv.notif_pref as n(name_key,record,info) values(k,coalesce(p_record,true),coalesce(p_info,true))
   on conflict (name_key) do update set record=coalesce(p_record,n.record), info=coalesce(p_info,n.info);
  delete from skate_priv.notif_pref where name_key=k and record and info;
  update public.skate_notifications set read_at=now() where recipient_key=k and read_at is null and ((kind='record' and p_record is false) or (kind='announce' and p_info is false));
 end if;
 select * into r from skate_priv.notif_pref where name_key=k;
 return jsonb_build_object('ok',true,'record',coalesce(r.record,true),'info',coalesce(r.info,true));
end $function$;

-- ADMIN: pengumuman ke Pemberitahuan dan ke HP pemain. p_test = hanya ke akun admin sendiri, tanpa Pemberitahuan.
-- p_winners: nama akun pemenang yang dipilih admin (boleh kosong, paling banyak 5). Mereka mendapat kalimat pribadi p_note.
create or replace function public.skate_admin_announce(p_admin_name text, p_admin_token text, p_icon text, p_title text, p_body text, p_pinned boolean, p_winners text[] default '{}', p_note text default '', p_test boolean default false) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
declare ic text:=left(coalesce(nullif(btrim(p_icon),''),'📢'),8); ti text:=left(btrim(coalesce(p_title,'')),90); bo text:=btrim(coalesce(p_body,'')); w text[]; aid bigint; nid bigint; n integer; hilang text;
begin
 if not skate_priv.is_admin(p_admin_name,p_admin_token) then return jsonb_build_object('ok',false,'err','forbidden'); end if;
 if ti='' then return jsonb_build_object('ok',false,'err','judul'); end if;
 if char_length(bo)>600 then return jsonb_build_object('ok',false,'err','panjang'); end if;
 select coalesce(array_agg(distinct lower(btrim(x))),'{}') into w from unnest(coalesce(p_winners,'{}')) x where btrim(x)<>'';
 if cardinality(w)>5 then return jsonb_build_object('ok',false,'err','banyak'); end if;
 select string_agg(x,', ') into hilang from unnest(w) x where not exists(select 1 from public.skate_accounts a where a.name_key=x);
 if hilang is not null then return jsonb_build_object('ok',false,'err','nama','nama',hilang); end if;
 if p_test is true then
  if (select count(*) from public.skate_notifications where recipient_key='fakecuan' and ref='coba' and created_at>now()-interval '1 hour')>=10 then return jsonb_build_object('ok',false,'err','rate'); end if;
  insert into public.skate_notifications(recipient_key,kind,title,preview,ref) values('fakecuan','announce',ic||' '||ti,left(bo,240),'coba');
  return jsonb_build_object('ok',true,'sent',1,'awake',skate_priv.notif_awake(now()));
 end if;
 perform 1 from skate_priv.notif_conf for update; -- dua ketukan sekaligus: yang kedua menunggu, lalu kena pemeriksaan di bawah
 if exists(select 1 from skate_priv.announces where title=ti and cancelled_at is null and created_at>now()-interval '10 minutes') then return jsonb_build_object('ok',false,'err','kembar'); end if;
 if (select count(*) from skate_priv.announces where created_at>now()-interval '24 hours')>=3 then return jsonb_build_object('ok',false,'err','rate'); end if;
 insert into public.skate_news(icon,title,body,pinned) values(ic,ti,bo,coalesce(p_pinned,false)) returning id into nid;
 insert into skate_priv.announces(title,news_id) values(ti,nid) returning id into aid;
 insert into public.skate_notifications(recipient_key,kind,title,preview,ref)
  select a.name_key,'announce', case when a.name_key=any(w) then '🏆 Kamu menang sayembara!' else ic||' '||ti end,
   case when a.name_key=any(w) and btrim(coalesce(p_note,''))<>'' then left(btrim(p_note),240) else left(bo,240) end, 'umum:'||aid
  from public.skate_accounts a
  where a.name_key=any(w) or (not exists(select 1 from skate_priv.notif_pref p where p.name_key=a.name_key and not p.info)
   and not exists(select 1 from unnest(w) x where skate_priv.is_blocked(a.name_key,x)));
 get diagnostics n=row_count;
 update skate_priv.announces set sent=n where id=aid;
 return jsonb_build_object('ok',true,'id',aid,'sent',n,'awake',skate_priv.notif_awake(now()));
end $function$;

-- ADMIN: tarik pengumuman. HP yang sudah menampilkannya tidak bisa ditarik.
create or replace function public.skate_admin_announce_undo(p_admin_name text, p_admin_token text, p_id bigint) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
declare a skate_priv.announces;
begin
 if not skate_priv.is_admin(p_admin_name,p_admin_token) then return jsonb_build_object('ok',false,'err','forbidden'); end if;
 update skate_priv.announces set cancelled_at=coalesce(cancelled_at,now()) where id=p_id returning * into a;
 if a.id is null then return jsonb_build_object('ok',false,'err','notfound'); end if;
 delete from public.skate_notifications where ref='umum:'||p_id;
 delete from public.skate_news where id=a.news_id;
 return jsonb_build_object('ok',true);
end $function$;

-- ADMIN: keadaan, dan sakelar notifikasi rekor untuk semua pemain
create or replace function public.skate_admin_notif(p_admin_name text, p_admin_token text, p_record boolean default null) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
begin
 if not skate_priv.is_admin(p_admin_name,p_admin_token) then return jsonb_build_object('ok',false,'err','forbidden'); end if;
 if p_record is not null then update skate_priv.notif_conf set record_on=p_record;
  if not p_record then delete from public.skate_notifications where kind='record' and read_at is null; delete from skate_priv.rec_wait; end if; end if;
 return jsonb_build_object('ok',true,'record_on',(select record_on from skate_priv.notif_conf),'awake',skate_priv.notif_awake(now()),
  'players',(select count(*) from public.skate_accounts a where not exists(select 1 from skate_priv.notif_pref p where p.name_key=a.name_key and not p.info)),
  'left',greatest(0,3-(select count(*) from skate_priv.announces where created_at>now()-interval '24 hours')),
  'list',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'at',created_at,'sent',sent,'x',cancelled_at is not null) order by id desc),'[]') from (select * from skate_priv.announces order by id desc limit 5) q));
end $function$;

revoke all on function skate_priv.notif_awake(timestamptz), skate_priv.rec_fmt(numeric), skate_priv.rec_label(text), skate_priv.rec_top(), skate_priv.notif_tick(timestamptz) from public, anon, authenticated;
revoke all on function public.skate_notif_pref(text,text,boolean,boolean), public.skate_admin_announce(text,text,text,text,text,boolean,text[],text,boolean), public.skate_admin_announce_undo(text,text,bigint), public.skate_admin_notif(text,text,boolean) from public;
grant execute on function public.skate_notif_pref(text,text,boolean,boolean), public.skate_admin_announce(text,text,text,text,text,boolean,text[],text,boolean), public.skate_admin_announce_undo(text,text,bigint), public.skate_admin_notif(text,text,boolean) to anon, authenticated;

-- tiap 15 menit, 07.00-19.45 WIB (00-12 UTC)
do $jadwal$ begin perform cron.schedule('skate-notif-rekor','*/15 0-12 * * *','select skate_priv.notif_tick()');
exception when others then raise warning 'jadwal notifikasi rekor belum terpasang: %', sqlerrm; end $jadwal$;
