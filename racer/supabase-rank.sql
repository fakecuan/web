create table if not exists public.skate_rank(
 name_key text primary key references public.skate_accounts(name_key) on update cascade on delete cascade,
 tier int not null default 0 check(tier between 0 and 5), stars int not null default 0 check(stars>=0),
 games int not null default 0, wins int not null default 0, updated_at timestamptz not null default now());
create table if not exists public.skate_rank_queue(
 name_key text primary key references public.skate_accounts(name_key) on update cascade on delete cascade,
 name text not null, tier int not null, since timestamptz not null default now(), seen timestamptz not null default now());
create table if not exists public.skate_rank_match(
 code text primary key, tier int not null, solo boolean not null, players jsonb not null, created_at timestamptz not null default now());
create table if not exists public.skate_rank_entry(
 code text not null references public.skate_rank_match(code) on delete cascade,
 name_key text not null references public.skate_accounts(name_key) on update cascade on delete cascade,
 st text not null default 'open' check(st in('open','done','left')), place int, delta int, primary key(code,name_key));
create index if not exists skate_rank_entry_open on public.skate_rank_entry(name_key) where st='open';
create index if not exists skate_rank_entry_key on public.skate_rank_entry(name_key);
alter table public.skate_rank enable row level security;
alter table public.skate_rank_queue enable row level security;
alter table public.skate_rank_match enable row level security;
alter table public.skate_rank_entry enable row level security;
revoke all on public.skate_rank,public.skate_rank_queue,public.skate_rank_match,public.skate_rank_entry from anon,authenticated;

create or replace function skate_priv.rank_auth(p_name text,p_token text) returns text language sql stable security definer set search_path to 'public' as $$
 select name_key from public.skate_accounts where name_key=lower(btrim(coalesce(p_name,''))) and p_token=any(tokens) $$;

-- bintang: emblem tidak pernah turun, 5 bintang = naik emblem
create or replace function skate_priv.rank_apply(k text,d int,w boolean,g boolean) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r public.skate_rank; t0 int; s0 int; t int; s int;
begin
 insert into public.skate_rank(name_key) values(k) on conflict do nothing;
 select * into r from public.skate_rank where name_key=k for update;
 t0:=r.tier; s0:=r.stars; t:=t0; s:=greatest(0,s0+d);
 while t<5 and s>=5 loop s:=s-5; t:=t+1; end loop;
 update public.skate_rank set tier=t,stars=s,games=games+(g::int),wins=wins+(w::int),updated_at=now() where name_key=k;
 return jsonb_build_object('t0',t0,'s0',s0,'t',t,'s',s,'dl',d,'up',t>t0);
end $$;

-- balapan yang ditinggal lebih dari 12 menit
create or replace function skate_priv.rank_settle(k text) returns void language plpgsql security definer set search_path to 'public' as $$
declare e record;
begin
 for e in select x.code,m.solo from public.skate_rank_entry x join public.skate_rank_match m using(code)
  where x.name_key=k and x.st='open' and m.created_at<now()-(case when m.solo then interval '40 minutes' else interval '12 minutes' end) for update of x loop
  update public.skate_rank_entry set st='left',delta=case when e.solo then 0 else -1 end where code=e.code and name_key=k;
  if not e.solo then perform skate_priv.rank_apply(k,-1,false,true); end if;
 end loop;
end $$;

create or replace function skate_priv.rank_active(k text) returns jsonb language sql stable security definer set search_path to 'public' as $$
 select jsonb_build_object('code',m.code,'tier',m.tier,'solo',m.solo,'players',m.players,'age',round(extract(epoch from now()-m.created_at)))
 from public.skate_rank_entry e join public.skate_rank_match m using(code)
 where e.name_key=k and e.st='open' and (not m.solo or m.created_at>now()-interval '15 seconds') order by m.created_at desc limit 1 $$;

create or replace function public.skate_rank_get(p_name text,p_token text) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare k text:=skate_priv.rank_auth(p_name,p_token); r public.skate_rank; a jsonb;
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 perform skate_priv.rank_settle(k);
 select * into r from public.skate_rank where name_key=k;
 a:=skate_priv.rank_active(k); if (a->>'solo')::boolean then a:=null; end if;
 return jsonb_build_object('ok',true,'t',coalesce(r.tier,0),'s',coalesce(r.stars,0),'g',coalesce(r.games,0),'w',coalesce(r.wins,0),'match',a);
end $$;

-- 27 Des 2026: isi fungsi ini digantikan supabase-online-versi.sql (batas versi game). Kalau berkas ini dijalankan lagi, jalankan juga berkas itu sesudahnya.
create or replace function public.skate_rank_queue_poll(p_name text,p_token text,p_new boolean default false) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare k text:=skate_priv.rank_auth(p_name,p_token); a jsonb; nm text; tr int; q record; ks text[]; cd text; pj jsonb; w numeric; av int;
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 perform pg_advisory_xact_lock(771201);
 perform skate_priv.rank_settle(k);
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

create or replace function public.skate_rank_cancel(p_name text,p_token text) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare k text:=skate_priv.rank_auth(p_name,p_token);
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 delete from public.skate_rank_queue where name_key=k; return jsonb_build_object('ok',true);
end $$;

create or replace function public.skate_rank_finish(p_name text,p_token text,p_code text,p_place int) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare k text:=skate_priv.rank_auth(p_name,p_token); e public.skate_rank_entry; m public.skate_rank_match; p int:=p_place; d int; r jsonb; rk public.skate_rank;
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 if p is null or p<1 or p>6 then return jsonb_build_object('ok',false,'err','invalid'); end if;
 select * into m from public.skate_rank_match where code=p_code for update;
 if not found then return jsonb_build_object('ok',false,'err','nomatch'); end if;
 select * into e from public.skate_rank_entry where code=p_code and name_key=k for update;
 if not found then return jsonb_build_object('ok',false,'err','nomatch'); end if;
 if e.st<>'open' then select * into rk from public.skate_rank where name_key=k;
  return jsonb_build_object('ok',true,'again',true,'t0',rk.tier,'s0',rk.stars,'t',coalesce(rk.tier,0),'s',coalesce(rk.stars,0),'dl',coalesce(e.delta,0),'up',false,'place',e.place); end if;
 if now()-m.created_at<interval '85 seconds' then return jsonb_build_object('ok',false,'err','tooearly'); end if;
 -- satu peringkat hanya untuk satu pemain
 while p<6 and exists(select 1 from public.skate_rank_entry where code=p_code and place=p) loop p:=p+1; end loop;
 d:=case when p=1 then 2 when p<=3 then 1 when p>=5 then -1 else 0 end;
 update public.skate_rank_entry set st='done',place=p,delta=d where code=p_code and name_key=k;
 r:=skate_priv.rank_apply(k,d,p=1,true);
 return jsonb_build_object('ok',true,'place',p)||r;
end $$;

create or replace function public.skate_rank_leave(p_name text,p_token text,p_code text) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare k text:=skate_priv.rank_auth(p_name,p_token); s boolean; r jsonb;
begin
 if k is null then return jsonb_build_object('ok',false,'err','session'); end if;
 select m.solo into s from public.skate_rank_entry e join public.skate_rank_match m using(code) where e.code=p_code and e.name_key=k and e.st='open' for update of e;
 if not found then return jsonb_build_object('ok',false,'err','nomatch'); end if;
 update public.skate_rank_entry set st='left',delta=case when s then 0 else -1 end where code=p_code and name_key=k;
 if s then return jsonb_build_object('ok',true,'dl',0); end if;
 return jsonb_build_object('ok',true)||skate_priv.rank_apply(k,-1,false,true);
end $$;

create or replace function public.skate_rank_top() returns jsonb language sql stable security definer set search_path to 'public' as $$
 select jsonb_build_object('ok',true,'list',coalesce(jsonb_agg(jsonb_build_object('n',name,'t',tier,'s',stars,'w',wins) order by tier desc,stars desc,wins desc,u),'[]'::jsonb))
 from (select a.name,r.tier,r.stars,r.wins,r.updated_at u from public.skate_rank r join public.skate_accounts a using(name_key) where r.games>0 order by r.tier desc,r.stars desc,r.wins desc,r.updated_at limit 50) x $$;

revoke all on function skate_priv.rank_auth(text,text),skate_priv.rank_apply(text,int,boolean,boolean),skate_priv.rank_settle(text),skate_priv.rank_active(text) from public,anon,authenticated;
grant execute on function public.skate_rank_get(text,text),public.skate_rank_queue_poll(text,text,boolean),public.skate_rank_cancel(text,text),public.skate_rank_finish(text,text,text,int),public.skate_rank_leave(text,text,text),public.skate_rank_top() to anon,authenticated;
