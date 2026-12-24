'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import dynamic from 'next/dynamic'
import { Send, X, Minimize2, Sparkles, MessageCircle, ChevronUp } from 'lucide-react'
import { TemaChatConfig, ViajeUsuarioPublico } from '@/utils/viajesPortal'
import type { Bacita3DMood } from './Bacita3DViewer'

const Bacita3DViewer = dynamic(() => import('./Bacita3DViewer'), {
  ssr: false,
})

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
  const [mood3D, setMood3D] = useState<Bacita3DMood>('saludo')
  const [use3D, setUse3D] = useState(true)
  const [modelLoaded, setModelLoaded] = useState(false)
  const [liveSummary, setLiveSummary] = useState(
    quickTip || `¡Hola ${user.nombre_completo.split(' ')[0]}! Pregúntame por las próximas salidas.`
  )
  const [tipText, setTipText] = useState(
    quickTip || `¡Hola ${user.nombre_completo.split(' ')[0]}! Mi nombre es Bacita.`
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
  const moodTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleLoadSuccess = useCallback(() => setModelLoaded(true), [])
  const handleLoadError = useCallback(() => setUse3D(false), [])

  const poses = { ...DEFAULT_POSES, ...(availablePoses || {}) }
  const currentImgSrc = brokenPoses[mood] ? poses.idle : poses[mood] || poses.idle

  const triggerTemporary3DMood = (next: Bacita3DMood, durationMs = 4200) => {
    setMood3D(next)
    if (moodTimerRef.current) clearTimeout(moodTimerRef.current)
    moodTimerRef.current = setTimeout(() => {
      setMood3D('idle')
    }, durationMs)
  }

  // Greet smoothly on mount, then settle into relaxed idle
  useEffect(() => {
    triggerTemporary3DMood('saludo', 4200)
    return () => {
      if (moodTimerRef.current) clearTimeout(moodTimerRef.current)
    }
  }, [])

  // Periodically introduce herself & wave gently when minimized
  useEffect(() => {
    if (open) return
    let toggle = false
    const timer = setInterval(() => {
      toggle = !toggle
      if (toggle) {
        setTipText('¡Hola! Mi nombre es Bacita 😊 Pregúntame por los viajes.')
        setShowBubble(true)
        triggerTemporary3DMood('saludo', 3600)
      } else {
        setTipText(liveSummary)
      }
    }, 22000)
    return () => clearInterval(timer)
  }, [open, liveSummary])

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
          setLiveSummary(data.reply)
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
    if (moodTimerRef.current) clearTimeout(moodTimerRef.current)
    setMood3D('pensando')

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
      triggerTemporary3DMood('hablando', 5200)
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
      triggerTemporary3DMood('idle', 1000)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="fixed bottom-3 right-3 sm:bottom-4 sm:right-4 z-40 flex flex-col items-end gap-2 pointer-events-none">
      {/* Expanded compact chat panel */}
      {open && (
        <div
          className={`pointer-events-auto w-[320px] sm:w-[355px] max-h-[470px] flex flex-col rounded-3xl border shadow-2xl overflow-hidden backdrop-blur-md animate-in slide-in-from-bottom-4 duration-200 ${theme.panelBg} ${theme.border}`}
        >
          {/* Header with live 3D Bacita closeup (or 2D fallback) */}
          <div className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 ${theme.headerBg} ${theme.border}`}>
            <div className="flex items-center gap-2.5">
              <div className="relative w-14 h-14 rounded-2xl bg-gradient-to-b from-slate-100 to-slate-200 overflow-hidden border-2 border-red-500/80 shadow-md shrink-0">
                {use3D ? (
                  <Bacita3DViewer
                    mood={mood3D}
                    closeup
                    onLoadSuccess={handleLoadSuccess}
                    onLoadError={handleLoadError}
                  />
                ) : (
                  <img
                    src={currentImgSrc}
                    alt="Bacita"
                    onError={() => setBrokenPoses((p) => ({ ...p, [mood]: true }))}
                    className="w-full h-full object-cover object-top"
                  />
                )}
                <span className="absolute bottom-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className={`text-xs font-black tracking-wide ${theme.text}`}>Bacita</span>
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-red-600 text-white flex items-center gap-0.5">
                    <Sparkles className="w-2.5 h-2.5" /> Gemini
                  </span>
                </div>
                <p className={`text-[10px] truncate ${theme.muted}`}>
                  {mood3D === 'pensando'
                    ? 'Pensando respuesta...'
                    : mood3D === 'hablando'
                    ? 'Respondiendo...'
                    : mood3D === 'saludo'
                    ? '¡Hola!'
                    : 'Asistente Grupo Bacis'}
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
          <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[245px]">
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

          {/* Quick prompts + mini pose selector */}
          <div className={`px-3 pt-2 pb-1 space-y-1.5 border-t ${theme.border}`}>
            <div className="flex flex-wrap gap-1.5">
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
            {use3D && (
              <div className="flex items-center gap-1 pt-0.5">
                {(
                  [
                    { id: 'saludo', label: 'Saludar' },
                    { id: 'idle', label: 'Espera' },
                    { id: 'pensando', label: 'Pensar' },
                    { id: 'hablando', label: 'Hablar' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setMood3D(p.id)}
                    className={`text-[9px] font-bold px-2 py-0.5 rounded-full transition-all ${
                      mood3D === p.id
                        ? 'bg-red-600 text-white'
                        : `${theme.muted} hover:opacity-90 border ${theme.border}`
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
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

      {/* Non-intrusive mini floating tip bubble + live 3D Bacita figure */}
      {!open && (
        <div className="flex items-end gap-1.5 pointer-events-auto">
          {showBubble && (
            <div
              onClick={() => {
                setOpen(true)
                triggerTemporary3DMood('saludo', 3000)
              }}
              className={`cursor-pointer mb-6 max-w-[225px] sm:max-w-[250px] rounded-2xl rounded-br-sm border px-3 py-2 shadow-xl backdrop-blur-md transition-all hover:scale-[1.02] relative ${theme.panelBg} ${theme.border}`}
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
              triggerTemporary3DMood('saludo', 3000)
            }}
            className="group relative flex flex-col items-center hover:scale-[1.03] transition-transform focus:outline-none"
            title="Hablar con Bacita"
          >
            {use3D ? (
              <div className="w-[126px] h-[170px] sm:w-[148px] sm:h-[200px] relative drop-shadow-[0_10px_22px_rgba(0,0,0,0.5)]">
                {!modelLoaded && (
                  <div className="w-16 h-16 rounded-full bg-white border-[3px] border-red-600 shadow-xl overflow-hidden absolute bottom-2 right-2">
                    <img
                      src={currentImgSrc}
                      alt="Bacita"
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                )}
                <div className={`w-full h-full ${modelLoaded ? 'opacity-100' : 'opacity-0'} transition-opacity duration-500`}>
                  <Bacita3DViewer
                    mood={mood3D}
                    onLoadSuccess={handleLoadSuccess}
                    onLoadError={handleLoadError}
                  />
                </div>
              </div>
            ) : (
              <div className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full bg-white border-[3px] border-red-600 shadow-2xl overflow-hidden">
                <img
                  src={currentImgSrc}
                  alt="Bacita - Asistente Grupo Bacis"
                  onError={() => setBrokenPoses((p) => ({ ...p, [mood]: true }))}
                  className="w-full h-full object-cover object-top"
                />
              </div>
            )}

            <span className="-mt-3 px-2.5 py-0.5 rounded-full bg-red-600 text-white text-[9px] font-black tracking-wide shadow-lg whitespace-nowrap flex items-center gap-0.5 relative z-10">
              {showBubble ? <MessageCircle className="w-2.5 h-2.5" /> : <ChevronUp className="w-2.5 h-2.5" />}
              Bacita
            </span>
          </button>
        </div>
      )}
    </div>
  )
}
