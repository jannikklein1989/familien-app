import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTable } from '../lib/app'
import type { Product } from '../lib/types'
import { Icon } from '../components/Icon'
import { BarcodeScanner, ProductLookup } from '../components/Scanner'
import { Card, Empty, PageHeader, Sheet, inputCls } from '../components/ui'

/** Alle gescannten Produkte: Nährwerte prüfen, Laden festlegen, löschen */
export default function Produkte() {
  const api = useTable('products')
  const [q, setQ] = useState('')
  const [scan, setScan] = useState<'camera' | string | null>(null)
  const list = api.rows
    .filter((p) => !q.trim() || `${p.name} ${p.brand ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))

  return (
    <div>
      <Link to="/mehr" className="mt-4 inline-flex items-center gap-1 text-[14px] text-ink no-underline min-h-11"><Icon name="back" size={18} /> Mehr</Link>
      <PageHeader eyebrow={`${api.rows.length} gespeichert`} title="Produkte" right={
        <button aria-label="Produkt scannen" onClick={() => setScan('camera')} className="w-12 h-12 rounded-full bg-lime text-lime-ink flex items-center justify-center border-0"><Icon name="barcode" size={22} stroke={2.2} /></button>
      } />
      <p className="m-0 mt-2 text-[13px] text-muted">Was ihr einmal scannt, kennt die App beim nächsten Mal: für die Einkaufsliste und für genaue Kalorien im Gericht.</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Suchen" aria-label="Produkte durchsuchen" className={`${inputCls} mt-4`} />
      {api.rows.length === 0 && <Empty title="Noch nichts gescannt" text="Scann eine leere Packung im Einkauf oder eine Zutat im Gericht." />}
      {list.length > 0 && (
        <Card className="mt-3 px-3.5">
          {list.map((p) => <Row key={p.id} p={p} onOpen={() => p.barcode && setScan(p.barcode)} onDelete={() => api.remove(p.id)} />)}
        </Card>
      )}
      {scan === 'camera' && <BarcodeScanner onCode={setScan} onClose={() => setScan(null)} />}
      <Sheet open={!!scan && scan !== 'camera'} onClose={() => setScan(null)} title="Produkt">
        {scan && scan !== 'camera' && <ProductLookup key={scan} barcode={scan} actionLabel="Speichern" onReady={() => setScan(null)} />}
      </Sheet>
    </div>
  )
}

function Row({ p, onOpen, onDelete }: { p: Product; onOpen: () => void; onDelete: () => void }) {
  return (
    <div className="flex items-center gap-2 min-h-14 border-b border-line-soft last:border-b-0">
      <button onClick={onOpen} className="flex-1 min-w-0 text-left bg-transparent border-0 p-0 text-ink py-1.5">
        <span className="block text-[15px] font-semibold truncate">{p.name}{p.brand ? <span className="font-normal text-muted"> · {p.brand}</span> : null}</span>
        <span className="block text-[12px] text-muted font-mono">
          {p.kcal_100 != null ? `${Math.round(p.kcal_100)} kcal/100 ${p.unit}` : 'ohne Nährwerte'}{p.store ? ` · ${p.store}` : ''}
        </span>
      </button>
      <button aria-label={`${p.name} löschen`} onClick={onDelete} className="w-10 h-10 rounded-full bg-transparent border-0 text-muted flex items-center justify-center"><Icon name="trash" size={18} /></button>
    </div>
  )
}
