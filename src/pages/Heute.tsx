import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp, useTable } from '../lib/app'
import { longDate, today } from '../lib/dates'
import { kcalLabel, macroLabel } from '../lib/nutrition'
import { useTodaysMeal } from '../lib/useTodaysMeal'
import { STORES } from '../lib/types'
import { Icon } from '../components/Icon'
import { Card } from '../components/ui'
import { Logo } from '../components/Logo'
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

  const sub = open.length === 0 ? 'Alles erledigt. Stark.' : 'offen. Machbar.'
  const shopSub = shopOpen.length === 0 ? 'Liste ist leer' : [...perStore.filter((x) => x.n).map((x) => `${x.st} ${x.n}`), anyStore ? `egal ${anyStore}` : ''].filter(Boolean).join(' · ')

  return (
    <div>
      <div className="flex justify-between items-center pt-5">
        <div className="flex items-center gap-2.5">
          <Logo size={38} />
          <span className="font-mono text-[11px] tracking-[0.16em] uppercase text-muted">Kleinekathöfer</span>
        </div>
        <Link to="/mehr" aria-label="Mehr und Profil"
          className={`w-11 h-11 rounded-full flex items-center justify-center font-bold text-[15px] no-underline ${me.color === 'irene' ? 'bg-irene text-[#2A1405]' : 'bg-jannik text-white'}`}>
          {me.display_name.charAt(0)}
        </Link>
      </div>

      <div className="mt-5 label !text-green">{longDate(today())}</div>
      <h1 className="m-0 mt-1.5 text-[40px] leading-none font-bold tracking-[-1.6px]">{greeting()},<br />{me.display_name}.</h1>

      <div className="mt-5 grid grid-cols-2 gap-2.5">
        {/* Heute gibt's */}
        <Link to="/essen" className="col-span-2 no-underline block rounded-[24px] bg-green text-white overflow-hidden active:scale-[0.99] transition-transform">
          {meal ? (
            <div className="flex items-stretch min-h-[132px]">
              <div className="flex-1 min-w-0 p-[18px] flex flex-col justify-between gap-2">
                <div className="font-mono text-[10px] tracking-[0.16em] uppercase text-lime">Heute gibt's{meal.more > 0 ? ` · +${meal.more}` : ''}</div>
                <div className="text-[25px] font-bold leading-[1.05] tracking-[-0.8px] line-clamp-2">{meal.recipe.title}</div>
                <div className="flex flex-wrap gap-1.5">
                  {kcalLabel(meal.recipe)
                    ? <span className="rounded-full bg-lime text-lime-ink px-2.5 py-1 text-[12px] font-semibold">{kcalLabel(meal.recipe)}</span>
                    : <span className="rounded-full bg-white/15 px-2.5 py-1 text-[12px]">kcal noch offen</span>}
                  {macroLabel(meal.recipe) && <span className="rounded-full bg-white/15 px-2.5 py-1 text-[12px] truncate max-w-full">{macroLabel(meal.recipe)}</span>}
                </div>
              </div>
              {photo
                ? <img src={photo} alt="" className="w-[124px] object-cover shrink-0" />
                : <div className="w-[96px] shrink-0 flex items-center justify-center pr-4"><span className="w-[80px] h-[80px] rounded-full bg-lime text-lime-ink flex items-center justify-center"><Icon name="bowl" size={40} /></span></div>}
            </div>
          ) : (
            <div className="p-[18px] flex items-center gap-3 min-h-[100px]">
              <span className="w-14 h-14 rounded-full bg-lime text-lime-ink flex items-center justify-center shrink-0"><Icon name="bowl" size={28} /></span>
              <div className="flex-1">
                <div className="text-[18px] font-bold">Heute ist noch nichts geplant</div>
                <div className="text-[13px] text-white/75">Zum Wochenplan, Claude füllt auf Wunsch auf.</div>
              </div>
              <Icon name="chevron" size={18} className="text-lime" />
            </div>
          )}
        </Link>

        <Link to="/todos" className="no-underline rounded-[24px] bg-lime text-lime-ink p-4 min-h-[124px] flex flex-col justify-between active:scale-[0.98] transition-transform">
          <span className="font-mono text-[10px] tracking-[0.16em] uppercase">To-dos</span>
          <span className="text-[46px] font-bold leading-none tracking-[-2px]">{open.length}</span>
          <span className="text-[13px]">{sub}</span>
        </Link>
        <Link to="/einkauf" className="no-underline rounded-[24px] bg-coral text-coral-ink p-4 min-h-[124px] flex flex-col justify-between active:scale-[0.98] transition-transform">
          <span className="font-mono text-[10px] tracking-[0.16em] uppercase">Einkauf</span>
          <span className="text-[46px] font-bold leading-none tracking-[-2px]">{shopOpen.length}</span>
          <span className="text-[13px] truncate">{shopSub}</span>
        </Link>

        {open.length > 0 && (
          <Card className="col-span-2 px-4 pt-2 pb-1 !border-transparent">
            {open.slice(0, 5).map((x) => <TodoRow key={x.id} todo={x} api={todos} />)}
            {open.length > 5 && <Link to="/todos" className="block mb-2.5 text-[13px] text-muted no-underline">und {open.length - 5} weitere →</Link>}
          </Card>
        )}
      </div>
    </div>
  )
}
