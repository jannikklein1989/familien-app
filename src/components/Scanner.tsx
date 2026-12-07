import { useEffect, useRef, useState } from 'react'
import { useApp, useTable } from '../lib/app'
import { cleanBarcode, fetchOff } from '../lib/nutrition'
import { guessCategory } from '../lib/quick'
import { STORES, type Product, type Store } from '../lib/types'
import { Icon } from './Icon'
import { Field, PrimaryButton, inputCls } from './ui'

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e']
type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> }

/** Natives BarcodeDetector (Android/Chrome), sonst ZXing als WebAssembly (iPhone/Safari), aus dem eigenen Build geladen */
async function getDetector(): Promise<Detector> {
  const Native = (globalThis as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector
  if (Native) {
    try {
      const sup = await Native.getSupportedFormats()
      if (FORMATS.some((f) => sup.includes(f))) return new Native({ formats: FORMATS.filter((f) => sup.includes(f)) })
    } catch { /* weiter mit ZXing */ }
  }
  const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
    import('barcode-detector/ponyfill'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ])
  prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } })
  return new BarcodeDetector({ formats: FORMATS as never }) as unknown as Detector
}

/** Vollbild-Kamera, liefert den ersten erkannten Barcode. Manuelle Eingabe als Ausweg. */
export function BarcodeScanner({ onCode, onClose, hint }: { onCode: (code: string) => void; onClose: () => void; hint?: string }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [manual, setManual] = useState('')
  const done = useRef(false)
  const cb = useRef(onCode)
  useEffect(() => { cb.current = onCode }, [onCode])

  useEffect(() => {
    let stream: MediaStream | null = null
    let timer: number | undefined
    let stopped = false
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false })
        if (stopped) return
        const v = video.current!
        v.srcObject = stream
        await v.play()
        const det = await getDetector()
        const tick = async () => {
          if (stopped || done.current) return
          try {
            if (v.readyState >= 2) {
              const found = (await det.detect(v)).map((b) => cleanBarcode(b.rawValue)).find(Boolean)
              if (found && !done.current) {
                done.current = true
                navigator.vibrate?.(60)
                cb.current(found)
                return
              }
            }
          } catch { /* einzelner Frame kaputt, weiter */ }
          timer = window.setTimeout(tick, 200)
        }
        tick()
      } catch (e) {
        const name = (e as { name?: string }).name
        setError(name === 'NotAllowedError' ? 'Kamera nicht erlaubt. Erlaube den Zugriff in den Einstellungen oder tipp die Nummer unter dem Strichcode ein.'
          : 'Kamera nicht verfügbar. Tipp die Nummer unter dem Strichcode ein.')
      }
    })()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  const submitManual = () => {
    const c = cleanBarcode(manual)
    if (c) { done.current = true; onCode(c) } else setError('Die Nummer hat 8 bis 14 Ziffern.')
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black flex flex-col" role="dialog" aria-modal="true" aria-label="Barcode scannen">
      <div className="flex items-center justify-between p-4 pt-[calc(env(safe-area-inset-top)+12px)] text-white">
        <span className="font-semibold">{hint ?? 'Barcode scannen'}</span>
        <button aria-label="Schließen" onClick={onClose} className="w-11 h-11 rounded-full bg-white/15 border-0 text-white flex items-center justify-center"><Icon name="close" size={20} /></button>
      </div>
      <div className="relative flex-1 overflow-hidden">
        <video ref={video} playsInline muted className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-40 rounded-[18px] border-[3px] border-lime shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" aria-hidden />
        {error && <p role="alert" className="absolute inset-x-4 bottom-4 m-0 p-3 rounded-[12px] bg-white text-[14px] text-alert">{error}</p>}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); submitManual() }} className="p-4 pb-[calc(env(safe-area-inset-bottom)+16px)] flex gap-2 bg-black">
        <input value={manual} onChange={(e) => setManual(e.target.value)} inputMode="numeric" placeholder="Nummer eintippen" aria-label="Barcode-Nummer"
          className="flex-1 min-h-12 px-3.5 rounded-[14px] bg-white/10 border border-white/25 text-white text-[16px] outline-none" />
        <button className="min-h-12 px-4 rounded-[14px] bg-lime text-lime-ink border-0 font-semibold">OK</button>
      </form>
    </div>
  )
}

type ProductDraft = Omit<Product, 'id' | 'created_at'>
const n = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.')))

/**
 * Nach dem Scan: Produkt aus eurer Liste oder von Open Food Facts holen, prüfen/ergänzen, speichern.
 * onReady bekommt das gespeicherte Produkt (z. B. um es auf die Einkaufsliste zu setzen).
 */
export function ProductLookup({ barcode, onReady, actionLabel, defaultStore }: {
  barcode: string; onReady: (p: Product) => void | Promise<void>; actionLabel: string; defaultStore?: Store | null
}) {
  const products = useTable('products')
  const { backend } = useApp()
  const [state, setState] = useState<'loading' | 'form'>('loading')
  const [draft, setDraft] = useState<ProductDraft | null>(null)
  const [existing, setExisting] = useState<Product | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancel = false
    ;(async () => {
      const own = (await backend.list('products')).find((p) => p.barcode === barcode)
      if (cancel) return
      if (own) { setExisting(own); setDraft(own); setState('form'); return }
      try {
        const off = await fetchOff(barcode)
        if (cancel) return
        if (off) setDraft({ ...off, store: defaultStore ?? null, category: guessCategory(off.name) })
        else { setNote('Nicht bei Open Food Facts gefunden. Trag den Namen ein, Nährwerte stehen auf der Packung (pro 100 g).'); setDraft(blank(barcode, defaultStore)) }
      } catch {
        if (cancel) return
        setNote('Open Food Facts nicht erreichbar. Du kannst das Produkt trotzdem von Hand anlegen.')
        setDraft(blank(barcode, defaultStore))
      }
      setState('form')
    })()
    return () => { cancel = true }
  }, [barcode, backend, defaultStore])

  if (state === 'loading' || !draft) return <p className="m-0 py-8 text-center text-muted">Suche Produkt {barcode} …</p>

  const set = (patch: Partial<ProductDraft>) => setDraft({ ...draft, ...patch })
  const save = async () => {
    setBusy(true)
    try {
      const row = { ...draft, name: draft.name.trim() }
      let saved: Product
      if (existing) { await products.update(existing.id, row); saved = { ...existing, ...row } }
      else saved = await products.insert(row)
      await onReady(saved)
    } finally { setBusy(false) }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (draft.name.trim()) save() }} className="flex flex-col gap-3">
      {existing && <p className="m-0 text-[13px] text-green font-semibold">✓ Kennt ihr schon</p>}
      {!existing && draft.source === 'off' && <p className="m-0 text-[13px] text-muted">Gefunden bei Open Food Facts. Kurz prüfen, dann speichern.</p>}
      {note && <p className="m-0 text-[13px] text-alert">{note}</p>}
      <Field label="Produkt"><input value={draft.name} onChange={(e) => set({ name: e.target.value })} className={inputCls} placeholder="z. B. Skyr Natur" autoFocus={!draft.name} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Marke"><input value={draft.brand ?? ''} onChange={(e) => set({ brand: e.target.value || null })} className={inputCls} /></Field>
        <Field label={`Packung (${draft.unit})`}><input inputMode="decimal" value={draft.package_size ?? ''} onChange={(e) => set({ package_size: n(e.target.value) })} className={inputCls} /></Field>
      </div>
      <div>
        <span className="label">Pro 100 {draft.unit}</span>
        <div className="mt-1.5 grid grid-cols-4 gap-1.5">
          {([['kcal_100', 'kcal'], ['protein_100', 'Eiweiß'], ['carbs_100', 'KH'], ['fat_100', 'Fett']] as const).map(([k, l]) => (
            <label key={k} className="flex flex-col gap-1 text-[11px] font-mono uppercase text-muted">{l}
              <input inputMode="decimal" value={draft[k] ?? ''} onChange={(e) => set({ [k]: n(e.target.value) })} className={`${inputCls} !px-2 text-center font-mono`} />
            </label>
          ))}
        </div>
      </div>
      <div role="radiogroup" aria-label="Laden" className="grid grid-cols-3 gap-1.5">
        {[...STORES, null].map((s) => (
          <button type="button" role="radio" aria-checked={(draft.store ?? null) === s} key={s ?? 'egal'} onClick={() => set({ store: s })}
            className={`min-h-11 rounded-[12px] border text-[14px] ${(draft.store ?? null) === s ? 'bg-green text-white border-green' : 'bg-card border-line'}`}>{s ?? 'Egal'}</button>
        ))}
      </div>
      <PrimaryButton type="submit" disabled={busy || !draft.name.trim()}>{busy ? 'Speichere …' : actionLabel}</PrimaryButton>
    </form>
  )
}

function blank(barcode: string, store?: Store | null): ProductDraft {
  return { barcode, name: '', brand: null, kcal_100: null, protein_100: null, carbs_100: null, fat_100: null, unit: 'g', package_size: null, store: store ?? null, category: null, source: 'manual' }
}
