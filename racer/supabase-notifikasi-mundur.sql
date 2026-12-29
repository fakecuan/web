-- MUNDUR NOTIFIKASI REKOR DAN PENGUMUMAN: menghapus jadwal, fungsi, pilihan pemain, dan notifikasi rekor/pengumuman. Tulisan di Pemberitahuan tetap ada.
do $$ begin perform cron.unschedule('skate-notif-rekor'); exception when others then raise notice 'jadwal: %', sqlerrm; end $$;
CREATE OR REPLACE FUNCTION public.skate_notifications_list(p_name text, p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare k text:=lower(btrim(coalesce(p_name,''))); result jsonb;
begin
 if not exists(select 1 from public.skate_accounts where name_key=k and p_token=any(tokens)) then
   return jsonb_build_object('ok',false,'err','session');
 end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',id,'kind',kind,'sender',actor_name,'title',title,'preview',preview,'created_at',created_at
 ) order by created_at desc),'[]'::jsonb)
 into result from public.skate_notifications where recipient_key=k and read_at is null
 and created_at>now()-interval '90 days';
 return jsonb_build_object('ok',true,'list',result);
end; $function$;
drop function if exists public.skate_notif_pref(text,text,boolean,boolean), public.skate_admin_announce(text,text,text,text,text,boolean,text[],text,boolean), public.skate_admin_announce_undo(text,text,bigint), public.skate_admin_notif(text,text,boolean),
 skate_priv.notif_tick(timestamptz), skate_priv.rec_top(), skate_priv.rec_label(text), skate_priv.rec_fmt(numeric), skate_priv.notif_awake(timestamptz);
drop table if exists skate_priv.announces, skate_priv.rec_wait, skate_priv.rec_state, skate_priv.notif_pref, skate_priv.notif_conf;
delete from public.skate_notifications where kind in ('record','announce');
alter table public.skate_notifications drop constraint if exists skate_notifications_kind_check;
alter table public.skate_notifications add constraint skate_notifications_kind_check check(kind = any(array['message','testimonial','follow','report']));
drop index if exists public.skate_notifications_ref_idx;
alter table public.skate_notifications drop column if exists ref;
