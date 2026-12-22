-- 074: the manager directory is read through manager_contracts' own rules.
--
-- manager_directory is a view over manager_contracts. A view runs with the rights of the role
-- that owns it unless security_invoker is set, so selecting from it returned every manager in
-- the game - user id, name, avatar, club and league - while manager_contracts itself lets a
-- manager read only his own row. The app only ever wants the members of his own room
-- (lib/football/rooms.ts) and filters on the client, so nothing needs the wider read.
--
-- supabase/schema-baseline.sql carried a bare table of the same name as well as the view. Both
-- cannot exist in one schema; the view is the live object, so that duplicate entry has been
-- removed from the baseline. This file checks what is really there before touching it, so it is
-- safe on a project where the object is a table.
--
-- Safe to run again. Rollback:
--   alter view public.manager_directory reset (security_invoker);

do $$
declare kind "char";
begin
  select c.relkind into kind
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'manager_directory';
  if kind = 'v' then
    execute 'alter view public.manager_directory set (security_invoker = true)';
  elsif kind is null then
    raise notice 'public.manager_directory does not exist: nothing to do';
  else
    -- a table cannot carry security_invoker; its own RLS policies decide what is readable
    raise notice 'public.manager_directory is not a view (relkind %): left alone', kind;
  end if;
end $$;
