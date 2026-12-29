-- UNDANGAN DIVA SKATE: siapa membagikan game, dan akun baru yang datang dari ajakannya (untuk sayembara).
-- Terpasang 29 Des 2026 dengan persetujuan RIFKI (2 hari, 3 lomba). Butuh yang sudah ada: skate_accounts, skate_stats, skate_priv.rank_auth, skate_priv.is_admin, skate_priv.login_log (v2.25).
-- Tidak mengubah fungsi atau tabel lama. Mundur: supabase-undangan-mundur.sql.
--
-- Yang dicatat, hanya untuk pemain yang masuk akun:
--   kode undangan acak (dibuat saat BAGIKAN dibuka pertama kali), jumlah tombol bagikan ditekan per hari,
--   dan untuk akun baru yang memakai kode: siapa pengajaknya, kapan bergabung, jumlah lomba selesai, dan di berapa hari berbeda.
-- Tidak ada IP, jenis HP, lokasi, nomor, tujuan pesan, atau catatan tentang orang yang tidak membuat akun.
-- Dihapus sendiri 180 hari setelah akun bergabung, atau saat akunnya dihapus (angka 180 ada di invite_keep).

create or replace function skate_priv.invite_keep() returns interval language sql immutable set search_path to 'pg_catalog' as $$ select interval '180 days' $$;

-- SYARAT UNDANGAN SAH, satu tempat. Ganti: update skate_priv.invite_conf set min_days=2, min_races=3;  (0 dan 0 = cukup membuat akun)
create table if not exists skate_priv.invite_conf(id boolean primary key default true check(id), min_days int not null check(min_days between 0 and 10), min_races int not null check(min_races between 0 and 20));
insert into skate_priv.invite_conf(min_days,min_races) values(2,3) on conflict do nothing;

create table if not exists skate_priv.invite_codes(
  name_key text primary key references public.skate_accounts(name_key) on delete cascade on update cascade,
  code text not null unique, created_at timestamptz not null default now(), last_at timestamptz not null default now());
create table if not exists skate_priv.invite_press(
  name_key text not null references public.skate_accounts(name_key) on delete cascade on update cascade,
  day date not null, n int not null default 1, last_at timestamptz not null default now(), primary key(name_key,day));
create table if not exists skate_priv.invites(
  invitee_key text primary key references public.skate_accounts(name_key) on delete cascade on update cascade,
  inviter_key text not null references public.skate_accounts(name_key) on delete cascade on update cascade,
  via text not null check(via in ('link','kode')), created_at timestamptz not null default now(),
  races int not null default 0, days int not null default 0, last_race timestamptz,
  near boolean not null default false,          -- dibuat tidak lama sesudah pengajaknya keluar dari game (tanda saja)
  cancelled_at timestamptz, check(invitee_key<>inviter_key));
create index if not exists invites_inviter_idx on skate_priv.invites(inviter_key,created_at);
create index if not exists invites_created_idx on skate_priv.invites(created_at);
do $$ declare t text; begin foreach t in array array['invite_conf','invite_codes','invite_press','invites'] loop
 execute format('alter table skate_priv.%I enable row level security',t); execute format('revoke all on skate_priv.%I from public, anon, authenticated',t); end loop; end $$;

create or replace function skate_priv.invite_valid(i skate_priv.invites) returns boolean language sql stable security definer set search_path to 'pg_catalog' as $$
 select i.cancelled_at is null and i.days>=c.min_days and i.races>=c.min_races from skate_priv.invite_conf c $$;
create or replace function skate_priv.invite_norm(c text) returns text language sql immutable set search_path to 'pg_catalog' as $$
 select upper(regexp_replace(coalesce(c,''),'[^A-Za-z0-9]','','g')) $$;
create or replace function skate_priv.invite_clean() returns void language sql security definer set search_path to 'pg_catalog' as $$
 delete from skate_priv.invites where created_at<now()-skate_priv.invite_keep();
 delete from skate_priv.invite_press where last_at<now()-skate_priv.invite_keep();
 delete from skate_priv.invite_codes where last_at<now()-skate_priv.invite_keep() $$;
revoke all on function skate_priv.invite_keep(), skate_priv.invite_valid(skate_priv.invites), skate_priv.invite_norm(text), skate_priv.invite_clean() from public, anon, authenticated;

-- Kode milikku + jumlah teman yang bergabung lewat ajakanku. Kode acak 6 huruf/angka tanpa O 0 I 1 L, tidak memuat nama akun.
create or replace function public.skate_invite_mine(p_name text, p_token text) returns jsonb
 language plpgsql security definer set search_path to 'public','extensions','pg_temp' as $$
declare k text:=skate_priv.rank_auth(p_name,p_token); c text; b bytea; abc constant text:='ABCDEFGHJKMNPQRSTUVWXYZ23456789'; j int;
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 for t in 1..20 loop
  select code into c from skate_priv.invite_codes where name_key=k; exit when c is not null;
  b:=gen_random_bytes(6); c:=''; for j in 0..5 loop c:=c||substr(abc,1+get_byte(b,j)%length(abc),1); end loop;
  insert into skate_priv.invite_codes(name_key,code) values(k,c) on conflict do nothing; c:=null;
 end loop;
 if c is null then return jsonb_build_object('ok',false,'err','retry'); end if;
 return (select jsonb_build_object('ok',true,'code',c,'n',count(*) filter(where cancelled_at is null),'v',count(*) filter(where skate_priv.invite_valid(i)),
   'd',(select min_days from skate_priv.invite_conf),'r',(select min_races from skate_priv.invite_conf)) from skate_priv.invites i where inviter_key=k);
end $$;

-- Tombol bagikan ditekan (terkirim atau tidaknya tidak bisa diketahui).
create or replace function public.skate_invite_press(p_name text, p_token text) returns jsonb
 language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare k text:=skate_priv.rank_auth(p_name,p_token);
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 insert into skate_priv.invite_press as x(name_key,day) values(k,(now() at time zone 'Asia/Jakarta')::date)
  on conflict(name_key,day) do update set n=least(x.n+1,999), last_at=now();
 update skate_priv.invite_codes set last_at=now() where name_key=k;
 return jsonb_build_object('ok',true);
end $$;

-- Memeriksa kode sebelum akun dibuat. Tidak menyebut milik siapa.
create or replace function public.skate_invite_check(p_code text) returns jsonb
 language sql stable security definer set search_path to 'pg_catalog' as $$
 select jsonb_build_object('ok',true,'known',exists(select 1 from skate_priv.invite_codes where code=skate_priv.invite_norm(p_code))) $$;

-- Dipanggil sekali sesudah akun baru dibuat. Server yang memutuskan: akun berumur kurang dari 1 hari, lebih baru dari kodenya, bukan kode sendiri, dan hanya sekali.
create or replace function public.skate_invite_use(p_name text, p_token text, p_code text, p_via text default 'kode') returns jsonb
 language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare k text:=skate_priv.rank_auth(p_name,p_token); c skate_priv.invite_codes; made timestamptz; seen timestamptz;
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 select * into c from skate_priv.invite_codes where code=skate_priv.invite_norm(p_code);
 if not found then return jsonb_build_object('ok',false,'err','code'); end if;
 if c.name_key=k then return jsonb_build_object('ok',false,'err','self'); end if;
 select created_at into made from public.skate_accounts where name_key=k;
 if made<now()-interval '1 day' or made<c.created_at then return jsonb_build_object('ok',false,'err','old'); end if;
 select max(last_at) into seen from skate_priv.login_log where name_key=c.name_key;
 insert into skate_priv.invites(invitee_key,inviter_key,via,created_at,near)
  values(k,c.name_key,case when p_via='link' then 'link' else 'kode' end,made,coalesce(seen between made-interval '10 minutes' and made-interval '20 seconds' and seen<now()-interval '45 seconds',false))
  on conflict(invitee_key) do nothing;
 if not found then return jsonb_build_object('ok',false,'err','already'); end if;
 perform skate_priv.invite_clean();
 return jsonb_build_object('ok',true);
end $$;

-- Satu lomba selesai. Hanya disimpan untuk akun yang datang dari undangan; akun lain dijawab more=false dan tidak dicatat.
-- Dibatasi: satu per 20 detik, dan gamenya harus terlihat terbuka di server 2 menit terakhir. Berhenti di 20 lomba dan 10 hari.
create or replace function public.skate_invite_race(p_name text, p_token text) returns jsonb
 language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare k text:=skate_priv.rank_auth(p_name,p_token); i skate_priv.invites; hari date:=(now() at time zone 'Asia/Jakarta')::date; baru boolean;
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 select * into i from skate_priv.invites where invitee_key=k for update;
 if not found or (i.races>=20 and i.days>=10) then return jsonb_build_object('ok',true,'more',false); end if;
 if i.last_race>now()-interval '20 seconds' or not exists(select 1 from skate_priv.login_log where name_key=k and last_at>now()-interval '2 minutes') then return jsonb_build_object('ok',true,'more',true); end if;
 baru:=i.last_race is null or (i.last_race at time zone 'Asia/Jakarta')::date<hari;
 update skate_priv.invites set races=least(races+1,20), days=least(days+baru::int,10), last_race=now() where invitee_key=k;
 return jsonb_build_object('ok',true,'more',true);
end $$;

-- ADMIN: daftar pengajak. n nama, p tombol ditekan, pl terakhir ditekan, a akun, v sah, x dibatalkan, t akun terakhir bergabung, w akun yang punya tanda.
create or replace function skate_priv.invite_rows(p_inviter text, p_from timestamptz, p_to timestamptz)
 returns table(inviter text, n text, t timestamptz, via text, races int, days int, lr timestamptz, ps numeric, st timestamptz, g boolean, v boolean, x boolean, w text[])
 language sql stable security definer set search_path to 'public','pg_temp' as $$
 select i.inviter_key, a.name, i.created_at, i.via, i.races, i.days, i.last_race, round(coalesce(s.ps,0)), a.last_seen, a.google_sub is not null, skate_priv.invite_valid(i), i.cancelled_at is not null,
  array_remove(array[
   case when exists(select 1 from skate_priv.invites j where j.inviter_key=i.inviter_key and j.invitee_key<>i.invitee_key and j.created_at between i.created_at-interval '10 minutes' and i.created_at+interval '10 minutes') then 'rapat' end,
   case when i.near then 'dekat' end,
   case when coalesce(s.ps,0)<60 and i.races=0 and i.created_at<now()-interval '1 day' then 'diam' end,
   case when exists(select 1 from skate_priv.invites j where j.inviter_key=i.inviter_key and j.invitee_key<>i.invitee_key and length(regexp_replace(i.invitee_key,'[^a-z]','','g'))>=3
     and regexp_replace(j.invitee_key,'[^a-z]','','g')=regexp_replace(i.invitee_key,'[^a-z]','','g')) then 'mirip' end],null)
 from skate_priv.invites i join public.skate_accounts a on a.name_key=i.invitee_key
 left join lateral (select sum(play_sec) ps from public.skate_stats where lower(btrim(name))=i.invitee_key) s on true
 where (p_inviter is null or i.inviter_key=p_inviter) and i.created_at>=coalesce(p_from,'-infinity') and i.created_at<coalesce(p_to,'infinity') $$;
revoke all on function skate_priv.invite_rows(text,timestamptz,timestamptz) from public, anon, authenticated;

create or replace function public.skate_admin_invites(p_admin_name text, p_admin_token text, p_from timestamptz default null, p_to timestamptz default null) returns jsonb
 language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
begin
 if not skate_priv.is_admin(p_admin_name,p_admin_token) then return jsonb_build_object('ok',false,'err','forbidden'); end if;
 return jsonb_build_object('ok',true,'now',now(),'keep',extract(day from skate_priv.invite_keep())::int,
  'd',(select min_days from skate_priv.invite_conf),'r',(select min_races from skate_priv.invite_conf),
  'rows',coalesce((select jsonb_agg(jsonb_build_object('n',a.name,'p',coalesce(p.n,0),'pl',p.l,'a',coalesce(q.a,0),'v',coalesce(q.v,0),'x',coalesce(q.x,0),'t',q.t,'w',coalesce(q.w,0)))
   from public.skate_accounts a
   left join (select r.inviter k, count(*) filter(where not r.x) a, count(*) filter(where r.v) v, count(*) filter(where r.x) x, max(r.t) t, count(*) filter(where cardinality(r.w)>0 and not r.x) w
     from skate_priv.invite_rows(null,p_from,p_to) r group by 1) q on q.k=a.name_key
   left join (select name_key k, sum(z.n)::int n, max(last_at) l from skate_priv.invite_press z
     where day>=coalesce((p_from at time zone 'Asia/Jakarta')::date,'-infinity') and day<=coalesce(((p_to-interval '1 second') at time zone 'Asia/Jakarta')::date,'infinity') group by 1) p on p.k=a.name_key
   where p.k is not null or q.k is not null),'[]'::jsonb));
end $$;

-- ADMIN: akun di balik angka satu pengajak.
create or replace function public.skate_admin_invited(p_admin_name text, p_admin_token text, p_inviter text, p_from timestamptz default null, p_to timestamptz default null) returns jsonb
 language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
begin
 if not skate_priv.is_admin(p_admin_name,p_admin_token) then return jsonb_build_object('ok',false,'err','forbidden'); end if;
 return jsonb_build_object('ok',true,'list',coalesce((select jsonb_agg(to_jsonb(r)-'inviter' order by r.t desc) from skate_priv.invite_rows(lower(btrim(coalesce(p_inviter,''))),p_from,p_to) r),'[]'::jsonb));
end $$;

-- ADMIN: membatalkan satu undangan, atau mengembalikannya (p_cancel=false). Akun pemainnya tidak disentuh.
create or replace function public.skate_admin_invite_cancel(p_admin_name text, p_admin_token text, p_invitee text, p_cancel boolean) returns jsonb
 language plpgsql security definer set search_path to 'public','pg_temp' as $$
begin
 if not skate_priv.is_admin(p_admin_name,p_admin_token) then return jsonb_build_object('ok',false,'err','forbidden'); end if;
 update skate_priv.invites set cancelled_at=case when coalesce(p_cancel,true) then coalesce(cancelled_at,now()) end where invitee_key=lower(btrim(coalesce(p_invitee,'')));
 if not found then return jsonb_build_object('ok',false,'err','notfound'); end if;
 return jsonb_build_object('ok',true);
end $$;

do $$ declare f text; begin foreach f in array array['skate_invite_mine(text,text)','skate_invite_press(text,text)','skate_invite_check(text)','skate_invite_use(text,text,text,text)','skate_invite_race(text,text)',
 'skate_admin_invites(text,text,timestamptz,timestamptz)','skate_admin_invited(text,text,text,timestamptz,timestamptz)','skate_admin_invite_cancel(text,text,text,boolean)'] loop
 execute 'revoke all on function public.'||f||' from public'; execute 'grant execute on function public.'||f||' to anon, authenticated'; end loop; end $$;

-- Hapus otomatis tiap malam 03.27 WIB. Kalau gagal dipasang, bagian lain tetap jalan dan penghapusan tetap terjadi tiap ada undangan baru.
do $jadwal$ begin
 perform cron.schedule('skate-hapus-undangan-lama','27 20 * * *','select skate_priv.invite_clean()');
exception when others then raise warning 'jadwal hapus undangan belum terpasang: %', sqlerrm; end $jadwal$;
