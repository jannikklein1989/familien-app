import { useState } from 'react'
import { useApp, useTable } from '../lib/app'
import type { Todo } from '../lib/types'
import { Icon } from '../components/Icon'
import { Card, Empty, Field, PageHeader, PrimaryButton, Sheet, inputCls } from '../components/ui'

type TodoApi = ReturnType<typeof useTable<'todos'>>

/** Eine Zeile: Häkchen setzen, dann "Erledigt" bestätigen. Erst danach rutscht das To-do zu den Erledigten. */
export function TodoRow({ todo, api, onEdit }: { todo: Todo; api: Pick<TodoApi, 'update'>; onEdit?: (t: Todo) => void }) {
  const { me } = useApp()
  const [pending, setPending] = useState(false)

  const toggle = () => {
    if (todo.done_at) return api.update(todo.id, { done_at: null, done_by: null })
    setPending((v) => !v)
  }
  const confirm = async () => {
    setPending(false)
    await api.update(todo.id, { done_at: new Date().toISOString(), done_by: me.id })
  }

  return (
    <div className="flex items-center gap-3 min-h-12 border-b border-line-soft last:border-b-0 py-1">
      <input type="checkbox" checked={!!todo.done_at || pending} onChange={toggle} aria-label={`${todo.title} ${todo.done_at ? 'wieder offen' : 'erledigt'}`}
        className="w-5 h-5 m-0 accent-green shrink-0" />
      <button type="button" onClick={() => onEdit?.(todo)} disabled={!onEdit}
        className="flex-1 min-w-0 text-left bg-transparent border-0 p-0 text-ink disabled:cursor-default">
        <span className={`block text-[15px] truncate ${todo.done_at || pending ? 'line-through text-muted' : ''}`}>{todo.title}</span>
        {todo.notes && !todo.done_at && <span className="block text-[12px] text-muted truncate">{todo.notes}</span>}
      </button>
      {pending && (
        <button type="button" onClick={confirm} className="min-h-10 px-3.5 rounded-full border-0 bg-green text-white text-[14px] font-semibold shrink-0">
          Erledigt
        </button>
      )}
    </div>
  )
}

export default function Todos() {
  const api = useTable('todos')
  const [title, setTitle] = useState('')
  const [editing, setEditing] = useState<Todo | null>(null)
  const [showDone, setShowDone] = useState(false)

  // Neueste oben, damit Frisches nicht untergeht
  const open = api.rows.filter((x) => !x.done_at).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const done = api.rows.filter((x) => x.done_at).sort((a, b) => b.done_at!.localeCompare(a.done_at!))

  const add = async () => {
    const t = title.trim()
    if (!t) return
    await api.insert({ title: t.charAt(0).toUpperCase() + t.slice(1), assignee_id: null, due_date: null, recurrence: null, done_at: null, done_by: null })
    setTitle('')
  }

  return (
    <div>
      <PageHeader eyebrow={`${open.length} offen · gemeinsam`} title="To-dos" />
      <form onSubmit={(e) => { e.preventDefault(); add() }} className="mt-4 flex gap-2 sticky top-0 z-10 bg-bg py-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Was steht an?" aria-label="To-do hinzufügen" className={inputCls} />
        <button aria-label="Hinzufügen" disabled={!title.trim()} className="w-12 h-12 shrink-0 rounded-[14px] bg-green text-lime flex items-center justify-center border-0 disabled:opacity-60"><Icon name="plus" size={24} stroke={2.4} /></button>
      </form>

      {open.length === 0
        ? <Empty title="Inbox zero" text="Nichts offen. Genießt es." />
        : <Card className="mt-3 px-3.5">{open.map((x) => <TodoRow key={x.id} todo={x} api={api} onEdit={setEditing} />)}</Card>}

      {done.length > 0 && (
        <section className="mt-5">
          <button onClick={() => setShowDone(!showDone)} className="label bg-transparent border-0 p-0 min-h-11 flex items-center gap-1">
            Erledigt · {done.length} <Icon name="chevron" size={14} className={showDone ? 'rotate-90' : ''} />
          </button>
          {showDone && <Card className="px-3.5">{done.slice(0, 30).map((x) => <TodoRow key={x.id} todo={x} api={api} onEdit={setEditing} />)}</Card>}
        </section>
      )}

      <Sheet open={!!editing} onClose={() => setEditing(null)} title="To-do">
        {editing && <TodoForm key={editing.id} todo={editing} api={api} onClose={() => setEditing(null)} />}
      </Sheet>
    </div>
  )
}

function TodoForm({ todo, onClose, api }: { todo: Todo; onClose: () => void; api: TodoApi }) {
  const [title, setTitle] = useState(todo.title)
  const [notes, setNotes] = useState(todo.notes ?? '')
  const save = async () => {
    await api.update(todo.id, { title: title.trim(), notes: notes.trim() || null })
    onClose()
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (title.trim()) save() }} className="flex flex-col gap-4">
      <Field label="Was?"><input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} /></Field>
      <Field label="Notiz"><textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputCls} py-3`} /></Field>
      <PrimaryButton type="submit" disabled={!title.trim()}>Speichern</PrimaryButton>
      <button type="button" onClick={async () => { await api.remove(todo.id); onClose() }} className="min-h-11 bg-transparent border-0 text-alert font-medium flex items-center justify-center gap-2">
        <Icon name="trash" size={18} /> Löschen
      </button>
    </form>
  )
}
