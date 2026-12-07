import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp, useTable } from '../lib/app'
import { addDays, daysBetween, iso, parse, relDay, shortDate, today } from '../lib/dates'
import { APPLIANCES, normalizeAppliance } from '../lib/quick'
import { estimateNutrition, fetchIdeas, fillWeek, ideaToRecipe, importRecipe, toDraft, type MealIdea, type RecipeDraft } from '../lib/recipeImport'
import { dayLong, dayShort, mergeIngredients, planShopping, shrinkPhoto, suggestRecipes, weekDays, weekNumber, weekStart } from '../lib/mealplan'
import { FAMILY_LABEL, FAMILY_PORTIONS, SOURCE_LABEL, avgKcal, kcalLabel, macroLabel, perPortion, productToItem } from '../lib/nutrition'
import { STORES, type MealPlanEntry, type NutritionItem, type Product, type Recipe, type Store } from '../lib/types'
import { BarcodeScanner, ProductLookup } from '../components/Scanner'
import { Icon } from '../components/Icon'
import { Card, Empty, Field, IconChip, PageHeader, PersonPicker, PrimaryButton, Sheet, inputCls } from '../components/ui'

type RecipeApi = ReturnType<typeof useTable<'recipes'>>
type PlanApi = ReturnType<typeof useTable<'meal_plan'>>
type View =
  | { kind: 'detail'; id: string }
  | { kind: 'edit'; recipe: Recipe | null }
  | { kind: 'import' }
  | { kind: 'pick'; day: string; replace?: string } // replace = Plan-Eintrag, der getauscht wird
  | { kind: 'wishDay'; recipeId: string }
  | { kind: 'shop'; days: string[] }
  | { kind: 'suggest' }
  | null

const lines = (s?: string | null) => (s ?? '').split('\n').map((x) => x.trim()).filter(Boolean)
const chipCls = (on: boolean) => `min-h-10 px-3 rounded-full border text-[13px] whitespace-nowrap ${on ? 'bg-green text-white border-green' : 'bg-card border-line text-ink'}`

/** Signierte Foto-URLs für alle Rezepte, die ein Foto haben */
function usePhotoUrls(recipes: Recipe[]) {
  const { backend } = useApp()
  const refs = recipes.map((r) => r.photo_path).filter((x): x is string => !!x)
  const key = refs.join('|')
  const [urls, setUrls] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!refs.length) return
    backend.photoUrls(refs).then((u) => setUrls((old) => ({ ...old, ...u }))).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, key])
  return (r?: Recipe | null) => (r?.photo_path ? urls[r.photo_path] : undefined)
}

export default function Essen() {
  const api = useTable('recipes')
  const plan = useTable('meal_plan')
  const shop = useTable('shopping_items')
  const [tab, setTab] = useState<'week' | 'lib'>('week')
  const [view, setView] = useState<View>(null)
  const [toast, setToast] = useState<string | null>(null)
  const photo = usePhotoUrls(api.rows)
  const close = () => setView(null)

  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600) }
  const byId = (id: string) => api.rows.find((r) => r.id === id)
  const addToPlan = async (recipeId: string, day: string) => {
    await plan.insert({ recipe_id: recipeId, day, on_list: false })
    flash(`${byId(recipeId)?.title ?? 'Gericht'} für ${relDay(day) === 'heute' ? 'heute' : `${dayLong(day)}, ${shortDate(day)}`} geplant`)
  }

  const swap = async (entryId: string, recipeId: string) => {
    await plan.update(entryId, { recipe_id: recipeId, on_list: false, source: 'manual' })
    flash(`Getauscht: ${byId(recipeId)?.title ?? 'Gericht'}`)
  }

  const detail = view?.kind === 'detail' ? byId(view.id) : undefined
  const title = !view ? '' : view.kind === 'detail' ? (detail?.title ?? '') : view.kind === 'edit' ? (view.recipe ? 'Gericht bearbeiten' : 'Neues Gericht')
    : view.kind === 'import' ? 'Rezept importieren' : view.kind === 'pick' ? `${view.replace ? 'Tauschen · ' : ''}${dayLong(view.day)}, ${shortDate(view.day)}`
    : view.kind === 'wishDay' ? `${byId(view.recipeId)?.title ?? 'Wunsch'} einplanen`
    : view.kind === 'shop' ? 'Einkaufsliste für die Woche' : 'Was kochen wir heute?'

  return (
    <div>
      <PageHeader eyebrow="Planen & Kochen" title="Essen" right={
        <div className="flex gap-2">
          <button aria-label="Rezept importieren" onClick={() => setView({ kind: 'import' })} className="w-12 h-12 rounded-full bg-lime text-lime-ink flex items-center justify-center border-0"><Icon name="sparkle" size={22} stroke={2.2} /></button>
          <button aria-label="Gericht hinzufügen" onClick={() => setView({ kind: 'edit', recipe: null })} className="w-12 h-12 rounded-full bg-green text-lime flex items-center justify-center border-0"><Icon name="plus" size={24} stroke={2.4} /></button>
        </div>
      } />
      <div role="tablist" className="mt-4 p-[3px] rounded-[12px] bg-[#E3E8DD] grid grid-cols-2">
        {([['week', 'Wochenplan'], ['lib', `Gerichte · ${api.rows.length}`]] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`h-10 rounded-[10px] border-0 text-[14px] ${tab === id ? 'bg-card font-semibold shadow-sm text-ink' : 'bg-transparent text-[#3F4450]'}`}>{label}</button>
        ))}
      </div>

      {toast && <div role="status" className="mt-3 text-center text-green font-semibold">✓ {toast}</div>}

      {tab === 'week'
        ? <WeekView recipes={api.rows} plan={plan} api={api} photo={photo} onOpen={(id) => setView({ kind: 'detail', id })} flash={flash}
            onPick={(day, replace) => setView({ kind: 'pick', day, replace })} onWish={(recipeId) => setView({ kind: 'wishDay', recipeId })} onShop={(days) => setView({ kind: 'shop', days })} onSuggest={() => setView({ kind: 'suggest' })} />
        : <Library recipes={api.rows} api={api} photo={photo} onOpen={(id) => setView({ kind: 'detail', id })} onImport={() => setView({ kind: 'import' })} />}

      <Sheet open={!!view && !(view.kind === 'detail' && !detail)} onClose={close} title={title}>
        {view?.kind === 'detail' && detail && (
          <RecipeDetail key={detail.id} r={detail} api={api} photoUrl={photo(detail)} onPlan={addToPlan}
            onEdit={() => setView({ kind: 'edit', recipe: detail })} flash={flash} />
        )}
        {view?.kind === 'edit' && (
          <RecipeForm key={view.recipe?.id ?? 'new'} initial={view.recipe} api={api}
            onClose={() => (view.recipe ? setView({ kind: 'detail', id: view.recipe.id }) : close())} onDeleted={close} />
        )}
        {view?.kind === 'import' && <ImportFlow api={api} onDone={(t) => { close(); setTab('lib'); flash(`„${t}“ gespeichert`) }} />}
        {view?.kind === 'pick' && <RecipePicker recipes={api.rows} plan={plan.rows} photo={photo} replacing={view.replace ? plan.rows.find((e) => e.id === view.replace)?.recipe_id : undefined}
          onPick={async (id) => { if (view.replace) await swap(view.replace, id); else await addToPlan(id, view.day); close() }} />}
        {view?.kind === 'wishDay' && <DayChooser plan={plan.rows} recipes={api.rows} onPick={async (d) => { await addToPlan(view.recipeId, d); close() }} />}
        {view?.kind === 'shop' && <ShopPreview days={view.days} recipes={api.rows} plan={plan} shop={shop} onDone={(n) => { close(); flash(`${n} Zutaten auf der Einkaufsliste`) }} />}
        {view?.kind === 'suggest' && <Suggest recipes={api.rows} plan={plan.rows} api={api} photo={photo}
          onCook={async (id) => { await addToPlan(id, iso(today())); close() }} onOpen={(id) => setView({ kind: 'detail', id })} />}
      </Sheet>
    </div>
  )
}

/* ───────────── Wochenplan ───────────── */

function WeekView({ recipes, plan, api, photo, onOpen, onPick, onWish, onShop, onSuggest, flash }: {
  recipes: Recipe[]; plan: PlanApi; api: RecipeApi; photo: (r?: Recipe | null) => string | undefined
  onOpen: (id: string) => void; onPick: (day: string, replace?: string) => void; onWish: (recipeId: string) => void
  onShop: (days: string[]) => void; onSuggest: () => void; flash: (t: string) => void
}) {
  const [offset, setOffset] = useState(0)
  const [filling, setFilling] = useState(false)
  const [fillError, setFillError] = useState<string | null>(null)
  const start = addDays(weekStart(today()), offset * 7)
  const days = weekDays(start)
  const todayIso = iso(today())
  const entries = plan.rows.filter((p) => days.includes(p.day))
  // Offene Gerichte ab heute (vergangene Tage zählen nicht mehr für den Einkauf)
  const open = entries.filter((e) => !e.on_list && e.day >= todayIso && recipes.find((r) => r.id === e.recipe_id))
  const end = addDays(start, 6)
  const empty = days.filter((d) => d >= todayIso && !entries.some((e) => e.day === d))
  const plannedRecipes = entries.map((e) => recipes.find((r) => r.id === e.recipe_id)).filter((r): r is Recipe => !!r)
  const avg = avgKcal(plannedRecipes)
  const wishes = recipes.filter((r) => r.is_wish && !entries.some((e) => e.recipe_id === r.id))

  const fill = async () => {
    setFilling(true); setFillError(null)
    try {
      const res = await fillWeek({ days: empty, recipes, plan: plan.rows })
      let added = 0, created = 0
      for (const d of res) {
        let id = d.recipe_id
        if (!id && d.new_recipe) { id = (await api.insert(ideaToRecipe(d.new_recipe))).id; created++ }
        if (!id) continue
        await plan.insert({ day: d.day, recipe_id: id, on_list: false, source: 'ai' })
        added++
      }
      flash(added ? `${added} ${added === 1 ? 'Tag' : 'Tage'} aufgefüllt${created ? `, ${created} neue ${created === 1 ? 'Idee' : 'Ideen'} in der Sammlung` : ''}` : 'Nichts Passendes gefunden')
    } catch (e) { setFillError(e instanceof Error ? e.message : 'Hat nicht geklappt.') }
    finally { setFilling(false) }
  }

  return (
    <div className="mt-4 flex flex-col gap-3">
      <button onClick={onSuggest} className="min-h-14 rounded-[16px] border-0 bg-lime text-lime-ink text-[16px] font-semibold flex items-center justify-center gap-2">
        <Icon name="bowl" size={20} stroke={2.2} /> Was kochen wir heute?
      </button>

      <div className="flex items-center justify-between mt-1">
        <button aria-label="Vorige Woche" onClick={() => setOffset(offset - 1)} className="w-11 h-11 rounded-full bg-card border border-line flex items-center justify-center"><Icon name="back" size={20} /></button>
        <button onClick={() => setOffset(0)} className="bg-transparent border-0 text-center text-ink">
          <div className="label">{offset === 0 ? 'Diese Woche' : offset === 1 ? 'Nächste Woche' : offset === -1 ? 'Letzte Woche' : `KW ${weekNumber(start)}`}</div>
          <div className="text-[15px] font-semibold">{shortDate(start)} – {shortDate(end)}</div>
        </button>
        <button aria-label="Nächste Woche" onClick={() => setOffset(offset + 1)} className="w-11 h-11 rounded-full bg-card border border-line flex items-center justify-center"><Icon name="chevron" size={20} /></button>
      </div>

      {wishes.length > 0 && (
        <div>
          <div className="label mb-1.5">Wünsche · zum Einplanen antippen</div>
          <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1">
            {wishes.map((r) => (
              <button key={r.id} onClick={() => onWish(r.id)} className="min-h-10 px-3 rounded-full border border-[#D9CCFF] bg-[#F4F0FF] text-[13px] whitespace-nowrap flex items-center gap-1.5 text-ink">
                <Icon name="plus" size={14} /> {r.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {(empty.length > 0 || avg != null) && (
        <div className="flex items-center gap-2">
          {empty.length > 0 && (
            <button onClick={fill} disabled={filling} className="flex-1 min-h-12 rounded-[14px] border-0 bg-green text-white text-[15px] font-semibold flex items-center justify-center gap-2 disabled:opacity-70">
              <Icon name="sparkle" size={18} /> {filling ? 'Claude plant … (20–60 Sek.)' : `${empty.length} ${empty.length === 1 ? 'freien Tag' : 'freie Tage'} auffüllen`}
            </button>
          )}
          {avg != null && (
            <div className="shrink-0 min-h-12 px-3 rounded-[14px] bg-card border border-line flex flex-col justify-center">
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted">Ø Portion</span>
              <span className="font-mono text-[14px] font-bold">{avg} kcal</span>
            </div>
          )}
        </div>
      )}
      {fillError && <p role="alert" className="m-0 text-[14px] text-alert">{fillError}</p>}

      <Card className="px-3.5">
        {days.map((d) => {
          const list = entries.filter((e) => e.day === d).sort((a, b) => a.created_at.localeCompare(b.created_at))
          const isToday = d === todayIso
          const past = d < todayIso
          return (
            <div key={d} className={`py-2.5 border-b border-line-soft last:border-b-0 flex gap-3 ${past ? 'opacity-60' : ''}`}>
              <div className={`w-11 shrink-0 pt-1 text-center ${isToday ? 'text-green' : ''}`}>
                <div className="font-mono text-[11px] uppercase tracking-wider">{dayShort(d)}</div>
                <div className={`text-[17px] font-semibold ${isToday ? 'bg-lime text-lime-ink rounded-full w-8 h-8 mx-auto flex items-center justify-center' : ''}`}>{parse(d).getDate()}</div>
              </div>
              <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                {list.map((e) => <PlanEntry key={e.id} e={e} r={recipes.find((x) => x.id === e.recipe_id)} photo={photo} plan={plan} onOpen={onOpen} onSwap={() => onPick(d, e.id)} />)}
                {/* Ein Gericht pro Tag ist der Normalfall: belegte Tage werden getauscht, nicht ergänzt */}
                {list.length === 0 && (
                  <button onClick={() => onPick(d)} aria-label={`Gericht für ${dayLong(d)} wählen`}
                    className="min-h-11 rounded-[12px] border border-dashed border-line bg-transparent text-[14px] text-muted flex items-center gap-1.5 px-3">
                    <Icon name="plus" size={16} /> Gericht wählen
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </Card>

      {open.length > 0
        ? <PrimaryButton onClick={() => onShop(days)} className="flex items-center justify-center gap-2"><Icon name="cart" size={20} /> Einkaufsliste erstellen · {open.length} {open.length === 1 ? 'Gericht' : 'Gerichte'}</PrimaryButton>
        : entries.length > 0 && <p className="m-0 text-center text-[13px] text-muted">✓ Alle Zutaten dieser Woche sind auf der Einkaufsliste.</p>}
      {recipes.length < 10 && (
        <p className="m-0 text-[13px] text-muted text-center">Tipp: Je mehr Gerichte in eurer Sammlung sind, desto besser klappt das Planen. Wirf eure Klassiker per ✨ Import rein.</p>
      )}
    </div>
  )
}

function PlanEntry({ e, r, photo, plan, onOpen, onSwap }: { e: MealPlanEntry; r?: Recipe; photo: (r?: Recipe | null) => string | undefined; plan: PlanApi; onOpen: (id: string) => void; onSwap: () => void }) {
  if (!r) return null
  return (
    <div className="flex items-center gap-2.5">
      <button onClick={() => onOpen(r.id)} className="flex-1 min-w-0 flex items-center gap-2.5 bg-transparent border-0 p-0 text-left text-ink min-h-11">
        <Thumb url={photo(r)} size={44} wish={r.is_wish} />
        <div className="min-w-0">
          <div className="text-[16px] font-semibold truncate">{r.title}</div>
          <div className="text-[12px] text-muted truncate">{[kcalLabel(r), e.source === 'ai' ? '✨ Vorschlag' : '', e.on_list ? '✓ auf der Liste' : ''].filter(Boolean).join(' · ')}</div>
        </div>
      </button>
      <button aria-label={`${r.title} tauschen`} onClick={onSwap} className="w-10 h-10 shrink-0 rounded-full bg-transparent border-0 text-green flex items-center justify-center"><Icon name="swap" size={18} /></button>
      <button aria-label={`${r.title} aus dem Plan nehmen`} onClick={() => plan.remove(e.id)} className="w-10 h-10 shrink-0 rounded-full bg-transparent border-0 text-muted flex items-center justify-center"><Icon name="close" size={18} /></button>
    </div>
  )
}

function Thumb({ url, size, wish }: { url?: string; size: number; wish?: boolean }) {
  if (url) return <img src={url} alt="" className="shrink-0 rounded-[12px] object-cover bg-line" style={{ width: size, height: size }} />
  return <IconChip name="bowl" color={wish ? 'violet' : 'coral'} size={size} />
}

function RecipePicker({ recipes, plan, photo, onPick, replacing }: {
  recipes: Recipe[]; plan: MealPlanEntry[]; photo: (r?: Recipe | null) => string | undefined; onPick: (id: string) => void; replacing?: string
}) {
  const [q, setQ] = useState('')
  const [dev, setDev] = useState<string | null>(null)
  const [seen, setSeen] = useState<string[]>([])
  const devices = usedAppliances(recipes)
  const list = recipes
    .filter((r) => r.id !== replacing)
    .filter((r) => (!dev || r.appliances?.includes(dev)) && r.title.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number(b.is_wish) - Number(a.is_wish) || Number(b.is_favorite) - Number(a.is_favorite) || a.title.localeCompare(b.title, 'de'))
  // Schnell tauschen: ein Vorschlag aus der Sammlung (lange nicht gegessen, nicht schon diese Woche)
  const tip = useMemo(() => suggestRecipes(recipes, plan, { count: 1, exclude: [...(replacing ? [replacing] : []), ...seen] })[0], [recipes, plan, replacing, seen])
  return (
    <div className="flex flex-col gap-3">
      {replacing && tip && (
        <Card className="p-3 flex items-center gap-3 !bg-[#F4FBDF] !border-lime">
          <Thumb url={photo(tip)} size={48} wish={tip.is_wish} />
          <span className="flex-1 min-w-0">
            <span className="block label !text-[10px]">Vorschlag</span>
            <span className="block text-[16px] font-semibold truncate">{tip.title}</span>
            <span className="block text-[12px] text-muted truncate">{[kcalLabel(tip), lastCookedLabel(tip)].filter(Boolean).join(' · ')}</span>
          </span>
          <button aria-label="Anderer Vorschlag" onClick={() => setSeen((s) => [...s, tip.id])} className="w-10 h-10 rounded-full bg-card border border-line flex items-center justify-center"><Icon name="shuffle" size={16} /></button>
          <button onClick={() => onPick(tip.id)} className="min-h-10 px-3 rounded-[10px] border-0 bg-green text-white text-[14px] font-semibold">Nehmen</button>
        </Card>
      )}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Gericht suchen" aria-label="Gericht suchen" className={inputCls} />
      {devices.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1">
          <button className={chipCls(!dev)} onClick={() => setDev(null)}>Alle</button>
          {devices.map((d) => <button key={d} className={chipCls(dev === d)} onClick={() => setDev(dev === d ? null : d)}>{d}</button>)}
        </div>
      )}
      {list.length === 0 && <Empty title="Nichts gefunden" text="Leg das Gericht über + oder ✨ Import an." />}
      <div className="flex flex-col">
        {list.map((r) => (
          <button key={r.id} onClick={() => onPick(r.id)} className="flex items-center gap-3 min-h-14 py-1.5 bg-transparent border-0 border-b border-line-soft text-left text-ink">
            <Thumb url={photo(r)} size={44} wish={r.is_wish} />
            <span className="flex-1 min-w-0">
              <span className="block text-[16px] font-semibold truncate">{r.is_favorite ? '★ ' : ''}{r.title}</span>
              <span className="block text-[12px] text-muted truncate">{[r.is_wish ? 'Wunsch' : '', kcalLabel(r), r.appliances?.join(', '), lastCookedLabel(r)].filter(Boolean).join(' · ')}</span>
            </span>
            <Icon name="plus" size={20} className="text-green" />
          </button>
        ))}
      </div>
    </div>
  )
}

/** Tag für einen Wunsch wählen: diese und nächste Woche, freie Tage hervorgehoben */
function DayChooser({ plan, recipes, onPick }: { plan: MealPlanEntry[]; recipes: Recipe[]; onPick: (day: string) => void }) {
  const next14 = Array.from({ length: 14 }, (_, i) => iso(addDays(today(), i)))
  return (
    <div className="grid grid-cols-2 gap-2">
      {next14.map((d, i) => {
        const taken = plan.filter((p) => p.day === d).map((p) => recipes.find((r) => r.id === p.recipe_id)?.title).filter(Boolean)
        return (
          <button key={d} onClick={() => onPick(d)} className={`min-h-14 rounded-[12px] border text-left px-3 py-1.5 ${taken.length ? 'bg-bg border-line' : 'bg-card border-green'}`}>
            <span className="block text-[14px] font-semibold">{i === 0 ? 'Heute' : i === 1 ? 'Morgen' : dayLong(d)} <span className="font-mono text-[11px] text-muted">{shortDate(d)}</span></span>
            <span className="block text-[12px] text-muted truncate">{taken.length ? taken.join(', ') : 'frei'}</span>
          </button>
        )
      })}
    </div>
  )
}

function ShopPreview({ days, recipes, plan, shop, onDone }: {
  days: string[]; recipes: Recipe[]; plan: PlanApi; shop: ReturnType<typeof useTable<'shopping_items'>>; onDone: (n: number) => void
}) {
  const todayIso = iso(today())
  const entries = plan.rows.filter((e) => days.includes(e.day) && !e.on_list && e.day >= todayIso)
  const chosen = entries.map((e) => recipes.find((r) => r.id === e.recipe_id)).filter((r): r is Recipe => !!r)
  const [portions, setPortions] = useState(FAMILY_PORTIONS)
  const [store, setStore] = useState<Store | null>(null)
  // Beim Öffnen und bei geänderten Portionen berechnen (nicht bei jedem Live-Update, sonst springt die Liste)
  const chosenKey = chosen.map((r) => r.id).join('|')
  const merged = useMemo(() => mergeIngredients(chosen, { portions }), [chosenKey, portions]) // eslint-disable-line react-hooks/exhaustive-deps
  const [off, setOff] = useState<Set<string>>(() => new Set(mergeIngredients(chosen).filter((m) => m.staple).map((m) => m.key)))
  const [busy, setBusy] = useState(false)
  const withoutIngredients = chosen.filter((r) => !lines(r.ingredients).length)

  const go = async () => {
    setBusy(true)
    const items = merged.filter((m) => !off.has(m.key))
    const { inserts, updates } = planShopping(items, shop.rows, store)
    for (const u of updates) await shop.update(u.id, u.patch)
    for (const i of inserts) await shop.insert(i)
    for (const e of entries) await plan.update(e.id, { on_list: true })
    onDone(items.length)
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[14px] text-muted">
        Für {chosen.map((r) => r.title).join(', ')}. Gleiche Zutaten sind zusammengerechnet. Nimm den Haken raus bei allem, was ihr noch daheim habt.
      </p>
      <div className="flex items-center gap-2">
        <span className="flex-1 text-[14px]">Für <b>{portions.toLocaleString('de-DE')}</b> Portionen <span className="text-muted">({portions === FAMILY_PORTIONS ? FAMILY_LABEL : 'angepasst'})</span></span>
        <button type="button" aria-label="Weniger Portionen" onClick={() => setPortions(Math.max(1, portions - 0.5))} className="w-11 h-11 rounded-[12px] bg-card border border-line text-[20px]">−</button>
        <button type="button" aria-label="Mehr Portionen" onClick={() => setPortions(portions + 0.5)} className="w-11 h-11 rounded-[12px] bg-card border border-line text-[20px]">+</button>
      </div>
      <div role="radiogroup" aria-label="Laden" className="grid grid-cols-3 gap-1.5">
        {[...STORES, null].map((s) => (
          <button type="button" role="radio" aria-checked={store === s} key={s ?? 'egal'} onClick={() => setStore(s)}
            className={`min-h-11 rounded-[12px] border text-[14px] ${store === s ? 'bg-green text-white border-green' : 'bg-card border-line'}`}>{s ? `Alles zu ${s}` : 'Laden egal'}</button>
        ))}
      </div>
      {withoutIngredients.length > 0 && (
        <p className="m-0 text-[13px] text-alert">Ohne Zutatenliste: {withoutIngredients.map((r) => r.title).join(', ')}. Ergänz sie im Gericht, dann kommen sie mit.</p>
      )}
      {merged.length === 0 ? <Empty title="Keine Zutaten" text="Die geplanten Gerichte haben noch keine Zutaten." /> : (
        <Card className="px-3.5">
          {merged.map((m) => (
            <label key={m.key} className="flex items-center gap-3 min-h-[52px] border-b border-line-soft last:border-b-0 cursor-pointer">
              <input type="checkbox" checked={!off.has(m.key)} className="w-[22px] h-[22px] m-0 accent-green shrink-0"
                onChange={() => setOff((s) => { const n = new Set(s); if (n.has(m.key)) n.delete(m.key); else n.add(m.key); return n })} />
              <span className="flex-1 min-w-0">
                <span className={`block text-[16px] ${off.has(m.key) ? 'text-muted line-through' : ''}`}>{m.name}</span>
                {m.recipes.length > 1 && <span className="block text-[12px] text-muted truncate">für {m.recipes.join(', ')}</span>}
              </span>
              {m.quantity && <span className="font-mono text-[13px] px-2 py-1 rounded-[8px] bg-bg">{m.quantity}</span>}
            </label>
          ))}
        </Card>
      )}
      <PrimaryButton onClick={go} disabled={busy || (merged.length > 0 && off.size === merged.length)}>
        {busy ? 'Wird eingetragen …' : merged.length ? `${merged.length - off.size} Zutaten auf die Liste` : 'Als erledigt markieren'}
      </PrimaryButton>
    </div>
  )
}

/* ───────────── "Was kochen wir heute?" ───────────── */

function Suggest({ recipes, plan, api, photo, onCook, onOpen }: {
  recipes: Recipe[]; plan: MealPlanEntry[]; api: RecipeApi; photo: (r?: Recipe | null) => string | undefined
  onCook: (id: string) => void; onOpen: (id: string) => void
}) {
  const [dev, setDev] = useState<string | null>(null)
  const [seen, setSeen] = useState<string[]>([])
  const [round, setRound] = useState(0)
  const devices = usedAppliances(recipes)
  const picks = useMemo(() => {
    const p = suggestRecipes(recipes, plan, { appliance: dev, exclude: seen })
    return p.length ? p : suggestRecipes(recipes, plan, { appliance: dev })
  }, [round, dev]) // eslint-disable-line react-hooks/exhaustive-deps
  const [showIdeas, setShowIdeas] = useState(false)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1" role="group" aria-label="Gerät">
        <button className={chipCls(!dev)} onClick={() => { setDev(null); setSeen([]) }}>Egal</button>
        {[...new Set([...APPLIANCES.slice(0, 5), ...devices])].map((d) => (
          <button key={d} className={chipCls(dev === d)} onClick={() => { setDev(dev === d ? null : d); setSeen([]) }}>{d}</button>
        ))}
      </div>

      {recipes.length === 0 && <Empty title="Noch keine Gerichte" text="Importier ein paar Lieblingsgerichte, dann schlage ich daraus vor." />}
      {recipes.length > 0 && picks.length === 0 && <p className="m-0 text-[14px] text-muted">Mit diesem Gerät habt ihr noch nichts gespeichert. Hol dir unten neue Ideen.</p>}
      {picks.map((r) => (
        <Card key={r.id} className="p-3 flex items-center gap-3">
          <button onClick={() => onOpen(r.id)} className="flex-1 min-w-0 flex items-center gap-3 bg-transparent border-0 p-0 text-left text-ink">
            <Thumb url={photo(r)} size={56} wish={r.is_wish} />
            <span className="min-w-0">
              <span className="block text-[17px] font-semibold">{r.is_favorite ? '★ ' : ''}{r.title}</span>
              <span className="block text-[12px] text-muted">{[kcalLabel(r), r.appliances?.join(', '), lastCookedLabel(r) || 'noch nie gekocht'].filter(Boolean).join(' · ')}</span>
            </span>
          </button>
          <button onClick={() => onCook(r.id)} className="min-h-11 px-3 rounded-[12px] border-0 bg-green text-white text-[14px] font-semibold shrink-0">Heute</button>
        </Card>
      ))}
      {picks.length > 0 && (
        <button onClick={() => { setSeen((s) => [...s, ...picks.map((p) => p.id)]); setRound(round + 1) }}
          className="min-h-11 rounded-[12px] bg-card border border-line text-[14px] flex items-center justify-center gap-2"><Icon name="shuffle" size={18} /> Andere Vorschläge</button>
      )}

      <div className="mt-2 pt-4 border-t border-line">
        {!showIdeas
          ? <button onClick={() => setShowIdeas(true)} className="w-full min-h-12 rounded-[14px] border-0 bg-lime text-lime-ink font-semibold flex items-center justify-center gap-2"><Icon name="sparkle" size={18} /> Neue Ideen von Claude</button>
          : <Ideas recipes={recipes} appliance={dev} api={api} onOpen={onOpen} onCook={onCook} />}
      </div>
    </div>
  )
}

function Ideas({ recipes, appliance, api, onOpen, onCook }: { recipes: Recipe[]; appliance: string | null; api: RecipeApi; onOpen: (id: string) => void; onCook: (id: string) => void }) {
  const { backend } = useApp()
  const [wish, setWish] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ideas, setIdeas] = useState<MealIdea[]>([])
  const [saved, setSaved] = useState<Record<string, string>>({}) // Titel → Rezept-ID
  const [open, setOpen] = useState<string | null>(null)

  const load = async () => {
    setBusy(true); setError(null)
    try { setIdeas(await fetchIdeas({ wish, appliance, known: recipes.map((r) => r.title) })) }
    catch (e) { setError(e instanceof Error ? e.message : 'Hat nicht geklappt.') }
    finally { setBusy(false) }
  }
  const save = async (i: MealIdea) => {
    const { id } = await api.insert(ideaToRecipe(i, { is_wish: true }))
    setSaved((s) => ({ ...s, [i.title]: id }))
    return id
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={(e) => { e.preventDefault(); load() }} className="flex flex-col gap-2">
        <input value={wish} onChange={(e) => setWish(e.target.value)} className={inputCls} aria-label="Worauf habt ihr Lust?"
          placeholder={appliance ? `Was für den ${appliance}, z. B. „mit Hähnchen“` : 'Optional: „was mit Hähnchen“, „schnell“, „vegetarisch“'} />
        <PrimaryButton type="submit" disabled={busy}>{busy ? 'Claude überlegt … (15–40 Sek.)' : ideas.length ? 'Noch mal neue Ideen' : 'Ideen holen'}</PrimaryButton>
      </form>
      {backend.mode === 'demo' && !ideas.length && <p className="m-0 text-[13px] text-muted">Demo: feste Beispiele. Mit Supabase schlägt Claude passend zu eurer Sammlung vor.</p>}
      {error && <p role="alert" className="m-0 text-[14px] text-alert">{error}</p>}
      {ideas.map((i) => {
        const id = saved[i.title]
        return (
          <Card key={i.title} className="p-3.5">
            <button onClick={() => setOpen(open === i.title ? null : i.title)} aria-expanded={open === i.title} className="w-full bg-transparent border-0 p-0 text-left text-ink">
              <div className="text-[17px] font-semibold">{i.title}</div>
              <div className="text-[13px] text-muted">{[i.appliances.join(', '), i.minutes ? `${i.minutes} Min.` : '', i.nutrition?.kcal ? `≈ ${Math.round(i.nutrition.kcal)} kcal` : ''].filter(Boolean).join(' · ')}</div>
              {i.teaser && <div className="mt-1 text-[14px]">{i.teaser}</div>}
            </button>
            {open === i.title && (
              <div className="mt-2 text-[14px]">
                <div className="label mt-2 mb-1">Zutaten</div>
                <ul className="m-0 pl-5">{i.ingredients.map((x) => <li key={x}>{x}</li>)}</ul>
                <div className="label mt-3 mb-1">Zubereitung</div>
                <ol className="m-0 pl-5">{i.steps.map((x) => <li key={x}>{x}</li>)}</ol>
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {id
                ? <button onClick={() => onOpen(id)} className="min-h-10 px-3 rounded-[10px] border border-line bg-card text-[13px]">✓ Gespeichert · ansehen</button>
                : <button onClick={() => save(i)} className="min-h-10 px-3 rounded-[10px] border border-line bg-card text-[13px] flex items-center gap-1.5"><Icon name="plus" size={16} /> In die Sammlung</button>}
              <button onClick={async () => { const nid = id ?? (await save(i)); if (nid) onCook(nid) }} className="min-h-10 px-3 rounded-[10px] border-0 bg-green text-white text-[13px]">Heute kochen</button>
            </div>
          </Card>
        )
      })}
    </div>
  )
}

/* ───────────── Sammlung ───────────── */

function usedAppliances(recipes: Recipe[]) {
  const used = [...new Set(recipes.flatMap((r) => r.appliances ?? []))]
  return [...APPLIANCES.filter((a) => used.includes(a)), ...used.filter((a) => !(APPLIANCES as readonly string[]).includes(a)).sort()]
}
function lastCookedLabel(r: Recipe) {
  if (!r.last_cooked_at) return ''
  const n = daysBetween(parse(r.last_cooked_at), today())
  return n <= 0 ? 'heute gekocht' : n === 1 ? 'gestern gekocht' : `vor ${n} Tagen gekocht`
}

function Library({ recipes, api, photo, onOpen, onImport }: { recipes: Recipe[]; api: RecipeApi; photo: (r?: Recipe | null) => string | undefined; onOpen: (id: string) => void; onImport: () => void }) {
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<string>('all') // all | fav | wish | Gerätename
  const devices = usedAppliances(recipes)
  const list = recipes
    .filter((r) => filter === 'all' || (filter === 'fav' ? r.is_favorite : filter === 'wish' ? r.is_wish : r.appliances?.includes(filter)))
    .filter((r) => !q.trim() || `${r.title} ${r.ingredients ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))

  return (
    <div className="mt-4 flex flex-col gap-3">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Suchen: Gericht oder Zutat" aria-label="Gerichte durchsuchen" className={inputCls} />
      <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1" role="group" aria-label="Filter">
        <button className={chipCls(filter === 'all')} onClick={() => setFilter('all')}>Alle</button>
        <button className={chipCls(filter === 'fav')} onClick={() => setFilter('fav')}>★ Favoriten</button>
        <button className={chipCls(filter === 'wish')} onClick={() => setFilter('wish')}>Wünsche</button>
        {devices.map((d) => <button key={d} className={chipCls(filter === d)} onClick={() => setFilter(filter === d ? 'all' : d)}>{d}</button>)}
      </div>
      {recipes.length === 0 && (
        <div className="py-6 text-center flex flex-col items-center gap-3">
          <div className="label">Noch leer</div>
          <p className="m-0 text-[16px] text-muted">Startet mit euren 15 bis 20 Klassikern. Link von Chefkoch, Cookidoo oder Instagram rein, Claude macht den Rest.</p>
          <PrimaryButton onClick={onImport} className="flex items-center gap-2"><Icon name="sparkle" size={18} /> Rezept importieren</PrimaryButton>
        </div>
      )}
      {recipes.length > 0 && list.length === 0 && <Empty title="Nichts gefunden" text="Probier einen anderen Filter." />}
      <div className="grid grid-cols-2 gap-3">
        {list.map((r) => (
          <Card key={r.id} className="overflow-hidden relative">
            <button onClick={() => onOpen(r.id)} className="w-full bg-transparent border-0 p-0 text-left text-ink flex flex-col">
              {photo(r)
                ? <img src={photo(r)} alt="" className="w-full aspect-[4/3] object-cover bg-line" />
                : <div className={`w-full aspect-[4/3] flex items-center justify-center ${r.is_wish ? 'bg-[#EEE8FF] text-[#8E6BFF]' : 'bg-[#FFEDE7] text-[#FF6B4A]'}`}><Icon name="bowl" size={36} /></div>}
              <div className="p-2.5">
                <div className="text-[15px] font-semibold leading-snug line-clamp-2">{r.title}</div>
                <div className="text-[11px] text-muted mt-0.5 truncate">{[r.is_wish ? 'Wunsch' : '', kcalLabel(r), r.appliances?.[0]].filter(Boolean).join(' · ') || '\u00a0'}</div>
              </div>
            </button>
            <button aria-label={r.is_favorite ? `${r.title}: kein Favorit mehr` : `${r.title} als Favorit markieren`} aria-pressed={r.is_favorite}
              onClick={() => api.update(r.id, { is_favorite: !r.is_favorite })}
              className={`absolute top-1.5 right-1.5 w-10 h-10 rounded-full border-0 flex items-center justify-center shadow-sm ${r.is_favorite ? 'bg-lime text-lime-ink' : 'bg-white/90 text-muted'}`}>
              <Icon name="star" size={18} />
            </button>
          </Card>
        ))}
      </div>
    </div>
  )
}

function RecipeDetail({ r, api, photoUrl, onPlan, onEdit, flash }: {
  r: Recipe; api: RecipeApi; photoUrl?: string; onPlan: (id: string, day: string) => Promise<void>; onEdit: () => void; flash: (t: string) => void
}) {
  const { backend, person } = useApp()
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [planning, setPlanning] = useState(false)
  const [justCooked, setJustCooked] = useState(false)
  const ing = lines(r.ingredients)
  const steps = lines(r.steps)
  const next14 = Array.from({ length: 14 }, (_, i) => iso(addDays(today(), i)))

  const upload = async (file: File) => {
    setBusy(true); setError(null)
    try {
      const ref = await backend.uploadPhoto(r.id, await shrinkPhoto(file))
      const old = r.photo_path
      await api.update(r.id, { photo_path: ref })
      if (old) await backend.removePhoto(old).catch(() => {})
      setJustCooked(false)
    } catch (e) { setError(e instanceof Error ? e.message : 'Foto-Upload hat nicht geklappt.') }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = '' }
  }
  const cooked = async () => {
    await api.update(r.id, { last_cooked_at: iso(today()), is_wish: false })
    setJustCooked(true)
    flash(`${r.title} als gekocht markiert`)
  }

  return (
    <div className="flex flex-col gap-4">
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f) }} />
      {photoUrl ? (
        <div className="relative">
          <img src={photoUrl} alt={`So sah ${r.title} bei euch aus`} className="w-full aspect-[4/3] object-cover rounded-[18px] bg-line" />
          <button onClick={() => fileRef.current?.click()} disabled={busy} className="absolute right-2 bottom-2 min-h-10 px-3 rounded-full border-0 bg-black/60 text-white text-[13px] flex items-center gap-1.5">
            <Icon name="camera" size={16} /> {busy ? 'Lädt …' : 'Neues Foto'}
          </button>
        </div>
      ) : (
        <button onClick={() => fileRef.current?.click()} disabled={busy}
          className={`w-full aspect-[16/7] rounded-[18px] border border-dashed flex flex-col items-center justify-center gap-1.5 text-[14px] ${justCooked ? 'border-green bg-lime/30 text-green' : 'border-line bg-card text-muted'}`}>
          <Icon name="camera" size={26} />
          {busy ? 'Foto wird hochgeladen …' : justCooked ? 'Wie sah’s aus? Foto machen' : 'Foto hinzufügen'}
        </button>
      )}
      {error && <p role="alert" className="m-0 text-[14px] text-alert">{error}</p>}

      <div className="text-[13px] text-muted">
        {[r.is_wish ? `Wunsch von ${person(r.wished_by)?.display_name ?? 'euch'}` : '', r.servings ? `${r.servings} Portionen` : '', lastCookedLabel(r)].filter(Boolean).join(' · ')}
        {!!r.appliances?.length && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {r.appliances.map((a) => <span key={a} className="px-2 py-0.5 rounded-full bg-card border border-line text-[11px] font-mono uppercase tracking-wide text-ink">{a}</span>)}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setPlanning(!planning)} aria-expanded={planning} className="min-h-12 rounded-[14px] border-0 bg-green text-white font-semibold flex items-center justify-center gap-2"><Icon name="calendar" size={18} /> Einplanen</button>
        <button onClick={cooked} className="min-h-12 rounded-[14px] border border-line bg-card font-semibold flex items-center justify-center gap-2"><Icon name="check" size={18} /> Gekocht</button>
      </div>
      {planning && (
        <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Tag wählen">
          {next14.map((d, i) => (
            <button key={d} onClick={async () => { await onPlan(r.id, d); setPlanning(false) }}
              className={`min-h-12 rounded-[12px] border text-[13px] leading-tight ${i === 0 ? 'bg-lime border-lime text-lime-ink font-semibold' : 'bg-card border-line'}`}>
              {i === 0 ? 'Heute' : i === 1 ? 'Morgen' : dayShort(d)}<br /><span className="font-mono text-[11px]">{shortDate(d)}</span>
            </button>
          ))}
        </div>
      )}

      <NutritionBox r={r} api={api} />

      {ing.length > 0 && (
        <section>
          <h3 className="label m-0 mb-1.5">Zutaten</h3>
          <Card className="px-3.5 py-1">
            {ing.map((x, i) => <div key={i} className="py-2 border-b border-line-soft last:border-b-0 text-[15px]">{x}</div>)}
          </Card>
        </section>
      )}
      {steps.length > 0 && (
        <section>
          <h3 className="label m-0 mb-1.5">Zubereitung</h3>
          <ol className="m-0 pl-0 list-none flex flex-col gap-2">
            {steps.map((x, i) => (
              <li key={i} className="flex gap-3 text-[15px]"><span className="w-6 h-6 shrink-0 rounded-full bg-green text-lime text-[12px] font-mono flex items-center justify-center">{i + 1}</span><span>{x}</span></li>
            ))}
          </ol>
        </section>
      )}
      {r.notes && <p className="m-0 text-[14px] text-muted">{r.notes}</p>}
      {!ing.length && !steps.length && <p className="m-0 text-[14px] text-muted">Noch keine Zutaten. Ergänz sie, dann landen sie beim Wochenplan automatisch auf der Einkaufsliste.</p>}

      <div className="flex flex-wrap gap-2">
        <button onClick={onEdit} className="min-h-11 px-4 rounded-[12px] border border-line bg-card text-[14px]">Bearbeiten</button>
        <button onClick={() => api.update(r.id, { is_favorite: !r.is_favorite })} aria-pressed={r.is_favorite}
          className={`min-h-11 px-4 rounded-[12px] border text-[14px] flex items-center gap-1.5 ${r.is_favorite ? 'bg-lime border-lime text-lime-ink' : 'bg-card border-line'}`}><Icon name="star" size={16} /> Favorit</button>
        {r.url && <a href={r.url} target="_blank" rel="noreferrer" className="min-h-11 px-4 rounded-[12px] border border-line text-[14px] text-ink no-underline flex items-center gap-1.5"><Icon name="link" size={16} /> Original</a>}
      </div>
    </div>
  )
}

/* ───────────── Kalorien & Makros ───────────── */

function NutritionBox({ r, api }: { r: Recipe; api: RecipeApi }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [calc, setCalc] = useState(false)
  const has = r.kcal != null && r.kcal > 0

  const estimate = async () => {
    setBusy(true); setError(null)
    try { await api.update(r.id, await estimateNutrition(r)) }
    catch (e) { setError(e instanceof Error ? e.message : 'Schätzung hat nicht geklappt.') }
    finally { setBusy(false) }
  }

  return (
    <section>
      <h3 className="label m-0 mb-1.5">Pro Portion</h3>
      <Card className="p-3.5 flex flex-col gap-2.5">
        {has ? (
          <>
            <div className="flex items-baseline gap-2">
              <Icon name="flame" size={18} className="text-[#FF6B4A] self-center" />
              <span className="font-mono text-[24px] font-bold">{kcalLabel(r)}</span>
            </div>
            {macroLabel(r) && <div className="text-[14px]">{macroLabel(r)}</div>}
            <div className="text-[12px] text-muted">{SOURCE_LABEL[r.nutrition_source ?? 'manual']}{r.servings ? ` · Rezept für ${r.servings} Portionen` : ''}</div>
          </>
        ) : <p className="m-0 text-[14px] text-muted">Noch keine Kalorien. Lass Claude schätzen oder scann die Zutaten für genaue Werte.</p>}
        {error && <p role="alert" className="m-0 text-[13px] text-alert">{error}</p>}
        <div className="flex flex-wrap gap-2">
          {r.nutrition_source !== 'scan' && r.nutrition_source !== 'manual' && (
            <button onClick={estimate} disabled={busy} className="min-h-10 px-3 rounded-[10px] border border-line bg-card text-[13px] flex items-center gap-1.5">
              <Icon name="sparkle" size={15} /> {busy ? 'Claude rechnet …' : has ? 'Neu schätzen' : 'Mit KI schätzen'}
            </button>
          )}
          <button onClick={() => setCalc(!calc)} aria-expanded={calc} className="min-h-10 px-3 rounded-[10px] border border-line bg-card text-[13px] flex items-center gap-1.5">
            <Icon name="barcode" size={15} /> Genau mit Scanner
          </button>
        </div>
        {calc && <NutritionCalc r={r} api={api} />}
      </Card>
    </section>
  )
}

/** Zutaten scannen oder aus gespeicherten Produkten wählen, Gramm eintragen, Werte pro Portion übernehmen */
function NutritionCalc({ r, api }: { r: Recipe; api: RecipeApi }) {
  const products = useTable('products')
  const items: NutritionItem[] = r.nutrition_items ?? []
  const [scan, setScan] = useState<'camera' | string | null>(null)
  const [pending, setPending] = useState<Product | null>(null) // Produkt gewählt, Gramm fehlen
  const [grams, setGrams] = useState('')
  const [pick, setPick] = useState(false)
  const [servings, setServings] = useState(r.servings ? String(r.servings) : '')
  const sv = Number(servings) > 0 ? Number(servings) : null
  const result = perPortion(items, sv)

  const saveItems = (next: NutritionItem[]) => api.update(r.id, { nutrition_items: next })
  const addPending = async () => {
    const g = Number(grams.replace(',', '.'))
    if (!pending || !(g > 0)) return
    await saveItems([...items, productToItem(pending, g)])
    setPending(null); setGrams('')
  }
  const apply = () => api.update(r.id, { ...result, servings: sv ?? r.servings ?? null, nutrition_source: 'scan' })

  return (
    <div className="mt-1 pt-3 border-t border-line flex flex-col gap-2.5">
      <p className="m-0 text-[13px] text-muted">Scann die Packungen der Hauptzutaten und trag ein, wie viel ins Gericht kommt. Gewürze kannst du weglassen.</p>
      {items.map((it, i) => (
        <div key={i} className="flex items-center gap-2 text-[14px]">
          <span className="flex-1 min-w-0 truncate">{it.name}</span>
          <span className="font-mono text-[13px]">{it.grams} g</span>
          <span className="font-mono text-[12px] text-muted w-16 text-right">{it.kcal_100 != null ? `${Math.round((it.kcal_100 * it.grams) / 100)} kcal` : '?'}</span>
          <button aria-label={`${it.name} entfernen`} onClick={() => saveItems(items.filter((_, j) => j !== i))} className="w-9 h-9 rounded-full bg-transparent border-0 text-muted flex items-center justify-center"><Icon name="close" size={16} /></button>
        </div>
      ))}
      {pending ? (
        <form onSubmit={(e) => { e.preventDefault(); addPending() }} className="flex items-center gap-2">
          <span className="flex-1 min-w-0 text-[14px] font-semibold truncate">{pending.name}</span>
          <input autoFocus inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} placeholder={pending.package_size ? String(pending.package_size) : 'Gramm'} aria-label="Menge in Gramm" className={`${inputCls} !w-24 text-center font-mono`} />
          <button className="min-h-12 px-3 rounded-[12px] border-0 bg-green text-white font-semibold">OK</button>
        </form>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setScan('camera')} className="min-h-11 rounded-[12px] border-0 bg-lime text-lime-ink text-[14px] font-semibold flex items-center justify-center gap-1.5"><Icon name="barcode" size={16} /> Zutat scannen</button>
          <button onClick={() => setPick(!pick)} disabled={!products.rows.length} className="min-h-11 rounded-[12px] border border-line bg-card text-[14px] disabled:opacity-50">Aus Produkten</button>
        </div>
      )}
      {pick && !pending && (
        <div className="max-h-56 overflow-y-auto border border-line rounded-[12px] bg-bg">
          {products.rows.slice().sort((a, b) => a.name.localeCompare(b.name, 'de')).map((p) => (
            <button key={p.id} onClick={() => { setPending(p); setPick(false) }} className="w-full min-h-11 px-3 bg-transparent border-0 border-b border-line-soft text-left text-[14px] text-ink flex justify-between gap-2">
              <span className="truncate">{p.name}</span><span className="font-mono text-[12px] text-muted shrink-0">{p.kcal_100 != null ? `${Math.round(p.kcal_100)}/100` : ''}</span>
            </button>
          ))}
        </div>
      )}
      {items.length > 0 && (
        <div className="flex items-center gap-2 pt-1">
          <label className="flex items-center gap-2 text-[14px]">Portionen
            <input inputMode="decimal" value={servings} onChange={(e) => setServings(e.target.value.replace(/[^\d.,]/g, '').replace(',', '.'))} className="w-16 min-h-11 px-2 rounded-[10px] border border-line text-center font-mono" />
          </label>
          <span className="flex-1 text-right font-mono text-[14px]">{result.kcal != null ? `${result.kcal} kcal` : '–'}</span>
          <button onClick={apply} disabled={!sv || result.kcal == null} className="min-h-11 px-3 rounded-[12px] border-0 bg-green text-white text-[14px] font-semibold disabled:opacity-50">Übernehmen</button>
        </div>
      )}
      {scan === 'camera' && <BarcodeScanner hint="Zutat scannen" onCode={setScan} onClose={() => setScan(null)} />}
      <Sheet open={!!scan && scan !== 'camera'} onClose={() => setScan(null)} title="Zutat">
        {scan && scan !== 'camera' && <ProductLookup key={scan} barcode={scan} actionLabel="Weiter: Menge eintragen" onReady={(p) => { setPending(p); setScan(null) }} />}
      </Sheet>
    </div>
  )
}

function ImportFlow({ api, onDone }: { api: RecipeApi; onDone: (title: string) => void }) {
  const { backend } = useApp()
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<RecipeDraft | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  if (draft) {
    return (
      <div className="flex flex-col gap-3">
        <p className="m-0 text-[14px] text-muted flex items-start gap-1.5"><Icon name="sparkle" size={16} className="shrink-0 mt-0.5" /> Bitte kurz prüfen, vor allem das Gerät. Ein eigenes Foto kannst du nach dem Speichern im Gericht hinzufügen.</p>
        <RecipeForm initial={null} draft={draft} api={api} onClose={() => onDone(draft.title)} />
      </div>
    )
  }

  const go = async () => {
    setBusy(true); setError(null)
    try { setDraft(toDraft(await importRecipe({ text, file: file ?? undefined }))) }
    catch (e) { setError(e instanceof Error ? e.message : 'Import hat nicht geklappt.') }
    finally { setBusy(false) }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (text.trim() || file) go() }} className="flex flex-col gap-3">
      <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} aria-label="Rezepttext oder Link"
        placeholder="Link einfügen (z. B. von Chefkoch oder Cookidoo) oder den Rezepttext reinkopieren" className={`${inputCls} py-3 resize-none`} />
      <input ref={fileRef} type="file" accept="application/pdf,image/*" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <button type="button" onClick={() => fileRef.current?.click()}
        className="min-h-12 rounded-[14px] border border-dashed border-line bg-card text-[15px] flex items-center justify-center gap-2 px-3">
        <Icon name="doc" size={18} />
        <span className="truncate">{file ? file.name : 'PDF oder Foto wählen (Kochbuch, Screenshot)'}</span>
      </button>
      {file && <button type="button" onClick={() => { setFile(null); if (fileRef.current) fileRef.current.value = '' }} className="min-h-10 bg-transparent border-0 text-[13px] text-muted">Datei entfernen</button>}
      <p className="m-0 text-[13px] text-muted">
        {backend.mode === 'supabase'
          ? 'Claude liest das Rezept, sortiert Zutaten mit Mengen, kürzt die Schritte und schlägt das Gerät vor (Thermomix, Airfryer, Ninja Creami …). Du prüfst vor dem Speichern.'
          : 'Demo ohne KI: Erste Zeile wird Titel, der Rest Zutaten. Mit Supabase übernimmt Claude.'}
      </p>
      {error && <p role="alert" className="m-0 text-[14px] text-alert">{error}</p>}
      <PrimaryButton type="submit" disabled={busy || (!text.trim() && !file)}>{busy ? 'Claude liest das Rezept … (10–30 Sek.)' : 'Mit KI umwandeln'}</PrimaryButton>
    </form>
  )
}

function RecipeForm({ initial, draft, api, onClose, onDeleted }: { initial: Recipe | null; draft?: RecipeDraft; api: RecipeApi; onClose: () => void; onDeleted?: () => void }) {
  const { me, backend } = useApp()
  const src = initial ?? draft
  const [title, setTitle] = useState(src?.title ?? '')
  const [url, setUrl] = useState(src?.url ?? '')
  const [by, setBy] = useState<string | null>(initial ? initial.wished_by : draft ? null : me.id)
  const [servings, setServings] = useState(src?.servings ? String(src.servings) : '')
  const [appliances, setAppliances] = useState<string[]>(() => [...new Set((src?.appliances ?? []).map(normalizeAppliance))])
  const [custom, setCustom] = useState('')
  const [ingredients, setIngredients] = useState(src?.ingredients ?? '')
  const [steps, setSteps] = useState(src?.steps ?? '')
  const [isWish, setIsWish] = useState(initial?.is_wish ?? false)
  const numStr = (v?: number | null) => (v != null ? String(v).replace('.', ',') : '')
  const [nut, setNut] = useState({ kcal: numStr(src?.kcal), protein: numStr(src?.protein), carbs: numStr(src?.carbs), fat: numStr(src?.fat) })
  const nutChanged = nut.kcal !== numStr(src?.kcal) || nut.protein !== numStr(src?.protein) || nut.carbs !== numStr(src?.carbs) || nut.fat !== numStr(src?.fat)

  const options = [...APPLIANCES, ...appliances.filter((a) => !(APPLIANCES as readonly string[]).includes(a))]
  const toggle = (a: string) => setAppliances((xs) => (xs.includes(a) ? xs.filter((x) => x !== a) : [...xs, a]))
  const addCustom = () => { const a = normalizeAppliance(custom); if (a && !appliances.includes(a)) setAppliances([...appliances, a]); setCustom('') }

  const save = async () => {
    const row = {
      title: title.trim(), url: url.trim() || null, wished_by: isWish ? by : null, is_wish: isWish,
      ingredients: ingredients.trim() || null, steps: steps.trim() || null,
      servings: Number(servings) > 0 ? Math.round(Number(servings)) : null, appliances,
      ...(draft ? { notes: draft.notes ?? null } : {}),
      ...nutritionRow(),
    }
    if (initial) await api.update(initial.id, row)
    else await api.insert({ ...row, is_favorite: false })
    onClose()
  }
  function nutritionRow() {
    const toNum = (x: string) => (x.trim() === '' ? null : Number(x.replace(',', '.')))
    const vals = { kcal: toNum(nut.kcal), protein: toNum(nut.protein), carbs: toNum(nut.carbs), fat: toNum(nut.fat) }
    if (nutChanged) return { ...vals, nutrition_source: vals.kcal ? ('manual' as const) : null }
    return draft ? { ...vals, nutrition_source: draft.nutrition_source ?? null } : {}
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (title.trim()) save() }} className="flex flex-col gap-4">
      <Field label="Gericht"><input autoFocus={!src} value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} placeholder="z. B. Ramen" /></Field>
      <div role="group" aria-labelledby="geraet-label" className="flex flex-col gap-1.5">
        <span id="geraet-label" className="label">Womit gekocht?</span>
        <div className="flex flex-wrap gap-1.5">
          {options.map((a) => (
            <button type="button" key={a} aria-pressed={appliances.includes(a)} onClick={() => toggle(a)} className={chipCls(appliances.includes(a))}>{a}</button>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <input value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom() } }} placeholder="Anderes Gerät" aria-label="Anderes Gerät" className={inputCls} />
          <button type="button" onClick={addCustom} disabled={!custom.trim()} aria-label="Gerät hinzufügen" className="w-12 h-12 shrink-0 rounded-[14px] bg-card border border-line flex items-center justify-center"><Icon name="plus" size={20} /></button>
        </div>
      </div>
      <Field label="Zutaten (eine pro Zeile, Menge zuerst)"><textarea rows={5} value={ingredients} onChange={(e) => setIngredients(e.target.value)} className={`${inputCls} py-3`} placeholder={'500 g Hackfleisch\n2 Dosen Kidneybohnen'} /></Field>
      <Field label="Zubereitung (ein Schritt pro Zeile)"><textarea rows={5} value={steps} onChange={(e) => setSteps(e.target.value)} className={`${inputCls} py-3`} /></Field>
      <div className="grid grid-cols-[1fr_2fr] gap-3">
        <Field label="Portionen"><input inputMode="numeric" value={servings} onChange={(e) => setServings(e.target.value.replace(/\D/g, ''))} className={inputCls} placeholder="–" /></Field>
        <Field label="Link (optional)"><input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} className={inputCls} placeholder="https://…" /></Field>
      </div>
      <div>
        <span className="label">Pro Portion {src?.nutrition_source === 'ai' && !nutChanged ? '· KI-Schätzung' : ''}</span>
        <div className="mt-1.5 grid grid-cols-4 gap-1.5">
          {([['kcal', 'kcal'], ['protein', 'Eiweiß g'], ['carbs', 'KH g'], ['fat', 'Fett g']] as const).map(([k, l]) => (
            <label key={k} className="flex flex-col gap-1 text-[11px] font-mono uppercase text-muted">{l}
              <input inputMode="decimal" value={nut[k]} onChange={(e) => setNut({ ...nut, [k]: e.target.value.replace(/[^\d.,]/g, '') })} className={`${inputCls} !px-2 text-center font-mono`} placeholder="–" />
            </label>
          ))}
        </div>
      </div>
      <label className="flex items-center gap-3 min-h-11"><input type="checkbox" checked={isWish} onChange={(e) => setIsWish(e.target.checked)} className="w-5 h-5 accent-green" /> Noch nie gekocht, steht auf der Wunschliste</label>
      {isWish && <Field group label="Wer wünscht es sich?"><PersonPicker value={by} onChange={setBy} /></Field>}
      <PrimaryButton type="submit" disabled={!title.trim()}>Speichern</PrimaryButton>
      {initial && (
        <button type="button" onClick={async () => {
          if (initial.photo_path) await backend.removePhoto(initial.photo_path).catch(() => {})
          await api.remove(initial.id); onDeleted?.()
        }} className="min-h-11 bg-transparent border-0 text-alert font-medium flex items-center justify-center gap-2"><Icon name="trash" size={18} /> Löschen</button>
      )}
    </form>
  )
}
