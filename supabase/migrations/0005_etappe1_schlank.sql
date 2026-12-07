-- KK Home · Etappe 1 "schlank": Rewe/Aldi im Einkauf, Kalorien pro Gericht, KI-Wochenplan, Barcode-Produkte
-- Im Supabase-Dashboard unter "SQL Editor" einmal komplett ausführen. Mehrfaches Ausführen schadet nicht.
-- Es wird nichts gelöscht: Tabellen und Spalten, die die App nicht mehr nutzt, bleiben einfach liegen.

-- ───────────── Einkauf: Laden pro Eintrag ─────────────
-- 'Rewe', 'Aldi' oder null (= egal, taucht in beiden Läden auf)
alter table shopping_items add column if not exists store text;

-- ───────────── Gerichte: Nährwerte pro Portion ─────────────
alter table recipes add column if not exists kcal numeric(7, 1);
alter table recipes add column if not exists protein numeric(6, 1);
alter table recipes add column if not exists carbs numeric(6, 1);
alter table recipes add column if not exists fat numeric(6, 1);
-- woher die Werte kommen: 'ai' (Schätzung), 'scan' (aus gescannten Zutaten berechnet), 'manual'
alter table recipes add column if not exists nutrition_source text;
-- gescannte Zutaten für die genaue Berechnung:
-- [{"barcode":"...","name":"...","grams":250,"kcal_100":120,"protein_100":20,"carbs_100":1,"fat_100":4}]
alter table recipes add column if not exists nutrition_items jsonb not null default '[]';

-- ───────────── Wochenplan: Herkunft eines Eintrags ─────────────
-- 'manual' (selbst gewählt) oder 'ai' (von Claude aufgefüllt)
alter table meal_plan add column if not exists source text not null default 'manual';

-- ───────────── Gescannte Produkte (Open Food Facts + eigene) ─────────────
create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default my_household_id() references households (id) on delete cascade,
  barcode text,
  name text not null,
  brand text,
  kcal_100 numeric(7, 1),     -- pro 100 g bzw. 100 ml
  protein_100 numeric(6, 1),
  carbs_100 numeric(6, 1),
  fat_100 numeric(6, 1),
  unit text not null default 'g', -- 'g' oder 'ml'
  package_size numeric(8, 1),     -- z. B. 500 (g)
  store text,                     -- 'Rewe', 'Aldi' oder null
  category text,                  -- Bereich im Einkauf, z. B. 'Kühlregal'
  source text not null default 'off', -- 'off' (Open Food Facts) oder 'manual'
  created_by uuid default auth.uid() references profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists products_household_barcode on products (household_id, barcode) where barcode is not null;

alter table products enable row level security;
drop policy if exists "Haushalt" on products;
create policy "Haushalt" on products for all
  using (household_id = my_household_id()) with check (household_id = my_household_id());

do $$ begin
  alter publication supabase_realtime add table products;
exception when duplicate_object then null; end $$;
