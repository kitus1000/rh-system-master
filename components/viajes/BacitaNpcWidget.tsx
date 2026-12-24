'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import dynamic from 'next/dynamic'
import { Send, X, Minimize2, Sparkles, MessageCircle, ChevronUp, ChevronRight, Megaphone } from 'lucide-react'
import { TemaChatConfig, ViajeUsuarioPublico } from '@/utils/viajesPortal'
import type { Bacita3DMood } from './Bacita3DViewer'

const Bacita3DViewer = dynamic(() => import('./Bacita3DViewer'), {
  ssr: false,
})

export type BacitaMood = 'idle' | 'hablando' | 'aviso' | 'confirmando'
type BacitaSizePref = 'sm' | 'md' | 'lg'

const SIZE_PREFS_STORAGE_KEY = 'bacita_size_pref_v1'
const SIZE_AUTO_STORAGE_KEY = 'bacita_auto_shrink_v1'

const SIZE_STYLES: Record<BacitaSizePref, { w: number; h: number; label: string; short: string }> = {
  sm: { w: 112, h: 165, label: 'Chico', short: 'S' },
  md: { w: 185, h: 270, label: 'Normal', short: 'M' },
  lg: { w: 245, h: 355, label: 'Grande', short: 'L' },
}

interface BacitaMessage {
  role: 'user' | 'assistant'
  text: string
  mood?: BacitaMood
}

interface BacitaNpcWidgetProps {
  user: ViajeUsuarioPublico
  theme: TemaChatConfig
  quickTip?: string
  pendingInvitesCount?: number
  upcomingTripsCount?: number
  availablePoses?: Partial<Record<BacitaMood, string>>
  onMoodAction?: (mood: BacitaMood) => void
  onQuickNavigate?: (tab: 'muros' | 'reservar' | 'boletos' | 'privados') => void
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
  pendingInvitesCount = 0,
  upcomingTripsCount = 0,
  availablePoses,
  onQuickNavigate,
}: BacitaNpcWidgetProps) {
  const [open, setOpen] = useState(false)
  const [showBubble, setShowBubble] = useState(true)
  const [showSizeControls, setShowSizeControls] = useState(false)
  const [mood, setMood] = useState<BacitaMood>('idle')
  const [mood3D, setMood3D] = useState<Bacita3DMood>('saludo')
  const [use3D, setUse3D] = useState(true)
  const [modelLoaded, setModelLoaded] = useState(false)

  // User-chosen size + automatic anti-collision shrink
  const [preferredSize, setPreferredSize] = useState<BacitaSizePref>('lg')
  const [autoShrink, setAutoShrink] = useState(true)
  const [isColliding, setIsColliding] = useState(false)

  const [bubbleLabel, setBubbleLabel] = useState<'aviso' | 'intro' | 'respuesta' | 'tip'>('intro')
  const [bubbleAsking, setBubbleAsking] = useState(false)
  const [bubbleCta, setBubbleCta] = useState<{ label: string; tab: 'muros' | 'reservar' | 'boletos' | 'privados' } | null>(null)
  const [tipIndex, setTipIndex] = useState(0)

  const [liveSummary, setLiveSummary] = useState(
    quickTip || `¡Hola ${user.nombre_completo.split(' ')[0]}! Pregúntame por las próximas salidas.`
  )
  const [tipText, setTipText] = useState(
    quickTip || `¡Hola ${user.nombre_completo.split(' ')[0]}! Mi nombre es Bacita 😊`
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

  const widgetRootRef = useRef<HTMLDivElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const moodTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleLoadSuccess = useCallback(() => setModelLoaded(true), [])
  const handleLoadError = useCallback(() => setUse3D(false), [])

  // Load saved size preferences
  useEffect(() => {
    try {
      const savedSize = localStorage.getItem(SIZE_PREFS_STORAGE_KEY) as BacitaSizePref | null
      if (savedSize === 'sm' || savedSize === 'md' || savedSize === 'lg') {
        setPreferredSize(savedSize)
      } else {
        setPreferredSize(window.innerWidth >= 1024 ? 'lg' : 'md')
      }
      const savedAuto = localStorage.getItem(SIZE_AUTO_STORAGE_KEY)
      if (savedAuto === '0') setAutoShrink(false)
    } catch {
      // ignore storage errors
    }
  }, [])

  const updatePreferredSize = (s: BacitaSizePref) => {
    setPreferredSize(s)
    try {
      localStorage.setItem(SIZE_PREFS_STORAGE_KEY, s)
    } catch {}
  }

  const toggleAutoShrink = () => {
    setAutoShrink((prev) => {
      const next = !prev
      if (!next) setIsColliding(false)
      try {
        localStorage.setItem(SIZE_AUTO_STORAGE_KEY, next ? '1' : '0')
      } catch {}
      return next
    })
  }

  // Smart anti-collision detector: checks if preferred full-size box overlaps text/cards/controls
  const checkCollision = useCallback(() => {
    if (!autoShrink || preferredSize === 'sm') {
      setIsColliding(false)
      return
    }
    if (typeof window === 'undefined' || typeof document === 'undefined') return

    const vw = window.innerWidth
    const vh = window.innerHeight
    const target = SIZE_STYLES[preferredSize]

    // On narrow phones, shrink automatically when screen is tight
    if (vw < 640 && preferredSize === 'lg') {
      setIsColliding(true)
      return
    }

    const rightPad = vw >= 640 ? 12 : 8
    const bottomPad = vw >= 640 ? 12 : 8
    const boxRight = vw - rightPad
    const boxLeft = Math.max(8, boxRight - target.w)
    const boxBottom = vh - bottomPad - 24
    const boxTop = Math.max(8, boxBottom - target.h)

    // Sample points across Bacita's preferred silhouette area
    const sampleXs = [boxLeft + target.w * 0.25, boxLeft + target.w * 0.5, boxLeft + target.w * 0.78]
    const sampleYs = [boxTop + target.h * 0.22, boxTop + target.h * 0.52, boxTop + target.h * 0.8]

    let hitContent = false
    const rootEl = widgetRootRef.current

    for (const sx of sampleXs) {
      for (const sy of sampleYs) {
        const els = document.elementsFromPoint(sx, sy)
        for (const el of els) {
          if (rootEl && (el === rootEl || rootEl.contains(el))) continue
          const tag = el.tagName.toLowerCase()
          if (tag === 'html' || tag === 'body' || tag === 'main') break
          const isInteractiveOrContent =
            tag === 'button' ||
            tag === 'a' ||
            tag === 'input' ||
            tag === 'select' ||
            tag === 'textarea' ||
            tag === 'article' ||
            tag === 'table' ||
            tag === 'td' ||
            tag === 'th' ||
            tag === 'p' ||
            tag === 'h1' ||
            tag === 'h2' ||
            tag === 'h3' ||
            tag === 'h4' ||
            tag === 'span'
          if (isInteractiveOrContent) {
            const textLen = (el.textContent || '').trim().length
            if (textLen > 0 || tag === 'input' || tag === 'select' || tag === 'textarea' || tag === 'button') {
              hitContent = true
              break
            }
          }
        }
        if (hitContent) break
      }
      if (hitContent) break
    }

    setIsColliding(hitContent)
  }, [autoShrink, preferredSize])

  useEffect(() => {
    if (!autoShrink) {
      setIsColliding(false)
      return
    }
    const timer = setTimeout(checkCollision, 300)
    const interval = setInterval(checkCollision, 1800)
    window.addEventListener('resize', checkCollision, { passive: true })
    window.addEventListener('scroll', checkCollision, { passive: true })
    return () => {
      clearTimeout(timer)
      clearInterval(interval)
      window.removeEventListener('resize', checkCollision)
      window.removeEventListener('scroll', checkCollision)
    }
  }, [autoShrink, checkCollision, open])

  // Compute effective rendered size (shrinks smoothly to 'sm' when colliding with content!)
  const effectiveSizeKey: BacitaSizePref =
    autoShrink && isColliding ? 'sm' : preferredSize
  const effectiveSize = SIZE_STYLES[effectiveSizeKey]

  const poses = { ...DEFAULT_POSES, ...(availablePoses || {}) }
  const currentImgSrc = brokenPoses[mood] ? poses.idle : poses[mood] || poses.idle

  const triggerTemporary3DMood = (next: Bacita3DMood, durationMs = 4200) => {
    setMood3D(next)
    if (moodTimerRef.current) clearTimeout(moodTimerRef.current)
    moodTimerRef.current = setTimeout(() => {
      setMood3D('idle')
    }, durationMs)
  }

  useEffect(() => {
    triggerTemporary3DMood('saludo', 4200)
    return () => {
      if (moodTimerRef.current) clearTimeout(moodTimerRef.current)
    }
  }, [])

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
          setBubbleLabel('aviso')
          setBubbleCta({ label: 'Ver salidas', tab: 'muros' })
          if (data.mood) setMood(data.mood)
        }
      } catch {
        // Keep friendly default
      }
    }
    loadSummary()
    return () => {
      active = false
    }
  }, [user.id_usuario, user.nombre_completo, user.tipo_acceso])

  const buildAmbientFeed = useCallback(() => {
    const firstName = user.nombre_completo.split(' ')[0]
    const items: Array<{
      kind: 'aviso' | 'intro' | 'tip'
      text: string
      mood: Bacita3DMood
      cta?: { label: string; tab: 'muros' | 'reservar' | 'boletos' | 'privados' }
    }> = [
      {
        kind: 'aviso',
        text: liveSummary,
        mood: 'saludo',
        cta: { label: 'Ver salidas', tab: 'muros' },
      },
      {
        kind: 'intro',
        text: `¡Hola ${firstName}! Mi nombre es Bacita 😊 Cuando quieras saber horarios, solo tócame.`,
        mood: 'saludo',
      },
    ]

    if (pendingInvitesCount > 0) {
      items.unshift({
        kind: 'aviso',
        text: `✈️ ¡Tienes ${pendingInvitesCount} invitación(es) privada(s) esperando tu respuesta!`,
        mood: 'hablando',
        cta: { label: 'Abrir Privados', tab: 'privados' },
      })
    }

    if (upcomingTripsCount > 0) {
      items.push({
        kind: 'tip',
        text: `Hay ${upcomingTripsCount} salida(s) próxima(s) publicada(s). Revisa el calendario en tu muro.`,
        mood: 'hablando',
        cta: { label: 'Ir al muro', tab: 'muros' },
      })
    }

    items.push(
      {
        kind: 'tip',
        text: '¿Sabías que puedes personalizar los colores del portal en el botón 🎨 Tema?',
        mood: 'idle',
      },
      {
        kind: 'tip',
        text: 'Cuando te asignen asiento, tu boleto digital aparece fijado dentro del chat del viaje.',
        mood: 'hablando',
        cta: { label: 'Mis boletos', tab: 'boletos' },
      },
      {
        kind: 'tip',
        text: '¿Vas por tu cuenta? Regístralo en "Reservar / Aviso" para que Transporte esté al tanto.',
        mood: 'idle',
        cta: { label: 'Avisar', tab: 'reservar' },
      }
    )

    return items
  }, [user.nombre_completo, liveSummary, pendingInvitesCount, upcomingTripsCount])

  const showNextAmbientBubble = useCallback(() => {
    const feed = buildAmbientFeed()
    const nextIdx = (tipIndex + 1) % feed.length
    const item = feed[nextIdx]
    setTipIndex(nextIdx)
    setBubbleLabel(item.kind)
    setTipText(item.text)
    setBubbleCta(item.cta || null)
    setShowBubble(true)
    if (item.mood !== 'idle') {
      triggerTemporary3DMood(item.mood, item.mood === 'saludo' ? 3500 : 4000)
    }
  }, [buildAmbientFeed, tipIndex])

  useEffect(() => {
    if (open || bubbleAsking) return
    const timer = setInterval(() => {
      showNextAmbientBubble()
    }, 16000)
    return () => clearInterval(timer)
  }, [open, bubbleAsking, showNextAmbientBubble])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, open])

  const askInBubble = async (question: string) => {
    if (bubbleAsking) return
    setBubbleAsking(true)
    setShowBubble(true)
    setBubbleLabel('respuesta')
    setBubbleCta(null)
    setTipText('Pensando...')
    if (moodTimerRef.current) clearTimeout(moodTimerRef.current)
    setMood3D('pensando')
    try {
      const res = await fetch('/api/viajes-portal/bacita-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: question,
          id_usuario: user.id_usuario,
          nombre_completo: user.nombre_completo,
          tipo_acceso: user.tipo_acceso,
        }),
      })
      const data = await res.json()
      const reply = data.reply || 'Revisa los muros para ver el detalle actualizado.'
      setTipText(reply)
      setMessages((prev) => [...prev, { role: 'user', text: question }, { role: 'assistant', text: reply }])
      triggerTemporary3DMood('hablando', 5000)
    } catch {
      setTipText('No pude conectar en este momento. Intenta en unos segundos.')
      triggerTemporary3DMood('idle', 1000)
    } finally {
      setBubbleAsking(false)
    }
  }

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
      setBubbleLabel('respuesta')
      setBubbleCta(null)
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
    <div
      ref={widgetRootRef}
      className="fixed bottom-2 right-2 sm:bottom-3 sm:right-3 z-40 flex items-end gap-1 sm:gap-2 pointer-events-none"
    >
      {/* LEFT SIDE: Open compact chat OR floating speech bubble */}
      {open ? (
        <div
          className={`pointer-events-auto mb-6 w-[255px] sm:w-[330px] max-h-[400px] flex flex-col rounded-3xl rounded-br-md border shadow-2xl overflow-hidden backdrop-blur-md animate-in fade-in slide-in-from-right-3 duration-200 ${theme.panelBg} ${theme.border}`}
        >
          <div className={`px-3.5 py-2 border-b flex items-center justify-between gap-2 ${theme.headerBg} ${theme.border}`}>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span className={`text-xs font-black tracking-wide truncate ${theme.text}`}>Bacita</span>
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-red-600 text-white flex items-center gap-0.5 shrink-0">
                <Sparkles className="w-2.5 h-2.5" /> Gemini
              </span>
            </div>
            <button
              onClick={() => setOpen(false)}
              className={`p-1 rounded-lg hover:bg-white/10 transition-colors ${theme.muted}`}
              title="Minimizar chat"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[210px]">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[88%] px-3 py-2 rounded-2xl text-[11px] leading-relaxed font-medium shadow-xs ${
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
                  Pensando...
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className={`px-3 pt-2 pb-1 space-y-1.5 border-t ${theme.border}`}>
            <div className="flex flex-wrap gap-1">
              {['¿Qué salidas hay?', '¿Hay lugares libres?', '¿Mi boleto?'].map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={sending}
                  onClick={() => sendMessage(q)}
                  className={`text-[9px] font-bold px-2 py-0.5 rounded-full border transition-all hover:opacity-90 ${theme.cardBg} ${theme.border} ${theme.text}`}
                >
                  {q}
                </button>
              ))}
            </div>
            {use3D && (
              <div className="flex items-center justify-between gap-1 flex-wrap">
                <div className="flex items-center gap-1">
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
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendMessage()
            }}
            className="p-2 flex items-center gap-1.5"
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
      ) : (
        showBubble && (
          <div
            className={`pointer-events-auto mb-14 sm:mb-20 w-[225px] sm:w-[270px] rounded-2xl rounded-br-sm border px-3 py-2.5 shadow-2xl backdrop-blur-md transition-all relative animate-in fade-in slide-in-from-right-2 duration-300 ${theme.panelBg} ${theme.border}`}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setShowBubble(false)
              }}
              className={`absolute -top-2 -left-2 w-5 h-5 rounded-full flex items-center justify-center border shadow-xs ${theme.headerBg} ${theme.border} ${theme.muted}`}
              title="Ocultar globo"
            >
              <X className="w-3 h-3" />
            </button>

            <div className="flex items-center justify-between gap-2 mb-1">
              <p className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1 ${theme.accentText}`}>
                {bubbleLabel === 'aviso' ? (
                  <>
                    <Megaphone className="w-2.5 h-2.5" /> Aviso Bacita
                  </>
                ) : bubbleLabel === 'respuesta' ? (
                  <>
                    <Sparkles className="w-2.5 h-2.5" /> Bacita responde
                  </>
                ) : (
                  <>
                    <Sparkles className="w-2.5 h-2.5" /> Bacita
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={showNextAmbientBubble}
                className={`p-0.5 rounded-full hover:bg-white/10 ${theme.muted}`}
                title="Siguiente aviso"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <p
              onClick={() => {
                setOpen(true)
                triggerTemporary3DMood('saludo', 3000)
              }}
              className={`cursor-pointer text-[11px] leading-snug ${bubbleAsking ? 'animate-pulse opacity-80' : ''} ${theme.text}`}
            >
              {tipText}
            </p>

            <div className="flex flex-wrap items-center gap-1.5 mt-2 pt-1.5 border-t border-white/10">
              {bubbleCta && onQuickNavigate && (
                <button
                  type="button"
                  onClick={() => onQuickNavigate(bubbleCta.tab)}
                  className={`px-2 py-0.5 rounded-full text-[9px] font-black ${theme.accentBg}`}
                >
                  {bubbleCta.label}
                </button>
              )}
              <button
                type="button"
                disabled={bubbleAsking}
                onClick={() => askInBubble('¿Qué salidas hay disponibles?')}
                className={`px-2 py-0.5 rounded-full text-[9px] font-bold border ${theme.cardBg} ${theme.border} ${theme.text}`}
              >
                ¿Qué salidas?
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(true)
                  triggerTemporary3DMood('saludo', 3000)
                }}
                className={`px-2 py-0.5 rounded-full text-[9px] font-bold border ${theme.cardBg} ${theme.border} ${theme.muted}`}
              >
                Chat
              </button>
            </div>
          </div>
        )
      )}

      {/* RIGHT SIDE: FREE-STANDING FULL-BODY NPC WITH SMART AUTO-SHRINK & S/M/L SIZE */}
      <div
        className="pointer-events-auto flex flex-col items-center shrink-0 relative"
        onMouseEnter={() => setShowSizeControls(true)}
        onMouseLeave={() => setShowSizeControls(false)}
      >
        <button
          type="button"
          onClick={() => {
            setOpen((prev) => !prev)
            setShowBubble(true)
            triggerTemporary3DMood('saludo', 3200)
          }}
          className="group relative flex flex-col items-center focus:outline-none"
          title={
            autoShrink && isColliding
              ? 'Bacita (reducida automáticamente para no tapar texto)'
              : 'Hablar con Bacita'
          }
        >
          {use3D ? (
            <div
              style={{ width: effectiveSize.w, height: effectiveSize.h }}
              className="relative transition-[width,height] duration-300 ease-out"
            >
              {!modelLoaded && (
                <div className="w-16 h-16 rounded-full bg-white border-[3px] border-red-600 shadow-xl overflow-hidden absolute bottom-4 right-4">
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
            <div className="w-16 h-16 sm:w-[76px] sm:h-[76px] rounded-full bg-white border-[3px] border-red-600 shadow-2xl overflow-hidden">
              <img
                src={currentImgSrc}
                alt="Bacita - Asistente Grupo Bacis"
                onError={() => setBrokenPoses((p) => ({ ...p, [mood]: true }))}
                className="w-full h-full object-cover object-top"
              />
            </div>
          )}
        </button>

        {/* Clean name pill + compact S / M / L + Auto toggle (appears cleanly on hover or open) */}
        <div className="-mt-3 flex items-center gap-1 relative z-10">
          <button
            type="button"
            onClick={() => {
              setOpen((prev) => !prev)
              setShowBubble(true)
              triggerTemporary3DMood('saludo', 3200)
            }}
            className="px-3 py-0.5 rounded-full bg-red-600/95 text-white text-[9px] font-black tracking-wide shadow-lg whitespace-nowrap flex items-center gap-1"
          >
            {showBubble || open ? <MessageCircle className="w-2.5 h-2.5" /> : <ChevronUp className="w-2.5 h-2.5" />}
            Bacita
          </button>

          {(showSizeControls || open) && use3D && (
            <div className={`flex items-center gap-0.5 px-1 py-0.5 rounded-full border shadow-lg backdrop-blur-md ${theme.panelBg} ${theme.border}`}>
              {(['sm', 'md', 'lg'] as BacitaSizePref[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => updatePreferredSize(s)}
                  title={`Tamaño ${SIZE_STYLES[s].label}`}
                  className={`w-4 h-4 rounded-full text-[8px] font-black transition-all ${
                    preferredSize === s ? 'bg-red-600 text-white' : `${theme.muted} hover:opacity-100`
                  }`}
                >
                  {SIZE_STYLES[s].short}
                </button>
              ))}
              <button
                type="button"
                onClick={toggleAutoShrink}
                title={autoShrink ? 'Auto-ajuste activo (se achica si tapa texto)' : 'Auto-ajuste desactivado'}
                className={`px-1.5 h-4 rounded-full text-[8px] font-black transition-all ${
                  autoShrink ? 'bg-emerald-600 text-white' : `${theme.muted} opacity-70`
                }`}
              >
                Auto
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
