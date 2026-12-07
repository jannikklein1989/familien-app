import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp, useTable } from '../lib/app'
import { longDate, today } from '../lib/dates'
import { kcalLabel, macroLabel } from '../lib/nutrition'
import { useTodaysMeal } from '../lib/useTodaysMeal'
import { STORES } from '../lib/types'
import { Icon } from '../components/Icon'
import { Card, IconChip } from '../components/ui'
import { TodoRow } from './Todos'

function greeting() {
  const h = new Date().getHours()
  if (h < 11) return 'Guten Morgen'
  if (h < 17) return 'Hallo'
  return 'Guten Abend'
}

/** Foto-URL für das heutige Gericht */
function usePhoto(ref: string | null | undefined) {
  const { backend } = useApp()
  const [urls, setUrls] = useState<Record<string, string>>({})
  useEffect(() => {
    if (ref) backend.photoUrls([ref]).then(setUrls).catch(() => {})
  }, [backend, ref])
  return ref ? urls[ref] : undefined
}

export default function Heute() {
  const { me } = useApp()
  const todos = useTable('todos')
  const shop = useTable('shopping_items')
  const meal = useTodaysMeal()
  const photo = usePhoto(meal?.recipe.photo_path)

  const open = todos.rows.filter((x) => !x.done_at).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const shopOpen = shop.rows.filter((s) => !s.checked)
  const perStore = STORES.map((st) => ({ st, n: shopOpen.filter((s) => s.store === st).length }))
  const anyStore = shopOpen.filter((s) => !s.store).length

  const sub = open.length === 0 ? 'Keine offenen To-dos. Stark.' : open.length === 1 ? '1 To-do offen. Machbar.' : `${open.length} To-dos offen. Machbar.`

  return (
    <div>
      <div className="flex justify-between items-center pt-6">
        <div className="flex items-baseline gap-2.5">
          <span className="text-[26px] font-bold tracking-[-0.5px]">KK</span>
          <span className="font-mono text-[11px] tracking-[0.28em] text-muted">HOME</span>
        </div>
        <Link to="/mehr" aria-label="Mehr und Profil"
          className={`w-11 h-11 rounded-full flex items-center justify-center font-bold text-[15px] no-underline ${me.color === 'irene' ? 'bg-irene text-[#2A1405]' : 'bg-jannik text-white'}`}>
          {me.display_name.charAt(0)}
        </Link>
      </div>

      <div className="mt-6 label !text-green flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-green inline-block" />{longDate(today())}</div>
      <h1 className="m-0 mt-2 text-[34px] leading-[1.05] font-semibold tracking-[-1px]">{greeting()}, {me.display_name}.</h1>
      <p className="m-0 mt-1.5 text-[15px] text-muted">{sub}</p>

      {/* Heute gibt's */}
      <Link to="/essen" className="no-underline text-ink block mt-5">
        <Card className="overflow-hidden">
          {meal ? (
            <div className="flex items-stretch">
              {photo
                ? <img src={photo} alt="" className="w-[104px] object-cover bg-line shrink-0" />
                : <div className="w-[104px] shrink-0 bg-[#EEE8FF] text-[#8E6BFF] flex items-center justify-center"><Icon name="bowl" size={34} /></div>}
              <div className="flex-1 min-w-0 p-3.5">
                <div className="label !text-[10px]">Heute gibt's</div>
                <div className="mt-1 text-[20px] font-semibold leading-tight line-clamp-2">{meal.recipe.title}</div>
                {kcalLabel(meal.recipe)
                  ? <div className="mt-1.5 flex items-center gap-1.5 text-[13px]"><Icon name="flame" size={15} className="text-[#FF6B4A]" /><span className="font-mono font-bold">{kcalLabel(meal.recipe)}</span><span className="text-muted">/ Portion</span></div>
                  : <div className="mt-1.5 text-[13px] text-muted">kcal noch offen</div>}
                {macroLabel(meal.recipe) && <div className="text-[12px] text-muted truncate">{macroLabel(meal.recipe)}</div>}
                {meal.more > 0 && <div className="text-[12px] text-muted">+ {meal.more} weiteres</div>}
              </div>
            </div>
          ) : (
            <div className="p-3.5 flex items-center gap-3">
              <IconChip name="bowl" color="violet" size={40} />
              <div className="flex-1">
                <div className="text-[16px] font-semibold">Heute ist noch nichts geplant</div>
                <div className="text-[13px] text-muted">Zum Wochenplan, Claude füllt auf Wunsch auf.</div>
              </div>
              <Icon name="chevron" size={18} className="text-muted" />
            </div>
          )}
        </Card>
      </Link>

      <Card className="mt-3 px-3.5 pt-3.5 pb-1">
        <div className="flex justify-between items-center">
          <span className="label">Offene To-dos</span>
          <Link to="/todos" className="text-[13px] text-ink no-underline">Alle →</Link>
        </div>
        {open.length === 0 ? (
          <div className="py-6 text-center">
            <div className="label">Inbox zero</div>
            <div className="mt-1.5 text-muted">Nichts offen.</div>
          </div>
        ) : (
          <div className="mt-1">{open.slice(0, 5).map((x) => <TodoRow key={x.id} todo={x} api={todos} />)}</div>
        )}
        {open.length > 5 && <p className="m-0 mb-2.5 text-[13px] text-muted">und {open.length - 5} weitere</p>}
      </Card>

      <Link to="/einkauf" className="no-underline text-ink block mt-3">
        <Card className="p-3.5 flex items-center gap-3">
          <IconChip name="cart" color="yellow" size={40} />
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-[20px] font-bold">{shopOpen.length}</span>
              <span className="text-[15px] font-semibold">{shopOpen.length === 1 ? 'Artikel' : 'Artikel'} auf der Liste</span>
            </div>
            <div className="text-[13px] text-muted truncate">
              {shopOpen.length === 0 ? 'Liste ist leer' : [...perStore.filter((x) => x.n).map((x) => `${x.st} ${x.n}`), anyStore ? `egal ${anyStore}` : ''].filter(Boolean).join(' · ')}
            </div>
          </div>
          <Icon name="chevron" size={18} className="text-muted" />
        </Card>
      </Link>
    </div>
  )
}
