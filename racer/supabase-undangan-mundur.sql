-- MUNDUR UNDANGAN: menghapus semua fungsi, jadwal, DAN CATATAN undangan. Unduh hasil sayembara dulu bila masih diperlukan.
do $$ begin perform cron.unschedule('skate-hapus-undangan-lama'); exception when others then raise notice 'jadwal: %', sqlerrm; end $$;
drop function if exists public.skate_invite_mine(text,text), public.skate_invite_press(text,text), public.skate_invite_check(text), public.skate_invite_use(text,text,text,text), public.skate_invite_race(text,text),
 public.skate_admin_invites(text,text,timestamptz,timestamptz), public.skate_admin_invited(text,text,text,timestamptz,timestamptz), public.skate_admin_invite_cancel(text,text,text,boolean);
drop function if exists skate_priv.invite_rows(text,timestamptz,timestamptz), skate_priv.invite_valid(skate_priv.invites), skate_priv.invite_norm(text), skate_priv.invite_clean();
drop table if exists skate_priv.invites, skate_priv.invite_press, skate_priv.invite_codes, skate_priv.invite_conf;
drop function if exists skate_priv.invite_keep();
