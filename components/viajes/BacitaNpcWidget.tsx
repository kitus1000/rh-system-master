'use client'

import { useState, useEffect, useRef } from 'react'
import { Send, X, Minimize2, Sparkles, MessageCircle, ChevronUp } from 'lucide-react'
import { TemaChatConfig, ViajeUsuarioPublico } from '@/utils/viajesPortal'

export type BacitaMood = 'idle' | 'hablando' | 'aviso' | 'confirmando'

interface BacitaMessage {
  role: 'user' | 'assistant'
  text: string
  mood?: BacitaMood
}

interface BacitaNpcWidgetProps {
  user: ViajeUsuarioPublico
  theme: TemaChatConfig
  quickTip?: string
  availablePoses?: Partial<Record<BacitaMood, string>>
  onMoodAction?: (mood: BacitaMood) => void
}

const DEFAULT_POSES: Record<BacitaMood, string> = {
  idle: '/bacita/bacita-idle.jpg',
  hablando: '/bacita/bacita-hablando.jpg',
  aviso: '/bacita/bacita-aviso.jpg',
  confirmando: '/bacita/bacita-confirmando.jpg',
}

export default function BacitaNpcWidget({
  user,
  theme,
  quickTip,
  availablePoses,
}: BacitaNpcWidgetProps) {
  const [open, setOpen] = useState(false)
  const [showBubble, setShowBubble] = useState(true)
  const [mood, setMood] = useState<BacitaMood>('idle')
  const [tipText, setTipText] = useState(
    quickTip || `¡Hola ${user.nombre_completo.split(' ')[0]}! Pregúntame por las próximas salidas.`
  )
  const [messages, setMessages] = useState<BacitaMessage[]>([
    {
      role: 'assistant',
      text: `¡Hola ${user.nombre_completo.split(' ')[0]}! Soy Bacita. Te digo qué viajes hay disponibles y te ayudo con tu boleto.`,
      mood: 'idle',
    },
  ])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [brokenPoses, setBrokenPoses] = useState<Record<string, boolean>>({})
  const endRef = useRef<HTMLDivElement>(null)

  const poses = { ...DEFAULT_POSES, ...(availablePoses || {}) }
  const currentImgSrc = brokenPoses[mood] ? poses.idle : poses[mood] || poses.idle

  // Fetch compact AI departure summary on mount without blocking UI
  useEffect(() => {
    let active = true
    const loadSummary = async () => {
      try {
        const res = await fetch('/api/viajes-portal/bacita-ia', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'summary',
            id_usuario: user.id_usuario,
            nombre_completo: user.nombre_completo,
            tipo_acceso: user.tipo_acceso,
          }),
        })
        if (!res.ok) return
        const data = await res.json()
        if (active && data.reply) {
          setTipText(data.reply)
          if (data.mood) setMood(data.mood)
        }
      } catch {
        // Keep friendly default message
      }
    }
    loadSummary()
    return () => {
      active = false
    }
  }, [user.id_usuario, user.nombre_completo, user.tipo_acceso])

  // Gentle idle animation bounce cycle when closed
  useEffect(() => {
    if (open) return
    const timer = setInterval(() => {
      setMood((prev) => (prev === 'idle' ? 'aviso' : 'idle'))
    }, 9000)
    return () => clearInterval(timer)
  }, [open])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, open])

  const sendMessage = async (textOverride?: string) => {
    const clean = (textOverride ?? input).trim()
    if (!clean || sending) return
    setInput('')
    const nextHistory = [...messages, { role: 'user' as const, text: clean }]
    setMessages(nextHistory)
    setSending(true)
    setMood('hablando')

    try {
      const res = await fetch('/api/viajes-portal/bacita-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          id_usuario: user.id_usuario,
          nombre_completo: user.nombre_completo,
          tipo_acceso: user.tipo_acceso,
          history: nextHistory.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        }),
      })
      const data = await res.json()
      const reply = data.reply || 'Por el momento no tengo más detalles, revisa los muros.'
      const nextMood: BacitaMood = data.mood || 'hablando'
      setMessages((prev) => [...prev, { role: 'assistant', text: reply, mood: nextMood }])
      setMood(nextMood)
      setTipText(reply)
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: 'Se fue un momento la conexión. Intenta preguntarme de nuevo en unos segundos.',
          mood: 'aviso',
        },
      ])
      setMood('aviso')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2 pointer-events-none">
      {/* Subtle CSS animations for Bacita */}
      <style jsx>{`
        @keyframes bacitaFloat {
          0%, 100% { transform: translateY(0px) rotate(0deg); }
          50% { transform: translateY(-4px) rotate(0.8deg); }
        }
        @keyframes bacitaTalk {
          0%, 100% { transform: scale(1) translateY(0px); }
          50% { transform: scale(1.03) translateY(-2px); }
        }
        .bacita-float { animation: bacitaFloat 3.6s ease-in-out infinite; }
        .bacita-talk { animation: bacitaTalk 0.9s ease-in-out infinite; }
      `}</style>

      {/* Expanded compact chat panel (never blocks the full screen) */}
      {open && (
        <div
          className={`pointer-events-auto w-[320px] sm:w-[345px] max-h-[430px] flex flex-col rounded-3xl border shadow-2xl overflow-hidden backdrop-blur-md animate-in slide-in-from-bottom-4 duration-200 ${theme.panelBg} ${theme.border}`}
        >
          {/* Header with animated Bacita portrait */}
          <div className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 ${theme.headerBg} ${theme.border}`}>
            <div className="flex items-center gap-2.5">
              <div className="relative w-11 h-11 rounded-2xl bg-white overflow-hidden border-2 border-red-500/80 shadow-md shrink-0">
                <img
                  src={currentImgSrc}
                  alt="Bacita"
                  onError={() => setBrokenPoses((p) => ({ ...p, [mood]: true }))}
                  className={`w-full h-full object-cover object-top ${sending ? 'bacita-talk' : 'bacita-float'}`}
                />
                <span className="absolute bottom-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className={`text-xs font-black tracking-wide ${theme.text}`}>Bacita IA</span>
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-red-600 text-white flex items-center gap-0.5">
                    <Sparkles className="w-2.5 h-2.5" /> Gemini
                  </span>
                </div>
                <p className={`text-[10px] truncate ${theme.muted}`}>
                  {sending ? 'Consultando salidas...' : 'Asistente Grupo Bacis'}
                </p>
              </div>
            </div>
            <button
              onClick={() => setOpen(false)}
              className={`p-1.5 rounded-xl hover:bg-black/10 transition-colors ${theme.muted}`}
              title="Minimizar"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[250px]">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] px-3 py-2 rounded-2xl text-[11px] leading-relaxed font-medium shadow-xs ${
                    m.role === 'user' ? theme.bubbleOwn : theme.bubbleOther
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <div className={`px-3 py-2 rounded-2xl text-[11px] ${theme.bubbleOther} animate-pulse`}>
                  Revisando horarios...
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Quick prompts */}
          <div className={`px-3 pt-2 pb-1 flex flex-wrap gap-1.5 border-t ${theme.border}`}>
            {['¿Qué salidas hay?', '¿Hay lugares libres?', '¿Cómo saco mi boleto?'].map((q) => (
              <button
                key={q}
                type="button"
                disabled={sending}
                onClick={() => sendMessage(q)}
                className={`text-[10px] font-bold px-2.5 py-1 rounded-full border transition-all hover:opacity-90 ${theme.cardBg} ${theme.border} ${theme.text}`}
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendMessage()
            }}
            className="p-2.5 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pregúntale a Bacita..."
              className={`flex-1 rounded-xl border px-3 py-2 text-[11px] focus:outline-none focus:ring-1 focus:ring-red-500 ${theme.inputBg} ${theme.border} ${theme.text}`}
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className={`p-2 rounded-xl transition-all disabled:opacity-40 ${theme.accentBg}`}
              title="Enviar"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Non-intrusive mini floating tip bubble + Bacita avatar button */}
      {!open && (
        <div className="flex items-end gap-2 pointer-events-auto">
          {showBubble && (
            <div
              onClick={() => setOpen(true)}
              className={`cursor-pointer max-w-[235px] sm:max-w-[260px] rounded-2xl rounded-br-sm border px-3 py-2 shadow-xl backdrop-blur-md transition-all hover:scale-[1.02] relative ${theme.panelBg} ${theme.border}`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setShowBubble(false)
                }}
                className={`absolute -top-2 -left-2 w-5 h-5 rounded-full flex items-center justify-center border shadow-xs ${theme.headerBg} ${theme.border} ${theme.muted}`}
                title="Ocultar aviso"
              >
                <X className="w-3 h-3" />
              </button>
              <p className={`text-[10px] font-black uppercase tracking-wider mb-0.5 flex items-center gap-1 ${theme.accentText}`}>
                <Sparkles className="w-2.5 h-2.5" /> Bacita te avisa
              </p>
              <p className={`text-[11px] leading-snug line-clamp-2 ${theme.text}`}>{tipText}</p>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setOpen(true)
              setShowBubble(true)
            }}
            className="group relative w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full bg-white border-[3px] border-red-600 shadow-2xl shadow-red-900/40 overflow-visible hover:scale-105 transition-transform"
            title="Hablar con Bacita IA"
          >
            <div className="w-full h-full rounded-full overflow-hidden">
              <img
                src={currentImgSrc}
                alt="Bacita - Asistente Grupo Bacis"
                onError={() => setBrokenPoses((p) => ({ ...p, [mood]: true }))}
                className="w-full h-full object-cover object-top bacita-float"
              />
            </div>
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-red-600 text-white text-[9px] font-black tracking-wide shadow-md whitespace-nowrap flex items-center gap-0.5">
              {showBubble ? <MessageCircle className="w-2.5 h-2.5" /> : <ChevronUp className="w-2.5 h-2.5" />}
              Bacita
            </span>
            <span className="absolute top-0.5 right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white" />
          </button>
        </div>
      )}
    </div>
  )
}
