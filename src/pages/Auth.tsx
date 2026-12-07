import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { Icon } from '../components/Icon'
import { Field, PrimaryButton, inputCls } from '../components/ui'

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main className="max-w-[440px] mx-auto px-6 pt-16 pb-10">
      <div className="w-14 h-14 rounded-[16px] bg-green text-lime flex items-center justify-center"><Icon name="check" size={30} stroke={2.4} /></div>
      {children}
    </main>
  )
}

type Mode = 'login' | 'register' | 'forgot'

/** Supabase-Fehlermeldungen auf Deutsch, damit Irene und Jannik nicht raten müssen */
function deutsch(msg: string): string {
  const m = msg.toLowerCase()
  if (m.includes('invalid login credentials')) return 'E-Mail oder Passwort stimmt nicht.'
  if (m.includes('email not confirmed')) return 'Bitte bestätige zuerst deine E-Mail (Link im Postfach).'
  if (m.includes('already registered') || m.includes('already been registered')) return 'Mit dieser E-Mail gibt es schon ein Konto. Melde dich an oder nutze "Passwort vergessen".'
  if (m.includes('password should be at least') || m.includes('weak')) return 'Das Passwort ist zu kurz oder zu einfach (mindestens 8 Zeichen).'
  if (m.includes('rate limit') || m.includes('security purposes')) return 'Zu viele Versuche, bitte kurz warten und nochmal probieren.'
  if (m.includes('signups not allowed') || m.includes('signup is disabled')) return 'Neue Konten sind gerade gesperrt.'
  return msg
}

export function Login() {
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const redirectTo = location.origin + location.pathname

  const switchTo = (m: Mode) => { setMode(m); setErr(null); setInfo(null) }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null); setInfo(null); setBusy(true)
    const auth = supabase!.auth
    if (mode === 'login') {
      const { error } = await auth.signInWithPassword({ email, password })
      if (error) setErr(deutsch(error.message))
    } else if (mode === 'register') {
      const { data, error } = await auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } })
      if (error) setErr(deutsch(error.message))
      // Ohne Session ist die Bestätigungsmail in Supabase aktiv
      else if (!data.session) setInfo('Fast geschafft: Schau in dein Postfach und bestätige deine E-Mail. Danach kannst du dich hier anmelden.')
    } else {
      const { error } = await auth.resetPasswordForEmail(email, { redirectTo })
      if (error) setErr(deutsch(error.message))
      else setInfo('Wenn es ein Konto mit dieser E-Mail gibt, kommt gleich eine Mail mit einem Link. Darüber legst du ein neues Passwort fest.')
    }
    setBusy(false)
  }

  const title = mode === 'login' ? 'Anmelden' : mode === 'register' ? 'Konto erstellen' : 'Passwort vergessen'
  const cta = mode === 'login' ? 'Anmelden' : mode === 'register' ? 'Konto erstellen' : 'Link schicken'

  return (
    <Frame>
      <h1 className="mt-6 mb-1 text-[34px] font-semibold tracking-[-1px]">KK Home</h1>
      <p className="m-0 text-muted">Euer Alltag an einem Ort.</p>
      <div className="label mt-8 mb-3">{title}</div>
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <Field label="E-Mail"><input type="email" name="email" required autoComplete="email" inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value.trim())} className={inputCls} /></Field>
        {mode !== 'forgot' && (
          <Field label="Passwort">
            <input type="password" name="password" required minLength={mode === 'register' ? 8 : undefined}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
          </Field>
        )}
        {mode === 'register' && <p className="m-0 text-[13px] text-muted">Mindestens 8 Zeichen. Dein Handy kann sich das Passwort merken.</p>}
        <PrimaryButton type="submit" disabled={busy}>{busy ? 'Moment …' : cta}</PrimaryButton>
        {err && <p role="alert" className="text-alert text-[14px] m-0">{err}</p>}
        {info && <p className="text-green font-semibold text-[15px] m-0">{info}</p>}
      </form>
      <div className="mt-6 flex flex-col items-center gap-3 text-[15px]">
        {mode === 'login' && <>
          <button type="button" onClick={() => switchTo('forgot')} className="text-muted underline">Passwort vergessen?</button>
          <button type="button" onClick={() => switchTo('register')} className="text-green font-semibold">Noch kein Konto? Registrieren</button>
        </>}
        {mode !== 'login' && <button type="button" onClick={() => switchTo('login')} className="text-green font-semibold">Zurück zur Anmeldung</button>}
      </div>
    </Frame>
  )
}

/** Nach Klick auf den Link aus der "Passwort vergessen"-Mail */
export function NewPassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  return (
    <Frame>
      <h1 className="mt-6 mb-1 text-[30px] font-semibold tracking-[-1px]">Neues Passwort</h1>
      <p className="m-0 text-muted">Leg ein neues Passwort für KK Home fest.</p>
      <form className="mt-6 flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault()
        if (password !== repeat) { setErr('Die beiden Passwörter sind nicht gleich.'); return }
        setErr(null); setBusy(true)
        const { error } = await supabase!.auth.updateUser({ password })
        setBusy(false)
        if (error) setErr(deutsch(error.message)); else onDone()
      }}>
        <Field label="Neues Passwort"><input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} /></Field>
        <Field label="Nochmal eingeben"><input type="password" required minLength={8} autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} className={inputCls} /></Field>
        <PrimaryButton type="submit" disabled={busy}>{busy ? 'Moment …' : 'Passwort speichern'}</PrimaryButton>
        {err && <p role="alert" className="text-alert text-[14px] m-0">{err}</p>}
      </form>
    </Frame>
  )
}

export function Onboarding({ onDone, defaultName }: { onDone: () => void; defaultName: string }) {
  const [name, setName] = useState(defaultName)
  const [code, setCode] = useState('')
  const [mode, setMode] = useState<'new' | 'join'>('new')
  const [err, setErr] = useState<string | null>(null)
  const submit = async () => {
    setErr(null)
    const color = mode === 'new' ? 'jannik' : 'irene'
    const { error } = mode === 'new'
      ? await supabase!.rpc('create_household', { p_name: 'Unser Zuhause', p_display_name: name, p_color: color })
      : await supabase!.rpc('join_household', { p_code: code, p_display_name: name, p_color: color })
    if (error) setErr(error.message); else onDone()
  }
  return (
    <Frame>
      <h1 className="mt-6 mb-1 text-[30px] font-semibold tracking-[-1px]">Willkommen!</h1>
      <p className="m-0 text-muted">Einmal kurz einrichten.</p>
      <form className="mt-6 flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Field label="Dein Name"><input required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" aria-pressed={mode === 'new'} onClick={() => setMode('new')} className={`min-h-11 rounded-[12px] border ${mode === 'new' ? 'bg-green text-white border-green' : 'bg-card border-line'}`}>Neuer Haushalt</button>
          <button type="button" aria-pressed={mode === 'join'} onClick={() => setMode('join')} className={`min-h-11 rounded-[12px] border ${mode === 'join' ? 'bg-green text-white border-green' : 'bg-card border-line'}`}>Ich hab einen Code</button>
        </div>
        {mode === 'join' && <Field label="Einladungscode"><input required value={code} onChange={(e) => setCode(e.target.value)} className={`${inputCls} font-mono uppercase`} /></Field>}
        <PrimaryButton type="submit">Los geht's</PrimaryButton>
        {err && <p className="text-alert text-[14px] m-0">{err}</p>}
      </form>
    </Frame>
  )
}
