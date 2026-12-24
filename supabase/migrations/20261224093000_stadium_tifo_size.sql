-- How much of the tier a tifo covers: one number per stand, both styles.
--
-- 1.00 is the size every tifo had before this column existed (the cloth spans the whole tier and a
-- cut-out is scaled to the stand), so existing rows keep their look with no backfill. The floor is
-- below anything the screen offers: the control stops at 0.50 for a cloth and 0.35 for a cut-out,
-- and the check keeps a bad value out even if the UI is bypassed.
begin;

alter table public.stadium_tifos
  add column if not exists size numeric(4,2) not null default 1.00
  check (size >= 0.35 and size <= 1.00);

commit;
