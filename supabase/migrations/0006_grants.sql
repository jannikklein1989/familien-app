-- Neuere Supabase-Projekte geben Tabellen nicht mehr automatisch für die Data API frei.
-- Ohne diese Rechte antwortet die API mit 403 (permission denied), obwohl RLS-Regeln existieren.
-- Nur für eingeloggte Nutzer; RLS (my_household_id) begrenzt weiterhin auf den eigenen Haushalt.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
