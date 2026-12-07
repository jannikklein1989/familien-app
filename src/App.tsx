import { useEffect, useState } from 'react'
import { HashRouter, MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { AppProvider } from './lib/app'
import { missingEnv, supabase } from './lib/supabase'
import type { Profile } from './lib/types'
import { TabBar } from './components/TabBar'
import { QuickAdd } from './components/QuickAdd'
import Heute from './pages/Heute'
import Todos from './pages/Todos'
import Einkauf from './pages/Einkauf'
import Essen from './pages/Essen'
import Mehr from './pages/Mehr'
import Vertraege from './pages/Vertraege'
import Produkte from './pages/Produkte'
import { Login, NewPassword, Onboarding } from './pages/Auth'

// In der Vorschau (eingebettet) ohne URL-Hash navigieren
const Router = import.meta.env.VITE_PREVIEW === '1' ? MemoryRouter : HashRouter

function Shell() {
  const [quick, setQuick] = useState(false)
  return (
    <Router>
      {!supabase && import.meta.env.PROD && import.meta.env.VITE_PREVIEW !== '1' && (
        <div role="alert" className="bg-alert text-white text-[13px] px-4 py-2.5 text-center">
          Nicht mit Supabase verbunden, die App läuft im Demo-Modus ohne KI. In Vercel fehlt: {missingEnv.join(', ')}. Danach neu deployen.
        </div>
      )}
      <main className="max-w-[520px] mx-auto px-[18px] pb-safe">
        <Routes>
          <Route path="/" element={<Heute />} />
          <Route path="/todos" element={<Todos />} />
          <Route path="/einkauf" element={<Einkauf />} />
          <Route path="/essen" element={<Essen />} />
          <Route path="/mehr" element={<Mehr />} />
          <Route path="/vertraege" element={<Vertraege />} />
          <Route path="/produkte" element={<Produkte />} />
        </Routes>
      </main>
      <TabBar onMic={() => setQuick(true)} />
      <QuickAdd open={quick} onClose={() => setQuick(false)} />
    </Router>
  )
}

export default function App() {
  if (!supabase) {
    return <AppProvider><Shell /></AppProvider>
  }
  return <AuthGate />
}

function AuthGate() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  // true, wenn jemand über den Link aus "Passwort vergessen" kommt
  const [recovery, setRecovery] = useState(false)
  const [profile, setProfile] = useState<(Profile & { household_id: string | null }) | null | undefined>(undefined)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    supabase!.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase!.auth.onAuthStateChange((e, s) => {
      setSession(s)
      if (e === 'PASSWORD_RECOVERY') setRecovery(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const loadProfile = () => {
    if (!session) return
    supabase!.from('profiles').select('id, display_name, color, household_id').eq('id', session.user.id).maybeSingle()
      .then(({ data, error }) => {
        // Bei einem Fehler nicht ins Einrichten springen, sonst entsteht bei jedem Tipp ein neuer Haushalt
        if (error) { setLoadError(error.message); return }
        setLoadError(null)
        setProfile(data)
      })
  }
  useEffect(loadProfile, [session])

  if (session === undefined) return null
  if (!session) return <Login />
  if (recovery) return <NewPassword onDone={() => setRecovery(false)} />
  if (loadError) return (
    <div className="min-h-dvh grid place-items-center p-6 text-center">
      <div>
        <p className="text-[17px] font-semibold m-0">Daten konnten nicht geladen werden</p>
        <p className="text-muted text-[14px] mt-2 mb-4">{loadError}</p>
        <button type="button" onClick={loadProfile} className="min-h-11 px-5 rounded-[12px] bg-green text-white">Nochmal versuchen</button>
      </div>
    </div>
  )
  if (profile === undefined) return null
  if (!profile?.household_id) return <Onboarding onDone={loadProfile} defaultName={session.user.user_metadata?.full_name?.split(' ')[0] ?? ''} />
  return <AppProvider me={profile}><Shell /></AppProvider>
}
