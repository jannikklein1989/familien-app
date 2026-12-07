import type { Nutrition, NutritionItem, Product, Recipe } from './types'

/**
 * Portionen, für die ihr kocht: 2 Erwachsene + Kind (3 Jahre ≈ halbe Portion).
 * Wird beim Einkauf zum Hochrechnen der Rezeptmengen genutzt und lässt sich dort anpassen.
 */
export const FAMILY_PORTIONS = 2.5
export const FAMILY_LABEL = '2 Erw. + Kind'

const r1 = (n: number) => Math.round(n * 10) / 10

/** Nährwerte pro Portion aus gescannten Zutaten */
export function perPortion(items: NutritionItem[], servings: number | null | undefined): Nutrition {
  const s = servings && servings > 0 ? servings : 1
  const sum = (k: 'kcal_100' | 'protein_100' | 'carbs_100' | 'fat_100') => {
    const known = items.filter((i) => i[k] != null)
    if (!known.length) return null
    return r1(known.reduce((acc, i) => acc + (i[k]! * i.grams) / 100, 0) / s)
  }
  return { kcal: sum('kcal_100') == null ? null : Math.round(sum('kcal_100')!), protein: sum('protein_100'), carbs: sum('carbs_100'), fat: sum('fat_100') }
}

export function hasNutrition(r: Pick<Recipe, 'kcal'>): boolean {
  return r.kcal != null && r.kcal > 0
}

/** "≈ 620 kcal" bei KI-Schätzung, sonst "620 kcal" */
export function kcalLabel(r: Pick<Recipe, 'kcal' | 'nutrition_source'>): string {
  if (!hasNutrition(r)) return ''
  return `${r.nutrition_source === 'ai' ? '≈ ' : ''}${Math.round(r.kcal!)} kcal`
}

export function macroLabel(r: Pick<Recipe, 'protein' | 'carbs' | 'fat'>): string {
  const p = (n: number | null | undefined, l: string) => (n != null ? `${Math.round(n)} g ${l}` : '')
  return [p(r.protein, 'Eiweiß'), p(r.carbs, 'KH'), p(r.fat, 'Fett')].filter(Boolean).join(' · ')
}

export const SOURCE_LABEL: Record<string, string> = {
  ai: 'KI-Schätzung, Richtwert',
  scan: 'aus gescannten Zutaten berechnet',
  manual: 'selbst eingetragen',
}

/** Durchschnitt kcal pro Portion für eine Liste von Gerichten (nur die mit Werten) */
export function avgKcal(recipes: Pick<Recipe, 'kcal'>[]): number | null {
  const k = recipes.filter(hasNutrition)
  if (!k.length) return null
  return Math.round(k.reduce((a, r) => a + r.kcal!, 0) / k.length)
}

/* ───────────── Open Food Facts ───────────── */

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? r1(n) : null
}

/** Antwort der Open-Food-Facts-API (v2) in ein Produkt übersetzen. null = nicht gefunden. */
export function parseOff(barcode: string, json: unknown): Omit<Product, 'id' | 'created_at'> | null {
  const j = json as { status?: number; product?: Record<string, unknown> } | null
  const p = j?.product
  if (!p || j?.status === 0) return null
  const n = (p.nutriments ?? {}) as Record<string, unknown>
  const name = String(p.product_name_de || p.product_name || p.generic_name_de || p.generic_name || '').trim()
  if (!name) return null
  const unitRaw = String(p.product_quantity_unit ?? (String(p.quantity ?? '').match(/ml|l\b/i) ? 'ml' : 'g')).toLowerCase()
  let kcal = num(n['energy-kcal_100g'])
  if (kcal == null && num(n['energy_100g']) != null) kcal = r1(num(n['energy_100g'])! / 4.184) // kJ → kcal
  return {
    barcode,
    name,
    brand: String(p.brands ?? '').split(',')[0].trim() || null,
    kcal_100: kcal,
    protein_100: num(n.proteins_100g),
    carbs_100: num(n.carbohydrates_100g),
    fat_100: num(n.fat_100g),
    unit: unitRaw.startsWith('ml') || unitRaw === 'l' || unitRaw === 'cl' ? 'ml' : 'g',
    package_size: num(p.product_quantity),
    store: null,
    category: null,
    source: 'off',
  }
}

/** Produkt bei Open Food Facts nachschlagen (läuft direkt im Browser, kein Key nötig) */
export async function fetchOff(barcode: string): Promise<Omit<Product, 'id' | 'created_at'> | null> {
  const fields = 'product_name,product_name_de,generic_name,generic_name_de,brands,nutriments,quantity,product_quantity,product_quantity_unit'
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${fields}`, {
    signal: AbortSignal.timeout(10_000),
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Open Food Facts antwortet nicht (${res.status}).`)
  return parseOff(barcode, await res.json())
}

/** Nur Ziffern, 8 bis 14 Stellen (EAN-8, UPC, EAN-13, GTIN-14) */
export function cleanBarcode(s: string): string | null {
  const d = s.replace(/\D/g, '')
  return d.length >= 8 && d.length <= 14 ? d : null
}

export function productToItem(p: Pick<Product, 'barcode' | 'name' | 'brand' | 'kcal_100' | 'protein_100' | 'carbs_100' | 'fat_100'>, grams: number): NutritionItem {
  return {
    barcode: p.barcode, name: p.brand ? `${p.name} (${p.brand})` : p.name, grams,
    kcal_100: p.kcal_100, protein_100: p.protein_100, carbs_100: p.carbs_100, fat_100: p.fat_100,
  }
}
