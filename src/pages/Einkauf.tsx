import { useMemo, useRef, useState } from 'react'
import { useApp, useTable } from '../lib/app'
import { CATEGORY_ORDER, UNITS, formatQty, guessCategory, parseQty, qtyStep, type Unit } from '../lib/quick'
import { STORES, type Product, type ShoppingItem, type Store } from '../lib/types'
import { BarcodeScanner, ProductLookup } from '../components/Scanner'
import { Icon } from '../components/Icon'
import { Card, Empty, Field, PageHeader, PrimaryButton, Sheet, inputCls } from '../components/ui'

type Api = ReturnType<typeof useTable<'shopping_items'>>

type View = 'all' | Store
const VIEW_KEY = 'kk-einkauf-laden'

/** Kurzer Hinweis unten mit "Rückgängig" */
function useUndo() {
  const [undo, setUndo] = useState<{ text: string; run: () => void } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const show = (text: string, run: () => void) => {
    window.clearTimeout(timer.current)
    setUndo({ text, run })
    timer.current = window.setTimeout(() => setUndo(null), 6000)
  }
  const bar = undo && (
    <div role="status" className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+96px)] z-40 px-4 flex justify-center pointer-events-none">
      <div className="pointer-events-auto max-w-[480px] w-full flex items-center gap-3 rounded-[14px] bg-ink text-white px-4 min-h-12 shadow-lg">
        <span className="flex-1 text-[14px] truncate">{undo.text}</span>
        <button onClick={() => { undo.run(); setUndo(null) }} className="min-h-10 px-2 bg-transparent border-0 text-lime font-semibold flex items-center gap-1.5"><Icon name="undo" size={16} /> Rückgängig</button>
      </div>
    </div>
  )
  return { show, bar }
}

export default function Einkauf() {
  const api = useTable('shopping_items')
  const { backend } = useApp()
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<ShoppingItem | null>(null)
  const [view, setViewState] = useState<View>(() => {
    try { const v = localStorage.getItem(VIEW_KEY); return v === 'Rewe' || v === 'Aldi' ? v : 'all' } catch { return 'all' }
  })
  const setView = (v: View) => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v) } catch { /* egal */ } }
  const [scan, setScan] = useState<'camera' | string | null>(null) // 'camera' oder erkannter Barcode
  const undo = useUndo()

  // Im Laden: Einträge dieses Ladens plus alles ohne festen Laden
  const inView = (s: ShoppingItem) => view === 'all' || !s.store || s.store === view
  const rows = api.rows.filter(inView)
  const openCount = (v: View) => api.rows.filter((s) => !s.checked && (v === 'all' || !s.store || s.store === v)).length
  const checked = rows.filter((s) => s.checked)
  // Abgehakte bleiben in ihrer Gruppe (durchgestrichen) und rutschen nach unten
  const byCat = useMemo(() => {
    const m = new Map<string, ShoppingItem[]>()
    for (const s of rows) m.set(s.category, [...(m.get(s.category) ?? []), s])
    for (const list of m.values()) list.sort((a, b) => Number(a.checked) - Number(b.checked) || a.created_at.localeCompare(b.created_at))
    return [...m.entries()].sort((a, b) => CATEGORY_ORDER.indexOf(a[0]) - CATEGORY_ORDER.indexOf(b[0]))
  }, [rows])
  const suggestions = useMemo(() => [...new Set(api.rows.map((s) => s.name))], [api.rows])
  const store: Store | null = view === 'all' ? null : view

  const add = async () => {
    const parts = name.split(',').map((s) => s.trim()).filter(Boolean)
    for (const p of parts) {
      const m = p.match(/^(\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l|x|×|stk\.?|stück|pck\.?|packung)?)\s+(.+)$/i)
      const n = m ? m[2] : p
      const q = m ? parseQty(m[1]) : null
      const quantity = q ? formatQty(q.amount, q.unit) : null
      const existing = api.rows.find((c) => c.name.toLowerCase() === n.toLowerCase())
      if (existing) await api.update(existing.id, { checked: false, quantity: quantity ?? existing.quantity, store: existing.store ?? store })
      else await api.insert({ name: n.charAt(0).toUpperCase() + n.slice(1), quantity, category: guessCategory(n), checked: false, store })
    }
    setName('')
  }

  const toggle = async (item: ShoppingItem) => {
    await api.update(item.id, { checked: !item.checked })
    if (!item.checked) undo.show(`${item.name} abgehakt`, () => api.update(item.id, { checked: false }))
  }

  const clearChecked = async () => {
    const gone = checked
    for (const s of gone) await backend.remove('shopping_items', s.id)
    api.reload()
    undo.show(`${gone.length} entfernt`, async () => {
      for (const s of gone) {
        const { id: _id, ...rest } = s
        await backend.insert('shopping_items', rest)
      }
      api.reload()
    })
  }

  const fromProduct = async (p: Product) => {
    const existing = api.rows.find((c) => c.name.toLowerCase() === p.name.toLowerCase())
    if (existing) await api.update(existing.id, { checked: false, store: p.store ?? existing.store ?? null })
    else await api.insert({ name: p.name, quantity: null, category: p.category || guessCategory(p.name), checked: false, store: p.store ?? store })
    setScan(null)
    undo.show(`${p.name} steht auf der Liste`, () => {})
  }

  return (
    <div>
      <PageHeader eyebrow={backend.mode === 'supabase' ? 'Live mit euch beiden' : 'Demo · nur dieses Gerät'} title="Einkauf" right={
        <button aria-label="Leere Packung scannen" onClick={() => setScan('camera')} className="w-12 h-12 rounded-full bg-lime text-lime-ink flex items-center justify-center border-0"><Icon name="barcode" size={22} stroke={2.2} /></button>
      } />
      <div role="tablist" aria-label="Laden" className="mt-4 p-[3px] rounded-[12px] bg-[#E3E8DD] grid grid-cols-3">
        {(['all', ...STORES] as View[]).map((v) => (
          <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}
            className={`h-10 rounded-[10px] border-0 text-[14px] ${view === v ? 'bg-card font-semibold shadow-sm text-ink' : 'bg-transparent text-[#3F4450]'}`}>
            {v === 'all' ? 'Alle' : v} · {openCount(v)}
          </button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) add() }} className="mt-2 flex gap-2 sticky top-0 z-10 bg-bg py-2">
        <input value={name} onChange={(e) => setName(e.target.value)} list="shop-suggest" placeholder={store ? `Für ${store}, z. B. 500 g Hack` : 'z. B. 500 g Hack, Milch'}
          aria-label="Artikel hinzufügen" className={inputCls} />
        <datalist id="shop-suggest">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
        <button aria-label="Hinzufügen" className="w-12 h-12 shrink-0 rounded-[14px] bg-green text-lime flex items-center justify-center border-0"><Icon name="plus" size={24} stroke={2.4} /></button>
      </form>
      <p className="m-0 text-[12px] text-muted">{view === 'all' ? 'Tipp auf einen Artikel für Menge und Laden.' : `Zeigt alles für ${view} plus Artikel ohne festen Laden.`}</p>

      {rows.length === 0 && <Empty title="Alles da" text={view === 'all' ? 'Die Liste ist leer.' : `Für ${view} steht nichts drauf.`} />}
      {byCat.map(([cat, items]) => (
        <section key={cat} className="mt-4">
          <h2 className="label m-0 mb-2">{cat}</h2>
          <Card className="px-3.5">
            {items.map((s) => <Row key={s.id} item={s} showStore={view === 'all'} onToggle={() => toggle(s)} onEdit={() => setEditing(s)} />)}
          </Card>
        </section>
      ))}

      {checked.length > 0 && (
        <div className="mt-5 flex justify-end">
          <button onClick={clearChecked} className="min-h-11 px-4 rounded-[12px] bg-card border border-line text-[14px] flex items-center gap-1.5">
            <Icon name="trash" size={16} /> {checked.length} abgehakte entfernen
          </button>
        </div>
      )}

      <Sheet open={!!editing} onClose={() => setEditing(null)} title="Artikel">
        {editing && <ItemForm key={editing.id} item={editing} api={api} onClose={() => setEditing(null)} />}
      </Sheet>
      {scan === 'camera' && <BarcodeScanner hint="Leere Packung scannen" onCode={setScan} onClose={() => setScan(null)} />}
      <Sheet open={!!scan && scan !== 'camera'} onClose={() => setScan(null)} title="Auf die Einkaufsliste">
        {scan && scan !== 'camera' && <ProductLookup key={scan} barcode={scan} defaultStore={store} actionLabel="Auf die Liste" onReady={fromProduct} />}
      </Sheet>
      {undo.bar}
    </div>
  )
}

function Row({ item, showStore, onToggle, onEdit }: { item: ShoppingItem; showStore: boolean; onToggle: () => void; onEdit: () => void }) {
  return (
    <div className="flex items-center gap-1 min-h-[54px] border-b border-line-soft last:border-b-0">
      {/* Nur das Häkchen hakt ab, mit großer Trefffläche */}
      <label className="w-11 h-11 -ml-2 flex items-center justify-center shrink-0 cursor-pointer">
        <input type="checkbox" checked={item.checked} onChange={onToggle}
          aria-label={`${item.name} ${item.checked ? 'wieder offen' : 'abhaken'}`} className="w-[22px] h-[22px] m-0 accent-green" />
      </label>
      <button type="button" onClick={onEdit} className="flex-1 min-w-0 flex items-center gap-2 min-h-11 bg-transparent border-0 p-0 text-left text-ink">
        <span className={`flex-1 text-[16px] truncate ${item.checked ? 'line-through text-muted' : ''}`}>{item.name}</span>
        {showStore && item.store && <span className={`font-mono text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded-[6px] ${item.store === 'Rewe' ? 'bg-[#FDE2E2] text-[#9B1C1C]' : 'bg-[#DCE8FB] text-[#1E3A8A]'}`}>{item.store}</span>}
        {item.quantity
          ? <span className={`font-mono text-[13px] px-2 py-1 rounded-[8px] ${item.checked ? 'text-muted' : 'bg-bg text-ink'}`}>{item.quantity}</span>
          : !item.checked && <span className="font-mono text-[12px] text-muted px-2">+ Menge</span>}
      </button>
    </div>
  )
}

function ItemForm({ item, api, onClose }: { item: ShoppingItem; api: Api; onClose: () => void }) {
  const init = parseQty(item.quantity)
  const [name, setName] = useState(item.name)
  const [amount, setAmount] = useState<number | null>(init.amount)
  const [unit, setUnit] = useState<Unit>(init.unit)
  const [category, setCategory] = useState(item.category)
  const [store, setStore] = useState<Store | null>(item.store ?? null)

  const step = (dir: 1 | -1) => {
    const s = qtyStep(unit, amount)
    const next = Math.max(0, Math.round(((amount ?? 0) + dir * s) * 100) / 100)
    setAmount(next === 0 ? null : next)
  }
  const save = async () => {
    await api.update(item.id, { name: name.trim(), quantity: formatQty(amount, unit), category, store })
    onClose()
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) save() }} className="flex flex-col gap-4">
      <Field label="Artikel"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></Field>
      <Field label="Menge">
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Weniger" onClick={() => step(-1)} className="w-12 h-12 shrink-0 rounded-[14px] bg-card border border-line text-[22px]">−</button>
          <input inputMode="decimal" value={amount ?? ''} placeholder="–" aria-label="Menge"
            onChange={(e) => { const v = e.target.value.replace(',', '.'); setAmount(v === '' ? null : Number(v)) }}
            className={`${inputCls} text-center font-mono`} />
          <button type="button" aria-label="Mehr" onClick={() => step(1)} className="w-12 h-12 shrink-0 rounded-[14px] bg-card border border-line text-[22px]">+</button>
        </div>
      </Field>
      <div role="radiogroup" aria-label="Einheit" className="grid grid-cols-4 gap-1.5">
        {UNITS.map((u) => (
          <button type="button" role="radio" aria-checked={unit === u} key={u} onClick={() => setUnit(u)}
            className={`min-h-11 rounded-[12px] border text-[14px] ${unit === u ? 'bg-green text-white border-green' : 'bg-card border-line'}`}>{u}</button>
        ))}
      </div>
      <div role="radiogroup" aria-label="Laden" className="flex flex-col gap-1.5">
        <span className="label">Laden</span>
        <div className="grid grid-cols-3 gap-1.5">
          {[...STORES, null].map((s) => (
            <button type="button" role="radio" aria-checked={store === s} key={s ?? 'egal'} onClick={() => setStore(s)}
              className={`min-h-11 rounded-[12px] border text-[14px] ${store === s ? 'bg-green text-white border-green' : 'bg-card border-line'}`}>{s ?? 'Egal'}</button>
          ))}
        </div>
      </div>
      <Field label="Bereich (Gang)">
        <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
          {CATEGORY_ORDER.map((c) => <option key={c}>{c}</option>)}
        </select>
      </Field>
      <PrimaryButton type="submit" disabled={!name.trim()}>Speichern</PrimaryButton>
      <button type="button" onClick={async () => { await api.remove(item.id); onClose() }} className="min-h-11 bg-transparent border-0 text-alert font-medium flex items-center justify-center gap-2">
        <Icon name="trash" size={18} /> Löschen
      </button>
    </form>
  )
}
