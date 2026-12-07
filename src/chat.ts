/* The chat assistant in the side pane. Talks to Claude Haiku 5.5 straight from the browser with his own
   API key. Same rule as every other key here (see ai.ts): kept in localStorage on this device, never
   synced, never in the repo or the build. */
export const CHAT_MODEL = 'claude-haiku-5-5'
const KEY_STORE = 'mc-claude-key'
const LOG_STORE = 'mc-chat-log'

export interface ChatMsg { role: 'user' | 'assistant'; text: string }

export function getClaudeKey(): string {
  try { return localStorage.getItem(KEY_STORE) ?? '' } catch { return '' }
}
export function setClaudeKey(key: string): void {
  try {
    if (key.trim()) localStorage.setItem(KEY_STORE, key.trim())
    else localStorage.removeItem(KEY_STORE)
  } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event('mc-claude-key'))
}
export const hasClaudeKey = (): boolean => getClaudeKey().length > 0

export function loadChat(): ChatMsg[] {
  try {
    const v = JSON.parse(localStorage.getItem(LOG_STORE) ?? '[]')
    return Array.isArray(v) ? v.filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string') : []
  } catch { return [] }
}
export function saveChat(log: ChatMsg[]): void {
  try { localStorage.setItem(LOG_STORE, JSON.stringify(log.slice(-60))) } catch { /* storage unavailable */ }
}

const SYSTEM = `You are the assistant inside Michael's personal dashboard (Mission Control). Be short and direct. Plain text, no markdown headings, no em dashes, no emojis. Michael is Czech and writes English at B2 level, so use simple, clear English, or Czech when he writes Czech. You cannot see or change his tasks or notes from here; say so if asked.`

export type ChatResult = { ok: true; text: string } | { ok: false; reason: string }

export async function askClaude(log: ChatMsg[]): Promise<ChatResult> {
  const key = getClaudeKey()
  if (!key) return { ok: false, reason: 'Add your Claude API key in Settings first.' }
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: CHAT_MODEL,
        max_tokens: 1024,
        system: SYSTEM,
        messages: log.slice(-30).map((m) => ({ role: m.role, content: m.text })),
      }),
    })
    if (!res.ok) {
      if (res.status === 401) return { ok: false, reason: 'Anthropic rejected the key. Check it in Settings.' }
      if (res.status === 429) return { ok: false, reason: 'Rate limit or out of credit. Try again in a minute.' }
      return { ok: false, reason: `Anthropic answered ${res.status}.` }
    }
    const data = await res.json() as { content?: { type: string; text?: string }[] }
    const text = (data.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('').trim()
    return text ? { ok: true, text } : { ok: false, reason: 'Empty answer.' }
  } catch {
    return { ok: false, reason: 'Could not reach Anthropic. Check your connection.' }
  }
}
