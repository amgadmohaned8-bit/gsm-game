-- The third tifo style: a stand covered in held-up sheets, painted seat by seat.
--
-- The column already carries a check for the two printed styles. This widens that check to
-- include 'sheets' and leaves every existing row exactly as it is: nothing is rewritten, and a
-- row that says 'cloth' or 'cutout' keeps saying it.
--
-- Review before running. Not applied to any database.
begin;

alter table public.stadium_tifos drop constraint if exists stadium_tifos_style_check;

alter table public.stadium_tifos
  add constraint stadium_tifos_style_check check (style in ('cloth', 'cutout', 'sheets'));

commit;
