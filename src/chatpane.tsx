/* The chat pane: one conversation with Haiku, kept on this device. */
import { useEffect, useRef, useState } from 'react'
import { askClaude, hasClaudeKey, loadChat, saveChat, type ChatMsg } from './chat'
import { useStore } from './store'

export function ChatPane() {
  const { setPage } = useStore()
  const [log, setLog] = useState<ChatMsg[]>(loadChat)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [live, setLive] = useState(hasClaudeKey())
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const f = () => setLive(hasClaudeKey())
    window.addEventListener('mc-claude-key', f)
    return () => window.removeEventListener('mc-claude-key', f)
  }, [])
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [log, busy])

  const send = async () => {
    const t = text.trim()
    if (!t || busy) return
    const next: ChatMsg[] = [...log, { role: 'user', text: t }]
    setLog(next); saveChat(next); setText(''); setErr(null); setBusy(true)
    const r = await askClaude(next)
    setBusy(false)
    if (r.ok) { const done: ChatMsg[] = [...next, { role: 'assistant', text: r.text }]; setLog(done); saveChat(done) }
    else setErr(r.reason)
  }

  if (!live) {
    return (
      <div className="chat chat-empty">
        <p>No Claude key yet.</p>
        <button className="btn btn-primary" onClick={() => setPage('settings')}>Add it in Settings</button>
      </div>
    )
  }
  return (
    <div className="chat">
      <div className="chat-log" role="log" aria-live="polite">
        {log.length === 0 && <p className="chat-hint">Ask anything.</p>}
        {log.map((m, i) => <p key={i} className={`chat-msg is-${m.role}`}>{m.text}</p>)}
        {busy && <p className="chat-msg is-assistant is-wait">Thinking...</p>}
        {err && <p className="chat-err">{err}</p>}
        <div ref={endRef} />
      </div>
      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); void send() }}>
        <textarea
          className="textinput" rows={2} value={text} placeholder="Message" aria-label="Message to the assistant"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send() } }}
        />
        <button className="btn btn-primary" type="submit" disabled={busy || !text.trim()}>Send</button>
        {log.length > 0 && <button className="btn btn-quiet" type="button" onClick={() => { setLog([]); saveChat([]); setErr(null) }}>Clear</button>}
      </form>
    </div>
  )
}
