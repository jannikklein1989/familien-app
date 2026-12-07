import { supabase } from './supabase'
import { normalizeAppliance } from './quick'
import type { MealPlanEntry, Recipe } from './types'

export interface AiNutrition { kcal: number; protein: number; carbs: number; fat: number }

export interface ImportedRecipe {
  title: string
  servings: number | null
  ingredients: string[]
  steps: string[]
  appliances: string[]
  notes: string | null
  url: string | null
  nutrition?: AiNutrition | null
}

export type RecipeDraft = Pick<Recipe, 'title' | 'url' | 'ingredients' | 'steps' | 'servings' | 'appliances' | 'notes' | 'kcal' | 'protein' | 'carbs' | 'fat' | 'nutrition_source'>

/** KI-Nährwerte in Rezeptfelder (gerundet, Quelle "ai") */
export function aiNutritionFields(n?: AiNutrition | null): Partial<Recipe> {
  if (!n || !(n.kcal > 0)) return {}
  const r = (x: number) => Math.round(x * 10) / 10
  return { kcal: Math.round(n.kcal), protein: r(n.protein), carbs: r(n.carbs), fat: r(n.fat), nutrition_source: 'ai' }
}

export function toDraft(r: ImportedRecipe): RecipeDraft {
  return {
    title: r.title, url: r.url, servings: r.servings, appliances: [...new Set(r.appliances.map(normalizeAppliance))], notes: r.notes,
    ingredients: r.ingredients.join('\n') || null, steps: r.steps.join('\n') || null,
    ...aiNutritionFields(r.nutrition),
  }
}

/** Fotos verkleinern (max. 1600 px, JPEG), spart Upload und Tokens. PDFs bleiben unverändert. */
export async function fileToPayload(file: File): Promise<{ data: string; media_type: string }> {
  if (file.type.startsWith('image/')) {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * scale)
    c.height = Math.round(bmp.height * scale)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    return { data: c.toDataURL('image/jpeg', 0.85).split(',')[1], media_type: 'image/jpeg' }
  }
  if (file.type !== 'application/pdf') throw new Error('Bitte ein PDF oder ein Foto wählen.')
  if (file.size > 10 * 1024 * 1024) throw new Error('Das PDF ist zu groß (max. 10 MB).')
  const buf = new Uint8Array(await file.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { data: btoa(bin), media_type: 'application/pdf' }
}

async function invoke<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase!.functions.invoke('recipe-import', { body })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const msg = ctx ? await ctx.json().then((j: { error?: string }) => j.error).catch(() => null) : null
    throw new Error(msg ?? error.message)
  }
  return data as T
}

export interface MealIdea {
  title: string
  teaser: string
  minutes: number | null
  servings: number | null
  appliances: string[]
  ingredients: string[]
  steps: string[]
  nutrition?: AiNutrition | null
}

/** Idee → neues Gericht für die Sammlung */
export function ideaToRecipe(i: MealIdea, extra: Partial<Recipe> = {}): Partial<Recipe> {
  return {
    title: i.title, ingredients: i.ingredients.join('\n') || null, steps: i.steps.join('\n') || null, servings: i.servings,
    appliances: [...new Set(i.appliances.map(normalizeAppliance))], notes: i.teaser || null, is_wish: false, is_favorite: false, wished_by: null,
    ...aiNutritionFields(i.nutrition), ...extra,
  }
}

/** Nährwerte pro Portion von Claude schätzen lassen (Richtwert) */
export async function estimateNutrition(r: Pick<Recipe, 'title' | 'ingredients' | 'servings'>): Promise<Partial<Recipe>> {
  if (supabase) {
    const n = await invoke<AiNutrition>({ mode: 'nutrition', title: r.title, ingredients: r.ingredients ?? '', servings: r.servings ?? null })
    return aiNutritionFields(n)
  }
  // Demo ohne KI: grobe Pauschale
  await new Promise((res) => setTimeout(res, 400))
  return aiNutritionFields({ kcal: 550, protein: 30, carbs: 50, fat: 22 })
}

export interface PlanDay {
  day: string
  recipe_id: string | null
  new_recipe: MealIdea | null
  reason: string
}

/** Leere Tage von Claude auffüllen lassen: Wünsche zuerst, abwechslungsreich, Kalorien im Blick */
export async function fillWeek(input: { days: string[]; recipes: Recipe[]; plan: MealPlanEntry[]; wish?: string }): Promise<PlanDay[]> {
  const { days, recipes, plan } = input
  const byId = new Map(recipes.map((r) => [r.id, r]))
  const lastPlanned = new Map<string, string>()
  for (const p of plan) if ((lastPlanned.get(p.recipe_id) ?? '') < p.day) lastPlanned.set(p.recipe_id, p.day)
  const min = days[0], max = days[days.length - 1]
  const week = plan.filter((p) => p.day >= addIso(min, -6) && p.day <= addIso(max, 6))
  if (supabase) {
    const res = await invoke<{ days: PlanDay[] }>({
      mode: 'plan', days, wish: input.wish ?? '',
      library: recipes.map((r) => ({
        id: r.id, title: r.title, kcal: r.kcal ?? null, protein: r.protein ?? null, appliances: r.appliances ?? [],
        wish: r.is_wish, fav: r.is_favorite, last: [r.last_cooked_at, lastPlanned.get(r.id)].filter(Boolean).sort().at(-1) ?? null,
      })),
      planned: week.map((p) => ({ day: p.day, title: byId.get(p.recipe_id)?.title ?? '?' })),
      recent: plan.filter((p) => p.day < min && p.day >= addIso(min, -14)).map((p) => byId.get(p.recipe_id)?.title).filter(Boolean),
    })
    return res.days
  }
  // Demo ohne KI: Wünsche zuerst, dann der Reihe nach aus der Sammlung, nichts doppelt in der Woche
  await new Promise((res) => setTimeout(res, 500))
  const used = new Set(week.map((p) => p.recipe_id))
  const pool = [...recipes].sort((a, b) => Number(b.is_wish) - Number(a.is_wish) || (lastPlanned.get(a.id) ?? '').localeCompare(lastPlanned.get(b.id) ?? ''))
  const out: PlanDay[] = []
  for (const day of days) {
    const r = pool.find((x) => !used.has(x.id))
    if (!r) break
    used.add(r.id)
    out.push({ day, recipe_id: r.id, new_recipe: null, reason: r.is_wish ? 'Wunsch' : 'lange nicht gegessen' })
  }
  return out
}

const addIso = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00`)
  x.setDate(x.getDate() + n)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

/** Neue Gerichtsideen von Claude, passend zu euren Geräten und ohne Doppelungen zur Bibliothek */
export async function fetchIdeas(input: { wish?: string; appliance?: string | null; known: string[] }): Promise<MealIdea[]> {
  if (supabase) {
    const res = await invoke<{ ideas: MealIdea[] }>({ mode: 'ideas', wish: input.wish ?? '', appliance: input.appliance ?? null, known: input.known.slice(0, 300) })
    return res.ideas.map((i) => ({ ...i, appliances: [...new Set(i.appliances.map(normalizeAppliance))] }))
  }
  // Demo ohne KI: feste Beispiele
  await new Promise((r) => setTimeout(r, 600))
  return [
    { title: 'Gnocchi-Pfanne mit Spinat', teaser: 'Cremig, in 20 Minuten fertig, ein Topf.', minutes: 20, servings: 2, nutrition: { kcal: 640, protein: 20, carbs: 80, fat: 26 }, appliances: ['Herd'], ingredients: ['500 g Gnocchi', '200 g Babyspinat', '150 g Frischkäse', '1 Zwiebel', '50 g Parmesan'], steps: ['Gnocchi in Öl goldbraun braten', 'Zwiebel dazu, kurz mitbraten', 'Frischkäse und Spinat unterrühren, mit Parmesan servieren'] },
    { title: 'Airfryer-Lachs mit Honig-Senf', teaser: 'Außen knusprig, innen saftig, kaum Abwasch.', minutes: 15, servings: 2, appliances: ['Airfryer'], ingredients: ['2 Lachsfilets', '1 EL Honig', '1 EL Senf', '1 Zitrone'], steps: ['Honig und Senf verrühren, Lachs bestreichen', '10 Min. bei 200 °C garen'] },
    { title: 'Cookie-Dough-Eis', teaser: 'Für die Ninja Creami, mit Skyr statt Sahne.', minutes: 10, servings: 2, appliances: ['Ninja Creami'], ingredients: ['500 g Skyr', '100 ml Milch', '2 EL Ahornsirup', '50 g Schokodrops'], steps: ['Skyr, Milch und Sirup verrühren, 24 Std. einfrieren', 'Lite Ice Cream, Drops per Mix-in dazu'] },
  ].filter((i) => !input.appliance || i.appliances.includes(input.appliance))
}

export async function importRecipe(input: { text?: string; file?: File }): Promise<ImportedRecipe> {
  const text = input.text?.trim() ?? ''
  if (supabase) {
    const file = input.file ? await fileToPayload(input.file) : undefined
    return await invoke<ImportedRecipe>({ text, file })
  }
  // Demo ohne KI: erste Zeile = Titel, Rest = Zutaten
  if (input.file) throw new Error('Datei-Import geht nur mit Supabase und Claude.')
  const lines = text.split('\n').map((s) => s.trim()).filter(Boolean)
  const isUrl = /^https?:\/\//.test(lines[0] ?? '')
  return { title: isUrl ? 'Rezept aus Link' : lines[0] ?? 'Rezept', servings: null, ingredients: isUrl ? [] : lines.slice(1), steps: [], appliances: [], notes: null, url: isUrl ? lines[0] : null }
}
