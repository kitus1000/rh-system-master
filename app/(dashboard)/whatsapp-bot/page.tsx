'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/utils/supabase/client'
import {
  MessageCircle,
  Phone,
  ShieldCheck,
  Send,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  QrCode,
  Cloud,
  Server,
  Copy,
  Users,
} from 'lucide-react'

export default function WhatsAppBotPage() {
  const [authorizedUsers, setAuthorizedUsers] = useState<any[]>([])
  const [loadingUsers, setLoadingUsers] = useState(true)

  // Simulador integrado en el servidor Next.js (funciona 100% en Vercel)
  const [simPhone, setSimPhone] = useState('')
  const [simText, setSimText] = useState('oye que onda con ruben castro medina, si tiene pase hoy?')
  const [simRunning, setSimRunning] = useState(false)
  const [simResponse, setSimResponse] = useState<any>(null)

  // Conexión opcional a Worker QR (Nube Render 24/7 por defecto)
  const [workerUrl, setWorkerUrl] = useState('https://bacis-whatsapp-bot.onrender.com')
  const [workerStatus, setWorkerStatus] = useState<any>(null)
  const [workerError, setWorkerError] = useState('')
  const [checkingWorker, setCheckingWorker] = useState(false)

  const [webhookUrl, setWebhookUrl] = useState('/api/whatsapp/webhook')

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setWebhookUrl(`${window.location.origin}/api/whatsapp/webhook`)
      const saved = window.localStorage.getItem('bacis_whatsapp_worker_url')
      if (saved) setWorkerUrl(saved)
    }
    fetchAuthorizedUsers()
  }, [])

  useEffect(() => {
    checkWorkerStatus()
    const id = setInterval(checkWorkerStatus, 8000)
    return () => clearInterval(id)
  }, [workerUrl])

  async function fetchAuthorizedUsers() {
    setLoadingUsers(true)
    const { data } = await supabase
      .from('perfiles')
      .select('id, nombre_completo, rol, telefono_consultorio, cat_departamentos(departamento)')
      .not('telefono_consultorio', 'is', null)
      .order('nombre_completo')
    const list = (data || []).filter((u: any) => String(u.telefono_consultorio || '').trim() !== '')
    setAuthorizedUsers(list)
    if (list.length > 0 && !simPhone) {
      setSimPhone(list[0].telefono_consultorio)
    }
    setLoadingUsers(false)
  }

  async function checkWorkerStatus() {
    const cleanUrl = workerUrl.trim().replace(/\/+$/, '')
    if (!cleanUrl) return
    setCheckingWorker(true)
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 3500)
      const res = await fetch(`${cleanUrl}/api/status`, { signal: controller.signal })
      clearTimeout(timer)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      setWorkerStatus(json)
      setWorkerError('')
    } catch {
      setWorkerStatus(null)
      setWorkerError(
        cleanUrl.includes('localhost')
          ? 'Worker local no detectado en esta computadora (o estás viendo desde Vercel sin worker en la nube).'
          : 'No se pudo conectar al Worker QR en esa URL.'
      )
    } finally {
      setCheckingWorker(false)
    }
  }

  async function runSimulator(e: React.FormEvent) {
    e.preventDefault()
    setSimRunning(true)
    setSimResponse(null)
    try {
      const res = await fetch('/api/whatsapp/simular', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: simPhone, text: simText }),
      })
      const json = await res.json()
      setSimResponse(json)
    } catch (err: any) {
      setSimResponse({ error: err.message })
    } finally {
      setSimRunning(false)
    }
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 animate-in fade-in duration-300">
      {/* HEADER */}
      <div className="bg-zinc-950 text-white rounded-3xl p-6 border border-zinc-800 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
            <MessageCircle className="w-6 h-6 text-emerald-400" />
          </div>
          <div>
            <span className="text-[10px] font-mono font-black uppercase tracking-widest text-amber-400">
              Grupo Minero Bacís • Módulo Médico + IA Gemini + Silencio Estricto
            </span>
            <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight">
              Centro de Control — Bot WhatsApp Médico (En la App Web)
            </h1>
            <p className="text-xs text-zinc-400 mt-1 max-w-2xl">
              El motor médico con IA Gemini y el Webhook oficial ya viven directamente dentro de esta app web (Vercel). Los celulares no registrados reciben silencio total y jamás se envían motivos ni diagnósticos clínicos por WhatsApp.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/usuarios"
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs inline-flex items-center gap-1.5"
          >
            <Users className="w-4 h-4" />
            <span>Administrar Celulares en Usuarios</span>
          </Link>
        </div>
      </div>

      {/* DOS MODOS DE OPERACIÓN: NUBE 24/7 VS WORKER QR */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* TARJETA 1: WEBHOOK 24/7 EN VERCEL (INMUNE A CAÍDAS DE INTERNET EN MINA) */}
        <div className="bg-white rounded-2xl border-2 border-emerald-300 shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-3">
            <div className="flex items-center gap-2">
              <Cloud className="w-5 h-5 text-emerald-600" />
              <div>
                <h2 className="text-sm font-black uppercase text-zinc-900">
                  1. Servidor 24/7 en la Nube (Vercel + Meta Cloud API)
                </h2>
                <p className="text-[11px] text-zinc-500">
                  Sigue funcionando 24/7 aunque se vaya el internet en la mina o apagues tu computadora.
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-black uppercase">
              ✅ Activo en App
            </span>
          </div>

          <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3 space-y-1.5 text-xs">
            <span className="text-[10px] font-black uppercase text-zinc-500 block">
              URL Oficial de Webhook (Para pegar en Meta Developers):
            </span>
            <div className="flex items-center gap-2">
              <code className="flex-1 bg-white border border-zinc-300 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-zinc-900 truncate">
                {webhookUrl}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(webhookUrl)
                  alert('📋 URL de Webhook copiada')
                }}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-900 text-amber-400 font-black text-[11px] inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copiar</span>
              </button>
            </div>
            <p className="text-[11px] text-zinc-600 pt-1">
              Token de verificación por defecto: <code className="bg-amber-100 px-1.5 py-0.5 rounded font-bold">bacis_whatsapp_2026</code>
            </p>
          </div>

          <div className="text-xs text-zinc-600 space-y-1 bg-emerald-50/50 border border-emerald-200 rounded-xl p-3">
            <p className="font-black text-emerald-950">¿Por qué conviene este modo para la mina?</p>
            <p>
              • Vive directamente en <strong>Vercel</strong> junto con tu página web y tu <strong>Supabase</strong>.
            </p>
            <p>
              • Si se va el internet en la unidad, cualquier jefe, médico o dirección en ciudad sigue recibiendo respuestas al instante.
            </p>
            <p>
              • Solo requiere agregar en Vercel las 2 variables de Meta: <code>WHATSAPP_TOKEN</code> y <code>WHATSAPP_PHONE_ID</code>.
            </p>
          </div>
        </div>

        {/* TARJETA 2: WORKER QR (CELULAR 2 VINCULADO EN RENDER 24/7 O PC LOCAL) */}
        <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-3">
            <div className="flex items-center gap-2">
              <QrCode className="w-5 h-5 text-amber-600" />
              <div>
                <h2 className="text-sm font-black uppercase text-zinc-900">
                  2. Servidor QR (Celular 2 en Nube Render o PC Local)
                </h2>
                <p className="text-[11px] text-zinc-500">
                  Conecta tu worker de código QR (con reconexión automática si se va el internet).
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                workerStatus?.status === 'CONECTADO'
                  ? 'bg-emerald-100 text-emerald-900'
                  : workerStatus?.qrDataUrl
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-zinc-100 text-zinc-600'
              }`}
            >
              {workerStatus?.status === 'CONECTADO'
                ? `✅ +${workerStatus.connectedPhone}`
                : workerStatus?.status || 'Sin conexión'}
            </span>
          </div>

          <div className="flex gap-2">
            <input
              value={workerUrl}
              onChange={(e) => {
                setWorkerUrl(e.target.value)
                if (typeof window !== 'undefined') {
                  window.localStorage.setItem('bacis_whatsapp_worker_url', e.target.value)
                }
              }}
              placeholder="http://localhost:3099 o https://tu-bot-bacis.onrender.com"
              className="flex-1 text-xs font-mono font-bold px-3 py-2 rounded-xl border border-zinc-300 bg-zinc-50"
            />
            <button
              type="button"
              onClick={checkWorkerStatus}
              disabled={checkingWorker}
              className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-black text-amber-400 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingWorker ? 'animate-spin' : ''}`} />
              <span>Conectar</span>
            </button>
          </div>

          {workerStatus?.status === 'CONECTADO' ? (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-1">
              <div className="font-black flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>¡Línea WhatsApp Conectada en Vivo! (+{workerStatus.connectedPhone})</span>
              </div>
              <p>
                Nombre en WhatsApp: <strong>{workerStatus.connectedName || 'RH Mina Bacís'}</strong> • IA Gemini:{' '}
                <strong>{workerStatus.hasGeminiKey ? 'Activa ✅' : 'Nivel 1'}</strong>
              </p>
            </div>
          ) : workerStatus?.qrDataUrl ? (
            <div className="text-center p-4 bg-zinc-50 border border-zinc-200 rounded-xl space-y-2">
              <p className="text-xs font-black text-zinc-800">
                Escanea este QR con tu Celular 2 (WhatsApp &rarr; Dispositivos vinculados):
              </p>
              <img
                src={workerStatus.qrDataUrl}
                alt="QR WhatsApp"
                className="w-52 h-52 mx-auto rounded-xl border-4 border-white shadow"
              />
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
              <div className="font-black flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Worker QR no conectado en {workerUrl}</span>
              </div>
              <p>{workerError}</p>
              <p className="text-[11px] text-amber-800">
                💡 Para que el QR jamás se apague aunque se vaya el internet en la mina, sube la carpeta{' '}
                <code>whatsapp-bot-piloto</code> a <strong>Render.com</strong> y pega aquí su URL HTTPS, o usa el{' '}
                <strong>Modo 1 (Webhook 24/7 en Vercel)</strong>.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* SIMULADOR EN VIVO DEL SERVIDOR DE LA APP + CELULARES AUTORIZADOS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* SIMULADOR DIRECTO EN NEXT.JS / VERCEL */}
        <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
            <div>
              <h2 className="text-sm font-black uppercase text-zinc-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span>Probar Motor Médico + IA Gemini (Directo en el Servidor Web)</span>
              </h2>
              <p className="text-[11px] text-zinc-500">
                Prueba cómo contesta el servidor web de la app respetando silencio, jerarquías y privacidad clínica.
              </p>
            </div>
          </div>

          <form onSubmit={runSimulator} className="space-y-3 text-xs">
            <div>
              <label className="block font-black uppercase text-zinc-600 mb-1">
                Celular que escribe (prueba uno registrado o uno no registrado)
              </label>
              <div className="flex gap-2">
                <input
                  value={simPhone}
                  onChange={(e) => setSimPhone(e.target.value)}
                  placeholder="Ej. 6188063685 o 6180000000"
                  className="flex-1 px-3 py-2 rounded-xl border border-zinc-300 font-mono font-bold"
                />
                <select
                  value=""
                  onChange={(e) => e.target.value && setSimPhone(e.target.value)}
                  className="px-2.5 py-2 rounded-xl border border-zinc-300 bg-zinc-50 font-bold max-w-[180px]"
                >
                  <option value="">Elegir usuario...</option>
                  {authorizedUsers.map((u) => (
                    <option key={u.id} value={u.telefono_consultorio}>
                      {u.nombre_completo} ({u.telefono_consultorio})
                    </option>
                  ))}
                  <option value="6180009999">🔇 Probar número NO registrado</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-black uppercase text-zinc-600 mb-1">Pregunta de WhatsApp</label>
              <input
                value={simText}
                onChange={(e) => setSimText(e.target.value)}
                placeholder="Ej. que beneficiarios tiene ruben castro / donde esta ... / quien tiene pase hoy"
                className="w-full px-3 py-2 rounded-xl border border-zinc-300 font-bold"
              />
            </div>

            <button
              type="submit"
              disabled={simRunning}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black text-xs inline-flex items-center justify-center gap-2 cursor-pointer shadow"
            >
              <Send className="w-4 h-4" />
              <span>{simRunning ? 'Consultando Supabase + Gemini...' : 'Probar Respuesta en el Servidor Web'}</span>
            </button>
          </form>

          {simResponse && (
            <div
              className={`p-4 rounded-2xl border text-xs whitespace-pre-wrap space-y-2 ${
                simResponse.ignored
                  ? 'bg-zinc-100 border-zinc-300 text-zinc-700'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-950'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-2 text-[11px] font-black">
                <span>
                  {simResponse.ignored
                    ? '🔇 SILENCIO TOTAL (Celular NO registrado — NO envía respuesta)'
                    : `✅ Detectado: ${simResponse.userProfile?.nombre} (${simResponse.userProfile?.rol})`}
                </span>
                {simResponse.aiUsed && (
                  <span className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[10px]">
                    🤖 IA {simResponse.aiModel || 'Gemini'}
                  </span>
                )}
              </div>
              {simResponse.reply && <div className="leading-relaxed">{simResponse.reply}</div>}
              {simResponse.error && <div className="text-rose-700 font-bold">Error: {simResponse.error}</div>}
            </div>
          )}
        </div>

        {/* CELULARES AUTORIZADOS EN SUPABASE */}
        <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
            <div>
              <h2 className="text-sm font-black uppercase text-zinc-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Celulares Autorizados Activos ({authorizedUsers.length})</span>
              </h2>
              <p className="text-[11px] text-zinc-500">
                Únicamente estos celulares reciben respuesta del bot. Cualquier otro número es ignorado en silencio.
              </p>
            </div>
            <button
              type="button"
              onClick={fetchAuthorizedUsers}
              className="p-2 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 cursor-pointer"
              title="Actualizar"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>

          {loadingUsers ? (
            <p className="text-xs text-zinc-400">Cargando usuarios autorizados...</p>
          ) : authorizedUsers.length === 0 ? (
            <div className="p-6 text-center bg-zinc-50 rounded-xl border border-dashed border-zinc-300 text-xs text-zinc-500">
              Ningún usuario tiene celular capturado todavía. Entra a <strong>Usuarios</strong> para activar uno.
            </div>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {authorizedUsers.map((u) => (
                <div
                  key={u.id}
                  className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-black text-zinc-900">{u.nombre_completo}</div>
                    <div className="text-[11px] text-zinc-500">
                      Rol: <strong>{u.rol}</strong>
                      {u.cat_departamentos?.departamento ? ` • ${u.cat_departamentos.departamento}` : ''}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 font-mono font-black text-[11px]">
                    <Phone className="w-3 h-3" />
                    {u.telefono_consultorio}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
