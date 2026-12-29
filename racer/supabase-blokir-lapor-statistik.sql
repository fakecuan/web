-- PEMASANGAN SERVER v2.25 DALAM SATU BERKAS (satu kartu izin): 1 blokir dan lapor, 2 statistik pemain, 3 jadwal hapus. Aman dijalankan ulang. Mundur: supabase-v2.25-mundur.sql

-- BLOKIR DAN LAPOR untuk Diva Skate (28 Des 2026), plus: gambar chat dimatikan, dan HAPUS SEMUA PESAN hanya berlaku untuk yang menekannya.
-- Dirakit oleh rakit-sql.py. Butuh: skate_accounts, skate_direct_messages, skate_notifications, skate_testimonials, skate_follows, skate_priv.rank_auth.
-- Tidak menghapus data pemain. Yang berubah pada fungsi lama hanya 6 fungsi di bagian akhir berkas ini (cadangannya: supabase-blokir-lapor-mundur.sql).
--
-- Laporan menyimpan salinan isi yang dilaporkan, supaya tetap ada walau pesannya kemudian terhapus.
-- Laporan yang sudah ditangani dihapus sendiri setelah 90 hari.
-- PEMBACA LAPORAN: akun fakecuan. Menambah pembaca lain: insert into skate_priv.report_readers values('nama akun huruf kecil');

create table if not exists skate_priv.blocks(
  blocker_key text not null references public.skate_accounts(name_key) on delete cascade on update cascade,
  blocked_key text not null references public.skate_accounts(name_key) on delete cascade on update cascade,
  created_at timestamptz not null default now(), primary key(blocker_key, blocked_key), check(blocker_key<>blocked_key));
create index if not exists blocks_blocked_idx on skate_priv.blocks(blocked_key);
create table if not exists skate_priv.mutes(
  name_key text primary key references public.skate_accounts(name_key) on delete cascade on update cascade,
  until timestamptz not null, created_at timestamptz not null default now());
create table if not exists skate_priv.report_readers(
  name_key text primary key references public.skate_accounts(name_key) on delete cascade on update cascade);
create table if not exists skate_priv.reports(
  id bigint generated always as identity primary key,
  reporter_key text not null references public.skate_accounts(name_key) on delete cascade on update cascade,
  target_key text not null references public.skate_accounts(name_key) on delete cascade on update cascade,
  place text not null check(place in ('pesan','profil','testimoni','lobi')), ref_id bigint,
  reason text not null check(reason in ('kasar','ancam','pribadi','tidak_pantas','spam','lain')),
  note text not null default '' check(char_length(note)<=300), evidence jsonb not null default '[]',
  created_at timestamptz not null default now(), handled_at timestamptz, handled_by text, action text);
create index if not exists reports_open_idx on skate_priv.reports(created_at) where handled_at is null;
create index if not exists reports_reporter_idx on skate_priv.reports(reporter_key, created_at);
create index if not exists reports_target_idx on skate_priv.reports(target_key);
alter table skate_priv.blocks enable row level security;
alter table skate_priv.mutes enable row level security;
alter table skate_priv.report_readers enable row level security;
alter table skate_priv.reports enable row level security;
revoke all on skate_priv.blocks, skate_priv.mutes, skate_priv.report_readers, skate_priv.reports from public, anon, authenticated;
insert into skate_priv.report_readers(name_key) select name_key from public.skate_accounts where name_key='fakecuan' on conflict do nothing;

-- percakapan yang dihapus satu pemain: disembunyikan baginya sampai pesan upto_id. Barisnya baru benar-benar dihapus setelah kedua pemain menghapus.
create table if not exists skate_priv.dm_hidden(
  owner_key text not null references public.skate_accounts(name_key) on delete cascade on update cascade,
  peer_key text not null, upto_id bigint not null, primary key(owner_key, peer_key));
alter table skate_priv.dm_hidden enable row level security;
revoke all on skate_priv.dm_hidden from public, anon, authenticated;
create or replace function skate_priv.dm_seen_from(k text, peer text) returns bigint language sql stable security definer set search_path to 'pg_catalog' as $$
  select coalesce((select upto_id from skate_priv.dm_hidden where owner_key=k and peer_key=peer),0) $$;
revoke all on function skate_priv.dm_seen_from(text,text) from public, anon, authenticated;

-- gambar di chat dimatikan: tidak ada lagi unggahan baru dan isi tempatnya tidak bisa didaftar. Berkas yang sudah ada (28 Des 2026: 0) tidak dihapus.
drop policy if exists "DIVA chat media upload" on storage.objects;
drop policy if exists "DIVA chat media public read" on storage.objects;

alter table public.skate_notifications drop constraint if exists skate_notifications_kind_check;
alter table public.skate_notifications add constraint skate_notifications_kind_check check (kind = any (array['message','testimonial','follow','report']));

-- blokir berlaku dua arah: yang memblokir juga harus membuka blokir dulu sebelum mengirim
create or replace function skate_priv.is_blocked(a text, b text) returns boolean language sql stable security definer set search_path to 'pg_catalog' as $$
  select exists(select 1 from skate_priv.blocks where (blocker_key=a and blocked_key=b) or (blocker_key=b and blocked_key=a)) $$;
create or replace function skate_priv.muted_until(k text) returns timestamptz language sql stable security definer set search_path to 'pg_catalog' as $$
  select until from skate_priv.mutes where name_key=k and until>now() $$;
create or replace function skate_priv.report_reader(p_name text, p_token text) returns text language sql stable security definer set search_path to 'pg_catalog' as $$
  select r.name_key from skate_priv.report_readers r where r.name_key=skate_priv.rank_auth(p_name,p_token) $$;
revoke all on function skate_priv.is_blocked(text,text), skate_priv.muted_until(text), skate_priv.report_reader(text,text) from public, anon, authenticated;

create or replace function public.skate_block(p_name text, p_token text, p_target text, p_on boolean) returns jsonb
 language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare k text:=skate_priv.rank_auth(p_name,p_token); t text:=lower(btrim(coalesce(p_target,'')));
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 if k=t then return jsonb_build_object('ok',false,'err','invalid'); end if;
 if not exists(select 1 from public.skate_accounts where name_key=t) then return jsonb_build_object('ok',false,'err','notfound'); end if;
 if p_on is not true then delete from skate_priv.blocks where blocker_key=k and blocked_key=t; return jsonb_build_object('ok',true,'on',false); end if;
 if (select count(*) from skate_priv.blocks where blocker_key=k)>=500 then return jsonb_build_object('ok',false,'err','full'); end if;
 insert into skate_priv.blocks(blocker_key,blocked_key) values(k,t) on conflict do nothing;
 delete from public.skate_follows where (follower_key=k and following_key=t) or (follower_key=t and following_key=k);
 update public.skate_notifications set read_at=now() where recipient_key=k and actor_key=t and read_at is null;
 return jsonb_build_object('ok',true,'on',true);
end $$;

-- daftar blokir milik sendiri, plus: sampai kapan saya dibisukan, dan apakah saya pembaca laporan
create or replace function public.skate_block_list(p_name text, p_token text) returns jsonb
 language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
declare k text:=skate_priv.rank_auth(p_name,p_token); rd boolean;
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 rd:=exists(select 1 from skate_priv.report_readers where name_key=k);
 return jsonb_build_object('ok',true,'list',coalesce((select jsonb_agg(a.name order by b.created_at desc) from skate_priv.blocks b
   join public.skate_accounts a on a.name_key=b.blocked_key where b.blocker_key=k),'[]'::jsonb),
  'muted',skate_priv.muted_until(k),'reader',rd,
  'open',case when rd then (select count(*) from skate_priv.reports where handled_at is null) else 0 end);
end $$;

create or replace function public.skate_report(p_name text, p_token text, p_target text, p_place text, p_ref bigint, p_reason text, p_note text, p_text text) returns jsonb
 language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare k text:=skate_priv.rank_auth(p_name,p_token); t text:=lower(btrim(coalesce(p_target,''))); ev jsonb;
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 if k=t or coalesce(p_place,'') not in ('pesan','profil','testimoni','lobi') or coalesce(p_reason,'') not in ('kasar','ancam','pribadi','tidak_pantas','spam','lain')
  then return jsonb_build_object('ok',false,'err','invalid'); end if;
 if not exists(select 1 from public.skate_accounts where name_key=t) then return jsonb_build_object('ok',false,'err','notfound'); end if;
 if (select count(*) from skate_priv.reports where reporter_key=k and created_at>now()-interval '1 hour')>=10 then return jsonb_build_object('ok',false,'err','rate'); end if;
 -- bukti diambil server sendiri, kecuali chat room: chat room tidak lewat server, jadi teksnya dari HP pelapor (src=hp)
 if p_place='pesan' then
  select coalesce(jsonb_agg(jsonb_build_object('who',sender_name,'text',body,'at',created_at) order by id),'[]'::jsonb) into ev from
   (select * from public.skate_direct_messages where (sender_key=k and target_key=t) or (sender_key=t and target_key=k) order by id desc limit 20) q;
 elsif p_place='testimoni' then
  select jsonb_build_array(jsonb_build_object('who',a.name,'text',s.body,'media',s.media,'at',s.created_at)) into ev
   from public.skate_testimonials s join public.skate_accounts a on a.name_key=s.author_key where s.id=p_ref and s.author_key=t;
  if ev is null then return jsonb_build_object('ok',false,'err','notfound'); end if;
 elsif p_place='profil' then
  select jsonb_build_array(jsonb_build_object('who',name,'text',concat_ws(' | ','Club: '||nullif(club,''),'Lokasi: '||nullif(location,''),'Status: '||nullif(status,'')),'media',avatar,'at',now())) into ev
   from public.skate_accounts where name_key=t;
 else
  ev:=jsonb_build_array(jsonb_build_object('who',(select name from public.skate_accounts where name_key=t),'text',left(coalesce(p_text,''),2000),'src','hp','at',now()));
 end if;
 insert into skate_priv.reports(reporter_key,target_key,place,ref_id,reason,note,evidence)
  values(k,t,p_place,case when p_place='testimoni' then p_ref end,p_reason,left(btrim(coalesce(p_note,'')),300),ev);
 insert into public.skate_notifications(recipient_key,kind,title,preview)
  select name_key,'report','Laporan pemain baru','Buka ADMIN, lalu LAPORAN PEMAIN.' from skate_priv.report_readers;
 return jsonb_build_object('ok',true);
end $$;

create or replace function public.skate_admin_reports(p_admin_name text, p_admin_token text) returns jsonb
 language plpgsql security definer set search_path to 'public','pg_temp' as $$
begin
 if skate_priv.report_reader(p_admin_name,p_admin_token) is null then return jsonb_build_object('ok',false,'err','forbidden'); end if;
 delete from skate_priv.reports where handled_at<now()-interval '90 days';
 return jsonb_build_object('ok',true,'list',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'place',r.place,'reason',r.reason,'note',r.note,'evidence',r.evidence,
   'at',r.created_at,'reporter',(select name from public.skate_accounts where name_key=r.reporter_key),'target',(select name from public.skate_accounts where name_key=r.target_key),
   'total',(select count(distinct x.reporter_key) from skate_priv.reports x where x.target_key=r.target_key),'muted',skate_priv.muted_until(r.target_key)) order by r.id)
  from (select * from skate_priv.reports where handled_at is null order by id limit 50) r),'[]'::jsonb),
  'mutes',coalesce((select jsonb_agg(jsonb_build_object('name',a.name,'until',m.until) order by m.until) from skate_priv.mutes m join public.skate_accounts a on a.name_key=m.name_key where m.until>now()),'[]'::jsonb));
end $$;

-- p_action: selesai | bisu7 (7 hari) | bisu (seterusnya) | hapus (testimoni itu, atau isi profil: foto, club, lokasi, status)
create or replace function public.skate_admin_report_close(p_admin_name text, p_admin_token text, p_id bigint, p_action text) returns jsonb
 language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare k text:=skate_priv.report_reader(p_admin_name,p_admin_token); r skate_priv.reports;
begin
 if k is null then return jsonb_build_object('ok',false,'err','forbidden'); end if;
 if coalesce(p_action,'') not in ('selesai','bisu7','bisu','hapus') then return jsonb_build_object('ok',false,'err','invalid'); end if;
 select * into r from skate_priv.reports where id=p_id and handled_at is null for update;
 if r.id is null then return jsonb_build_object('ok',false,'err','notfound'); end if;
 if p_action in ('bisu7','bisu') then
  if exists(select 1 from skate_priv.report_readers where name_key=r.target_key) then return jsonb_build_object('ok',false,'err','invalid'); end if;
  insert into skate_priv.mutes(name_key,until) values(r.target_key,case when p_action='bisu7' then now()+interval '7 days' else 'infinity' end)
   on conflict(name_key) do update set until=greatest(skate_priv.mutes.until,excluded.until);
 elsif p_action='hapus' then
  if r.place='testimoni' then delete from public.skate_testimonials where id=r.ref_id and author_key=r.target_key;
  elsif r.place='profil' then update public.skate_accounts set avatar='',club='',location='',status='' where name_key=r.target_key;
  else return jsonb_build_object('ok',false,'err','invalid'); end if;
 end if;
 update skate_priv.reports set handled_at=now(),handled_by=k,action=p_action where id=r.id;
 return jsonb_build_object('ok',true);
end $$;

create or replace function public.skate_admin_unmute(p_admin_name text, p_admin_token text, p_target text) returns jsonb
 language plpgsql security definer set search_path to 'public','pg_temp' as $$
begin
 if skate_priv.report_reader(p_admin_name,p_admin_token) is null then return jsonb_build_object('ok',false,'err','forbidden'); end if;
 delete from skate_priv.mutes where name_key=lower(btrim(coalesce(p_target,'')));
 return jsonb_build_object('ok',true);
end $$;

revoke all on function public.skate_block(text,text,text,boolean), public.skate_block_list(text,text), public.skate_report(text,text,text,text,bigint,text,text,text),
 public.skate_admin_reports(text,text), public.skate_admin_report_close(text,text,bigint,text), public.skate_admin_unmute(text,text,text) from public;
grant execute on function public.skate_block(text,text,text,boolean), public.skate_block_list(text,text), public.skate_report(text,text,text,text,bigint,text,text,text),
 public.skate_admin_reports(text,text), public.skate_admin_report_close(text,text,bigint,text), public.skate_admin_unmute(text,text,text) to anon, authenticated;

-- ===== FUNGSI LAMA: hanya ditambah pemeriksaan blokir dan bisu =====

CREATE OR REPLACE FUNCTION public.skate_dm_send(p_name text, p_token text, p_target text, p_body text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  k text:=lower(btrim(coalesce(p_name,'')));
  tk text:=lower(btrim(coalesce(p_target,'')));
  b text:=btrim(coalesce(p_body,''));
  sender_display text;
  target_display text;
begin
  if k='' or coalesce(p_token,'')='' or tk='' or b='' or char_length(b)>500 then
    return jsonb_build_object('ok',false,'err','invalid');
  end if;
  select name into sender_display from public.skate_accounts
    where name_key=k and p_token=any(tokens) limit 1;
  if sender_display is null then return jsonb_build_object('ok',false,'err','session'); end if;
  select name into target_display from public.skate_accounts where name_key=tk limit 1;
  if target_display is null then return jsonb_build_object('ok',false,'err','notfound'); end if;
  if k=tk then return jsonb_build_object('ok',false,'err','invalid'); end if;

  if skate_priv.is_blocked(k,tk) then return jsonb_build_object('ok',false,'err','closed'); end if;
  if skate_priv.muted_until(k) is not null then return jsonb_build_object('ok',false,'err','muted','until',skate_priv.muted_until(k)); end if;
  if b like '[[MEDIA]]%' then return jsonb_build_object('ok',false,'err','nomedia'); end if;
  insert into public.skate_direct_messages(sender_key,sender_name,target_key,target_name,body)
  values(k,sender_display,tk,target_display,b);

  insert into public.skate_notifications(recipient_key,actor_key,actor_name,kind,title,preview)
  values(tk,k,sender_display,'message','Pesan dari '||sender_display,left(b,120));
  return jsonb_build_object('ok',true);
end; $function$;

CREATE OR REPLACE FUNCTION public.skate_testimonial_add_for(p_name text, p_token text, p_target text, p_body text, p_media text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare k text:=lower(btrim(coalesce(p_name,''))); t text:=lower(btrim(coalesce(p_target,''))); b text:=left(coalesce(p_body,''),500); m text:=coalesce(p_media,'');begin
 if not exists(select 1 from skate_accounts where name_key=k and p_token=any(tokens)) then return jsonb_build_object('ok',false,'err','session');end if;
 if not exists(select 1 from skate_accounts where name_key=t) then return jsonb_build_object('ok',false,'err','notfound');end if;
 if b='' and m='' then return jsonb_build_object('ok',false,'err','empty');end if;
 if length(m)>400000 then return jsonb_build_object('ok',false,'err','media');end if;
 if m<>'' and m !~ '^data:image/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$' then return jsonb_build_object('ok',false,'err','media');end if;
 if skate_priv.is_blocked(k,t) then return jsonb_build_object('ok',false,'err','closed'); end if;
 if skate_priv.muted_until(k) is not null then return jsonb_build_object('ok',false,'err','muted','until',skate_priv.muted_until(k)); end if;
 insert into skate_testimonials(author_key,target_key,body,media) values(k,t,b,m);
 return jsonb_build_object('ok',true);
end;$function$;

CREATE OR REPLACE FUNCTION public.skate_follow(p_name text, p_token text, p_target text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare k text:=lower(btrim(coalesce(p_name,''))); t text:=lower(btrim(coalesce(p_target,'')));begin
 if not exists(select 1 from skate_accounts where name_key=k and p_token=any(tokens)) then return jsonb_build_object('ok',false,'err','session');end if;
 if k=t or not exists(select 1 from skate_accounts where name_key=t) then return jsonb_build_object('ok',false,'err','invalid');end if;
 if skate_priv.is_blocked(k,t) then return jsonb_build_object('ok',false,'err','closed'); end if;
 insert into skate_follows(follower_key,following_key) values(k,t) on conflict do nothing;
 return jsonb_build_object('ok',true);
end;$function$;

CREATE OR REPLACE FUNCTION public.skate_dm_conversations(p_name text, p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  k text:=lower(btrim(coalesce(p_name,'')));
  result jsonb;
begin
  if k='' or coalesce(p_token,'')='' or not exists(
    select 1 from public.skate_accounts where name_key=k and p_token=any(tokens)
  ) then
    return jsonb_build_object('ok',false,'err','session');
  end if;

  with peers as (
    select case when sender_key=k then target_key else sender_key end as peer_key,
           max(created_at) as last_at
    from public.skate_direct_messages
    where (sender_key=k or target_key=k)
      and not exists(select 1 from skate_priv.blocks b where b.blocker_key=k and b.blocked_key=case when sender_key=k then target_key else sender_key end)
      and id>skate_priv.dm_seen_from(k,case when sender_key=k then target_key else sender_key end)
    group by case when sender_key=k then target_key else sender_key end
  ),
  latest as (
    select p.peer_key,p.last_at,
      (select d.body
       from public.skate_direct_messages d
       where ((d.sender_key=k and d.target_key=p.peer_key)
          or (d.sender_key=p.peer_key and d.target_key=k))
       order by d.created_at desc,d.id desc limit 1) as preview
    from peers p
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'name',a.name,'avatar',coalesce(a.avatar,''),'preview',coalesce(l.preview,''),
    'created_at',l.last_at
  ) order by l.last_at desc),'[]'::jsonb)
  into result
  from latest l
  join public.skate_accounts a on a.name_key=l.peer_key;

  return jsonb_build_object('ok',true,'list',result);
end; $function$;

CREATE OR REPLACE FUNCTION public.skate_dm_history(p_name text, p_token text, p_target text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  k text:=lower(btrim(coalesce(p_name,'')));
  tk text:=lower(btrim(coalesce(p_target,'')));
  result jsonb;
begin
  if k='' or coalesce(p_token,'')='' or tk='' then return jsonb_build_object('ok',false,'err','invalid'); end if;
  if not exists(select 1 from public.skate_accounts where name_key=k and p_token=any(tokens)) then
    return jsonb_build_object('ok',false,'err','session');
  end if;
  if not exists(select 1 from public.skate_accounts where name_key=tk) then
    return jsonb_build_object('ok',false,'err','notfound');
  end if;
  select coalesce(jsonb_agg(q.obj order by q.created_at),'[]'::jsonb) into result
  from (
    select jsonb_build_object('sender',sender_name,'body',body,'created_at',created_at) as obj,created_at
    from public.skate_direct_messages
    where ((sender_key=k and target_key=tk) or (sender_key=tk and target_key=k)) and id>skate_priv.dm_seen_from(k,tk)
    order by created_at desc limit 200
  ) q;
  return jsonb_build_object('ok',true,'list',result);
end; $function$;

CREATE OR REPLACE FUNCTION public.skate_dm_delete_conversation(p_name text, p_token text, p_target text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  me_key text := lower(btrim(coalesce(p_name,'')));
  v_target_key text := lower(btrim(coalesce(p_target,'')));
begin
  if not exists (
    select 1 from public.skate_accounts
    where name_key = me_key and p_token = any(tokens)
  ) then
    return jsonb_build_object('ok',false,'err','session');
  end if;

  insert into skate_priv.dm_hidden(owner_key,peer_key,upto_id)
  select me_key,v_target_key,max(id) from public.skate_direct_messages
   where (sender_key=me_key and target_key=v_target_key) or (sender_key=v_target_key and target_key=me_key) having max(id) is not null
  on conflict(owner_key,peer_key) do update set upto_id=excluded.upto_id;
  delete from public.skate_direct_messages
   where ((sender_key=me_key and target_key=v_target_key) or (sender_key=v_target_key and target_key=me_key))
     and id<=least(skate_priv.dm_seen_from(me_key,v_target_key),skate_priv.dm_seen_from(v_target_key,me_key));

  return jsonb_build_object('ok',true);
end;
$function$;

-- LAPORAN PEMAIN DAN CATATAN LOGIN di menu ADMIN Diva Skate (29 Des 2026).
-- Butuh yang sudah ada: skate_accounts, skate_stats, skate_presence, skate_rank, skate_stats_valid, skate_priv.rank_auth.
-- Tidak menghapus dan tidak mengubah data pemain. Fungsi lama yang berubah hanya satu: skate_track_activity (ditambah satu blok catatan login).
--
-- Isi catatan: nama akun, jam mulai, jam terakhir terlihat, lama di lintasan. Tidak ada IP, lokasi, jenis HP, atau isi pesan.
-- Catatan dihapus sendiri setelah 30 hari: tiap ada pemain yang online, dan tiap malam lewat jadwal di akhir berkas (angka 30 ada di login_keep dan di jadwal itu).
-- Hanya bisa dibaca lewat dua fungsi admin di bawah, yang memeriksa akun fakecuan DAN tokennya di server.

create or replace function skate_priv.login_keep() returns interval language sql immutable set search_path to 'pg_catalog' as $$ select interval '30 days' $$;

create table if not exists skate_priv.login_log(
  id bigint generated always as identity primary key,
  name_key text not null references public.skate_accounts(name_key) on delete cascade on update cascade,
  start_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  play_sec numeric not null default 0);
create index if not exists login_log_name_idx on skate_priv.login_log(name_key, id desc);
create index if not exists login_log_start_idx on skate_priv.login_log(start_at);
create index if not exists login_log_last_idx on skate_priv.login_log(last_at);
alter table skate_priv.login_log enable row level security;
revoke all on skate_priv.login_log from public, anon, authenticated;

-- Dipanggil dari skate_track_activity, yaitu saat masuk lalu tiap 25 detik selama game terbuka.
-- Jeda lebih dari 5 menit = catatan baru. Memuat ulang game dalam 5 menit tetap satu catatan.
create or replace function skate_priv.login_mark(k text, p_play numeric) returns void
 language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare pl numeric:=least(greatest(coalesce(p_play,0),0),120);
begin
 update skate_priv.login_log set last_at=now(), play_sec=play_sec+pl
  where id=(select id from skate_priv.login_log where name_key=k order by id desc limit 1) and last_at>now()-interval '5 minutes';
 if not found then insert into skate_priv.login_log(name_key,play_sec) values(k,pl); end if;
 delete from skate_priv.login_log where last_at<now()-skate_priv.login_keep();
end $$;

create or replace function skate_priv.is_admin(p_name text, p_token text) returns boolean language sql stable security definer set search_path to 'pg_catalog' as $$
 select coalesce(skate_priv.rank_auth(p_name,p_token)='fakecuan',false) $$;
revoke all on function skate_priv.login_keep(), skate_priv.login_mark(text,numeric), skate_priv.is_admin(text,text) from public, anon, authenticated;

-- Fungsi lama, sama seperti di server 29 Des 2026, ditambah blok catatan. Kalau catatannya gagal, statistik lama tetap tersimpan.
create or replace function public.skate_track_activity(p_name text, p_token text, p_login boolean, p_online numeric, p_play numeric)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare n text := left(trim(p_name), 16);
begin
 if n is null or length(n) = 0 then return jsonb_build_object('ok', false, 'err', 'invalid'); end if;
 if not public.skate_stats_valid(n, p_token) then return jsonb_build_object('ok', false, 'err', 'session'); end if;
 insert into public.skate_stats (name, logins, online_sec, play_sec, last_login, updated_at)
 values (n, case when coalesce(p_login, false) then 1 else 0 end,
  least(greatest(coalesce(p_online, 0), 0), 120), least(greatest(coalesce(p_play, 0), 0), 120),
  case when coalesce(p_login, false) then now() else null end, now())
 on conflict (name) do update set
  logins = public.skate_stats.logins + excluded.logins,
  online_sec = public.skate_stats.online_sec + excluded.online_sec,
  play_sec = public.skate_stats.play_sec + excluded.play_sec,
  last_login = coalesce(excluded.last_login, public.skate_stats.last_login),
  updated_at = now();
 begin perform skate_priv.login_mark(lower(btrim(n)), p_play);
 exception when others then raise warning 'login_mark: %', sqlerrm; end;
 return jsonb_build_object('ok', true);
end $function$;

-- Laporan semua pemain. n nama, c daftar, l login terakhir, s terakhir terlihat, on sedang online,
-- lg jumlah login, os/ps detik online/di lintasan (total sejak akun dibuat), rg/rw lomba dan menang RANKED.
create or replace function public.skate_admin_report(p_admin_name text, p_admin_token text) returns jsonb
 language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
begin
 if not skate_priv.is_admin(p_admin_name,p_admin_token) then return jsonb_build_object('ok',false,'err','forbidden'); end if;
 return jsonb_build_object('ok',true,'now',now(),'keep',extract(day from skate_priv.login_keep())::int,
  'log_since',(select min(start_at) from skate_priv.login_log),
  'rows',coalesce((select jsonb_agg(jsonb_build_object('n',a.name,'c',a.created_at,'l',s.last_login,'s',greatest(a.last_seen,p.last_seen),
    'on',coalesce(p.status in ('online','away') and p.last_seen>now()-interval '90 seconds',false),
    'lg',coalesce(s.logins,0),'os',round(coalesce(s.online_sec,0)),'ps',round(coalesce(s.play_sec,0)),'rg',coalesce(r.games,0),'rw',coalesce(r.wins,0)))
   from public.skate_accounts a
   left join (select lower(btrim(name)) k, sum(logins)::int logins, sum(online_sec) online_sec, sum(play_sec) play_sec, max(last_login) last_login from public.skate_stats group by 1) s on s.k=a.name_key
   left join public.skate_presence p on p.player_key=a.name_key
   left join public.skate_rank r on r.name_key=a.name_key),'[]'::jsonb));
end $$;

-- Riwayat login: satu pemain (p_target), atau semua pemain pada satu rentang waktu (p_from sampai sebelum p_to, paling lama 7 hari).
create or replace function public.skate_admin_logins(p_admin_name text, p_admin_token text, p_target text default null, p_from timestamptz default null, p_to timestamptz default null) returns jsonb
 language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
declare t text:=lower(btrim(coalesce(p_target,''))); r jsonb; n bigint;
begin
 if not skate_priv.is_admin(p_admin_name,p_admin_token) then return jsonb_build_object('ok',false,'err','forbidden'); end if;
 if t='' and (p_from is null or p_to is null or p_to<=p_from or p_to>p_from+interval '7 days') then return jsonb_build_object('ok',false,'err','invalid'); end if;
 select coalesce(jsonb_agg(jsonb_build_object('n',a.name,'a',q.start_at,'b',q.last_at,'ps',round(q.play_sec)) order by q.start_at desc),'[]'::jsonb), max(q.tot)
  into r, n from (select l.*, count(*) over() tot from skate_priv.login_log l where l.last_at>=now()-skate_priv.login_keep()
    and case when t<>'' then l.name_key=t else l.start_at>=p_from and l.start_at<p_to end order by l.start_at desc limit 500) q
  join public.skate_accounts a on a.name_key=q.name_key;
 return jsonb_build_object('ok',true,'list',r,'total',coalesce(n,0),'since',(select min(start_at) from skate_priv.login_log));
end $$;
revoke all on function public.skate_admin_report(text,text), public.skate_admin_logins(text,text,text,timestamptz,timestamptz) from public;
grant execute on function public.skate_admin_report(text,text), public.skate_admin_logins(text,text,text,timestamptz,timestamptz) to anon, authenticated;

-- JADWAL HAPUS, tiap malam 03.17 WIB, supaya janji di halaman privasi tetap ditepati walau tidak ada pemain yang masuk:
-- catatan login lewat 30 hari, dan laporan pemain yang sudah ditangani lewat 90 hari. Memakai pg_cron, ekstensi bawaan Supabase.
-- Kalau jadwal gagal dipasang, bagian lain tetap terpasang dan muncul peringatan. Cek: select jobname,schedule,active from cron.job;
do $jadwal$ begin
 create extension if not exists pg_cron;
 perform cron.schedule('skate-hapus-catatan-lama','17 20 * * *',$c$delete from skate_priv.login_log where last_at<now()-interval '30 days'; delete from skate_priv.reports where handled_at<now()-interval '90 days'$c$);
exception when others then raise warning 'jadwal hapus belum terpasang: %', sqlerrm; end $jadwal$;

