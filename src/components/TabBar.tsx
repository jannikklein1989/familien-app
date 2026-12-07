import { NavLink } from 'react-router-dom'
import { Icon, type IconName } from './Icon'

const tabs: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Heute', icon: 'pulse' },
  { to: '/todos', label: 'To-dos', icon: 'check' },
  { to: '/einkauf', label: 'Einkauf', icon: 'cart' },
  { to: '/essen', label: 'Essen', icon: 'bowl' },
]

function Tab({ t }: { t: (typeof tabs)[number] }) {
  return (
    <NavLink to={t.to} end={t.to === '/'} aria-label={t.label} title={t.label}
      className={({ isActive }) => `w-[52px] h-[52px] rounded-full flex items-center justify-center transition-colors ${isActive ? 'bg-lime text-lime-ink' : 'text-[#B9B8B0] active:text-white'}`}>
      {({ isActive }) => <Icon name={t.icon} size={23} stroke={isActive ? 2.3 : 2} />}
    </NavLink>
  )
}

export function TabBar({ onMic }: { onMic: () => void }) {
  return (
    <nav aria-label="Hauptnavigation" className="tabbar fixed inset-x-3.5 z-40">
      <div className="max-w-[492px] mx-auto h-[68px] rounded-full bg-night flex items-center justify-around px-2 shadow-[0_14px_34px_rgba(20,20,19,0.28)]">
        <Tab t={tabs[0]} />
        <Tab t={tabs[1]} />
        <button aria-label="Einsprechen oder eintippen" onClick={onMic}
          className="w-[60px] h-[60px] rounded-full bg-coral text-coral-ink flex items-center justify-center active:scale-95 transition-transform">
          <Icon name="mic" size={27} stroke={2.3} />
        </button>
        <Tab t={tabs[2]} />
        <Tab t={tabs[3]} />
      </div>
    </nav>
  )
}
