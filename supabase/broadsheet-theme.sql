-- Migrazione: tema "Broadsheet" (idempotente).
-- Aggiunge broadsheet e broadsheet-light ai valori ammessi, mantenendo
-- tutti quelli già presenti sul database (compreso 'tabellone').
alter table settings drop constraint if exists settings_theme_check;
alter table settings add constraint settings_theme_check check (
  theme in (
    'classic', 'lane', 'regulation', 'impact', 'broadcast', 'poster', 'magazine', 'tabellone', 'broadsheet',
    'classic-light', 'lane-light', 'regulation-light', 'impact-light',
    'broadcast-light', 'poster-light', 'magazine-light', 'tabellone-light', 'broadsheet-light'
  )
);
notify pgrst, 'reload schema';
