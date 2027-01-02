-- PENGUJI PLAY STORE untuk Diva Skate (di atas supabase-notifikasi.sql). Aman dijalankan ulang. Mundur: supabase-penguji-mundur.sql
-- Tidak ada fungsi lama yang berubah.
--
-- ATURAN
-- Pemain sendiri yang mendaftar dan menyetujui. Tanpa persetujuan itu, Gmail-nya tidak pernah masuk ke daftar ini.
-- Gmail diambil dari akun Google yang terhubung ke akun game, disalin saat setuju, dan hanya keluar ke pemiliknya dan ke akun admin.
-- Hanya @gmail.com: akun sekolah atau kantor sering dilarang ikut uji oleh pengelolanya.
-- mode: 0 = mati (semua tombol hilang), 1 = pendaftaran dibuka, 2 = pendaftaran ditutup, penguji yang ada tetap melihat tombolnya. Awalnya 0.
-- Petunjuk ke penguji memakai notifikasi 'announce' (ikut jam tenang, kedaluwarsa 7 hari, dan pilihan pemain) dengan pengirim '#penguji', paling banyak 3 per 24 jam.
-- Catatan dihapus saat pemain berhenti dan sudah dikeluarkan admin, atau 180 hari sesudah mendaftar.

create table if not exists skate_priv.tester_conf(id boolean primary key default true check(id), mode smallint not null default 0 check(mode between 0 and 2));
insert into skate_priv.tester_conf default values on conflict do nothing;
create table if not exists skate_priv.testers(
  name_key text primary key references public.skate_accounts(name_key) on delete cascade on update cascade,
  email text not null, agreed_at timestamptz not null default now(),
  listed_at timestamptz,  -- admin: sudah dimasukkan ke daftar di Play Console
  opened_at timestamptz,  -- pemain menekan BUKA HALAMAN UJI
  play_at timestamptz, play_last timestamptz, -- game dibuka dari versi Play Store (menurut HP pemain)
  stop_at timestamptz);   -- pemain berhenti, menunggu dikeluarkan admin
create table if not exists skate_priv.tester_msgs(
  id bigint generated always as identity primary key, title text not null, body text not null default '', who text not null default 'semua',
  created_at timestamptz not null default now(), sent integer not null default 0, cancelled_at timestamptz);
do $$ declare t text; begin
 foreach t in array array['tester_conf','testers','tester_msgs'] loop
  execute format('alter table skate_priv.%I enable row level security',t);
  execute format('revoke all on skate_priv.%I from public, anon, authenticated',t);
 end loop; end $$;

create or replace function skate_priv.tester_gmail(p_key text) returns text language sql stable security definer set search_path to 'pg_catalog' as $$
 select lower(btrim(google_email)) from public.skate_accounts where name_key=p_key and google_sub is not null and btrim(coalesce(google_email,''))<>'' $$;

create or replace function skate_priv.tester_ok(p_mail text) returns boolean language sql immutable set search_path to 'pg_catalog' as $$
 select coalesce(p_mail ~ '^[a-z0-9._%+-]+@(gmail|googlemail)\.com$',false) $$;

-- keadaan untuk satu pemain. Tanpa akun yang sah hanya mode yang keluar.
create or replace function public.skate_tester_me(p_name text default '', p_token text default '', p_play boolean default false) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
declare k text:=skate_priv.rank_auth(p_name,p_token); m smallint:=(select mode from skate_priv.tester_conf); g text; t skate_priv.testers; s text;
begin
 if k is null or m=0 then return jsonb_build_object('ok',true,'mode',m,'login',k is not null,'st','none'); end if;
 if p_play then update skate_priv.testers set play_at=coalesce(play_at,now()), play_last=now() where name_key=k and stop_at is null and (play_last is null or play_last<now()-interval '1 hour'); end if;
 select * into t from skate_priv.testers where name_key=k; g:=skate_priv.tester_gmail(k);
 s:=case when t.name_key is null then 'none' when t.stop_at is not null then 'stop' when t.listed_at is null then 'wait' else 'listed' end;
 return jsonb_build_object('ok',true,'mode',m,'login',true,'st',s,'gmail',coalesce(case when s in ('wait','listed') then t.email end,g,''),'gmail_ok',skate_priv.tester_ok(g),
  'opened',t.opened_at is not null,'play',t.play_at is not null,
  'msgs',case when s in ('wait','listed') then (select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'body',body,'at',created_at) order by id desc),'[]') from
    (select * from skate_priv.tester_msgs where cancelled_at is null and created_at>t.agreed_at-interval '30 days' and (who='semua' or t.play_at is null) order by id desc limit 5) q) else '[]'::jsonb end);
end $function$;

-- pemain mendaftar. p_mail = Gmail yang dilihatnya di layar saat menyetujui; kalau sudah berganti, dia harus melihat dan menyetujui yang baru.
create or replace function public.skate_tester_join(p_name text, p_token text, p_mail text, p_agree boolean) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
declare k text:=skate_priv.rank_auth(p_name,p_token); g text;
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 if (select mode from skate_priv.tester_conf)<>1 then return jsonb_build_object('ok',false,'err','tutup'); end if;
 if p_agree is not true then return jsonb_build_object('ok',false,'err','setuju'); end if;
 g:=skate_priv.tester_gmail(k);
 if g is null then return jsonb_build_object('ok',false,'err','nogoogle'); end if;
 if not skate_priv.tester_ok(g) then return jsonb_build_object('ok',false,'err','bukangmail'); end if;
 if g is distinct from lower(btrim(coalesce(p_mail,''))) then return jsonb_build_object('ok',false,'err','ganti'); end if;
 insert into skate_priv.testers as t(name_key,email) values(k,g)
  on conflict (name_key) do update set agreed_at=now(), stop_at=null,
   listed_at=case when t.email=excluded.email then t.listed_at end, email=excluded.email where t.stop_at is not null or t.email<>excluded.email;
 return public.skate_tester_me(p_name,p_token);
end $function$;

create or replace function public.skate_tester_leave(p_name text, p_token text) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
declare k text:=skate_priv.rank_auth(p_name,p_token);
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 delete from skate_priv.testers where name_key=k and listed_at is null;
 update skate_priv.testers set stop_at=now() where name_key=k and stop_at is null;
 delete from public.skate_notifications where recipient_key=k and actor_name='#penguji';
 return public.skate_tester_me(p_name,p_token);
end $function$;

create or replace function public.skate_tester_opened(p_name text, p_token text) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
begin
 update skate_priv.testers set opened_at=coalesce(opened_at,now()) where name_key=skate_priv.rank_auth(p_name,p_token) and listed_at is not null and stop_at is null;
 return jsonb_build_object('ok',found);
end $function$;

-- kirim ke daftar pemain; yang mematikan pengumuman tidak dikirimi (tulisannya tetap ada di layar PENGUJI)
create or replace function skate_priv.tester_kabar(p_keys text[], p_title text, p_body text, p_ref text) returns integer language plpgsql security definer set search_path to 'pg_catalog' as $function$
declare n integer;
begin
 insert into public.skate_notifications(recipient_key,actor_name,kind,title,preview,ref)
  select k,'#penguji','announce',p_title,left(p_body,240),p_ref from unnest(p_keys) k
  where not exists(select 1 from skate_priv.notif_pref p where p.name_key=k and not p.info);
 get diagnostics n=row_count; return n;
end $function$;

-- ADMIN: semua isi layar PENGUJI. p_mode mengubah sakelar.
create or replace function public.skate_admin_tester(p_admin_name text, p_admin_token text, p_mode integer default null) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
begin
 if not skate_priv.is_admin(p_admin_name,p_admin_token) then return jsonb_build_object('ok',false,'err','forbidden'); end if;
 if p_mode between 0 and 2 then update skate_priv.tester_conf set mode=p_mode; end if;
 return jsonb_build_object('ok',true,'mode',(select mode from skate_priv.tester_conf),'awake',skate_priv.notif_awake(now()),
  'google',(select count(*) from public.skate_accounts where skate_priv.tester_ok(skate_priv.tester_gmail(name_key))),
  'left',greatest(0,3-(select count(*) from skate_priv.tester_msgs where created_at>now()-interval '24 hours')),
  'rows',(select coalesce(jsonb_agg(jsonb_build_object('k',t.name_key,'n',a.name,'m',t.email,'a',t.agreed_at,'l',t.listed_at,'o',t.opened_at,'p',t.play_at,'pl',t.play_last,'s',t.stop_at) order by t.agreed_at),'[]') from skate_priv.testers t join public.skate_accounts a using(name_key)),
  'msgs',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'at',created_at,'sent',sent,'who',who,'x',cancelled_at is not null) order by id desc),'[]') from (select * from skate_priv.tester_msgs order by id desc limit 5) q));
end $function$;

-- ADMIN: 'masuk' = sudah dimasukkan ke Play Console (pemain diberi tahu), 'batal' = salah tekan, 'hapus' = keluarkan dari catatan ini.
-- p_mails = Gmail yang benar-benar disalin admin; yang berganti di antaranya tidak ikut ditandai.
create or replace function public.skate_admin_tester_set(p_admin_name text, p_admin_token text, p_act text, p_keys text[], p_mails text[] default null) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
declare ks text[];
begin
 if not skate_priv.is_admin(p_admin_name,p_admin_token) then return jsonb_build_object('ok',false,'err','forbidden'); end if;
 if p_act='masuk' then
  with u as (update skate_priv.testers t set listed_at=now() where t.listed_at is null and t.stop_at is null and exists(select 1 from unnest(p_keys,p_mails) x(k,m) where x.k=t.name_key and x.m=t.email) returning t.name_key)
  select coalesce(array_agg(name_key),'{}') into ks from u;
  perform skate_priv.tester_kabar(ks,'🧪 Kamu terdaftar jadi penguji!','Tinggal satu langkah: buka halaman uji di Google Play, lalu pasang Diva Skate dari sana. Tekan untuk melihat caranya.','uji:masuk');
 elsif p_act='batal' then update skate_priv.testers set listed_at=null where name_key=any(p_keys) and listed_at is not null and stop_at is null;
  delete from public.skate_notifications where recipient_key=any(p_keys) and ref='uji:masuk';
 elsif p_act='hapus' then delete from skate_priv.testers where name_key=any(p_keys); delete from public.skate_notifications where recipient_key=any(p_keys) and actor_name='#penguji';
 else return jsonb_build_object('ok',false,'err','act'); end if;
 return jsonb_build_object('ok',true,'n',coalesce(cardinality(ks),0));
end $function$;

-- ADMIN: petunjuk hanya untuk penguji. p_who: semua | belum (yang belum membuka game dari versi Play Store). p_test = hanya ke akun admin.
create or replace function public.skate_admin_tester_announce(p_admin_name text, p_admin_token text, p_title text, p_body text, p_who text default 'semua', p_test boolean default false) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
declare ti text:=left(btrim(coalesce(p_title,'')),90); bo text:=btrim(coalesce(p_body,'')); ks text[]; mid bigint; n integer;
begin
 if not skate_priv.is_admin(p_admin_name,p_admin_token) then return jsonb_build_object('ok',false,'err','forbidden'); end if;
 if ti='' then return jsonb_build_object('ok',false,'err','judul'); end if;
 if char_length(bo)>600 then return jsonb_build_object('ok',false,'err','panjang'); end if;
 if p_who not in ('semua','belum') then return jsonb_build_object('ok',false,'err','act'); end if;
 if p_test then
  if (select count(*) from public.skate_notifications where recipient_key='fakecuan' and ref='uji:coba' and created_at>now()-interval '1 hour')>=10 then return jsonb_build_object('ok',false,'err','rate'); end if;
  insert into public.skate_notifications(recipient_key,actor_name,kind,title,preview,ref) values('fakecuan','#penguji','announce','🧪 '||ti,left(bo,240),'uji:coba');
  return jsonb_build_object('ok',true,'sent',1,'awake',skate_priv.notif_awake(now()));
 end if;
 perform 1 from skate_priv.tester_conf for update;
 if exists(select 1 from skate_priv.tester_msgs where title=ti and cancelled_at is null and created_at>now()-interval '10 minutes') then return jsonb_build_object('ok',false,'err','kembar'); end if;
 if (select count(*) from skate_priv.tester_msgs where created_at>now()-interval '24 hours')>=3 then return jsonb_build_object('ok',false,'err','rate'); end if;
 select coalesce(array_agg(name_key),'{}') into ks from skate_priv.testers where stop_at is null and (p_who='semua' or play_at is null);
 if cardinality(ks)=0 then return jsonb_build_object('ok',false,'err','kosong'); end if;
 insert into skate_priv.tester_msgs(title,body,who) values(ti,bo,p_who) returning id into mid;
 n:=skate_priv.tester_kabar(ks,'🧪 '||ti,bo,'uji:'||mid);
 update skate_priv.tester_msgs set sent=n where id=mid;
 return jsonb_build_object('ok',true,'id',mid,'sent',n,'total',cardinality(ks),'awake',skate_priv.notif_awake(now()));
end $function$;

create or replace function public.skate_admin_tester_undo(p_admin_name text, p_admin_token text, p_id bigint) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
begin
 if not skate_priv.is_admin(p_admin_name,p_admin_token) then return jsonb_build_object('ok',false,'err','forbidden'); end if;
 update skate_priv.tester_msgs set cancelled_at=coalesce(cancelled_at,now()) where id=p_id;
 if not found then return jsonb_build_object('ok',false,'err','notfound'); end if;
 delete from public.skate_notifications where ref='uji:'||p_id;
 return jsonb_build_object('ok',true);
end $function$;

create or replace function skate_priv.tester_clean() returns void language sql security definer set search_path to 'pg_catalog' as $$
 delete from skate_priv.testers where agreed_at<now()-interval '180 days';
 delete from skate_priv.tester_msgs where created_at<now()-interval '180 days' $$;

revoke all on function skate_priv.tester_gmail(text), skate_priv.tester_ok(text), skate_priv.tester_kabar(text[],text,text,text), skate_priv.tester_clean() from public, anon, authenticated;
do $$ declare f text; begin
 foreach f in array array['skate_tester_me(text,text,boolean)','skate_tester_join(text,text,text,boolean)','skate_tester_leave(text,text)','skate_tester_opened(text,text)','skate_admin_tester(text,text,integer)','skate_admin_tester_set(text,text,text,text[],text[])','skate_admin_tester_announce(text,text,text,text,text,boolean)','skate_admin_tester_undo(text,text,bigint)'] loop
  execute 'revoke all on function public.'||f||' from public'; execute 'grant execute on function public.'||f||' to anon, authenticated';
 end loop; end $$;

do $jadwal$ begin perform cron.schedule('skate-penguji-bersih','37 20 * * *','select skate_priv.tester_clean()');
exception when others then raise warning 'jadwal penguji belum terpasang: %', sqlerrm; end $jadwal$;
