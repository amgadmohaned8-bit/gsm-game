-- The style belongs to the artwork of one stand, not to the whole stadium:
-- a club can hang two cloths and a cut-out in the same match.
begin;

alter table public.stadium_tifos
  add column if not exists style text not null default 'cloth'
  check (style in ('cloth', 'cutout'));

commit;
