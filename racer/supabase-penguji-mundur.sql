-- Mundur dari supabase-penguji.sql. Daftar penguji dan petunjuknya ikut terhapus. Fungsi lain tidak tersentuh.
do $$ begin perform cron.unschedule('skate-penguji-bersih'); exception when others then null; end $$;
delete from public.skate_notifications where actor_name='#penguji';
drop function if exists public.skate_tester_join(text,text,text,boolean), public.skate_tester_leave(text,text), public.skate_tester_opened(text,text), public.skate_tester_me(text,text,boolean),
 public.skate_admin_tester(text,text,integer), public.skate_admin_tester_set(text,text,text,text[],text[]), public.skate_admin_tester_announce(text,text,text,text,text,boolean), public.skate_admin_tester_undo(text,text,bigint),
 skate_priv.tester_kabar(text[],text,text,text), skate_priv.tester_clean(), skate_priv.tester_gmail(text), skate_priv.tester_ok(text);
drop table if exists skate_priv.tester_msgs, skate_priv.testers, skate_priv.tester_conf;
