-- MUNDUR: mengembalikan 6 fungsi lama dan izin gambar chat persis seperti 28 Des 2026. Tabel blokir dan laporan sengaja dibiarkan, supaya laporan tidak hilang.

drop policy if exists "DIVA chat media upload" on storage.objects;
create policy "DIVA chat media upload" on storage.objects for insert to anon,authenticated with check (bucket_id='skate-chat-media');
drop policy if exists "DIVA chat media public read" on storage.objects;
create policy "DIVA chat media public read" on storage.objects for select to anon,authenticated using (bucket_id='skate-chat-media');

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
    where sender_key=k or target_key=k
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
    where (sender_key=k and target_key=tk) or (sender_key=tk and target_key=k)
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

  delete from public.skate_direct_messages
   where (lower(sender_key)=me_key and lower(target_key)=v_target_key)
      or (lower(sender_key)=v_target_key and lower(target_key)=me_key);

  return jsonb_build_object('ok',true);
end;
$function$;

-- MUNDUR STATISTIK PEMAIN: skate_track_activity kembali persis seperti di server 28 Des 2026, fungsi laporan admin dicabut.
-- Catatan login yang sudah ada dibiarkan selama jadwal hapus 30 hari masih berjalan. Tanpa jadwal itu, tabelnya ikut dihapus supaya tidak tersimpan selamanya.
CREATE OR REPLACE FUNCTION public.skate_track_activity(p_name text, p_token text, p_login boolean, p_online numeric, p_play numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
                  declare n text := left(trim(p_name), 16);
                  begin
                    if n is null or length(n) = 0 then return jsonb_build_object('ok', false, 'err', 'invalid'); end if;
                      if not public.skate_stats_valid(n, p_token) then return jsonb_build_object('ok', false, 'err', 'session'); end if;
                        insert into public.skate_stats (name, logins, online_sec, play_sec, last_login, updated_at)
                          values (n,
                                    case when coalesce(p_login, false) then 1 else 0 end,
                                              least(greatest(coalesce(p_online, 0), 0), 120),
                                                        least(greatest(coalesce(p_play, 0), 0), 120),
                                                                  case when coalesce(p_login, false) then now() else null end,
                                                                            now())
                                                                              on conflict (name) do update set
                                                                                  logins = public.skate_stats.logins + excluded.logins,
                                                                                      online_sec = public.skate_stats.online_sec + excluded.online_sec,
                                                                                          play_sec = public.skate_stats.play_sec + excluded.play_sec,
                                                                                              last_login = coalesce(excluded.last_login, public.skate_stats.last_login),
                                                                                                  updated_at = now();
                                                                                                    return jsonb_build_object('ok', true);
                                                                                                    end;
                                                                                                    $function$;
drop function if exists public.skate_admin_report(text,text);
drop function if exists public.skate_admin_logins(text,text,text,timestamptz,timestamptz);
drop function if exists skate_priv.login_mark(text,numeric), skate_priv.is_admin(text,text), skate_priv.login_keep();
do $m$ declare ada boolean:=false; begin
 if to_regclass('cron.job') is not null then execute $q$select exists(select 1 from cron.job where jobname='skate-hapus-catatan-lama' and active)$q$ into ada; end if;
 if not ada then drop table if exists skate_priv.login_log; end if; end $m$;

