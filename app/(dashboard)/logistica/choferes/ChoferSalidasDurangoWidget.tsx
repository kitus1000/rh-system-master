'use client'

import { useState, useEffect, useRef } from 'react'
import { supabase } from '@/utils/supabase/client'
import SignatureCanvas from 'react-signature-canvas'
import {
  Truck,
  Fuel,
  MessageSquare,
  CheckCircle2,
  Navigation,
  Search,
  Plus,
  FileDown,
  PenTool,
  Clock,
  RefreshCw,
  X,
  Send,
  Bell,
} from 'lucide-react'
import {
  SalidaCamionetaCompleta,
  fetchSalidasCamionetas,
  crearSalidaCamioneta,
  actualizarMetaSalida,
  generarPDFSalidaCamioneta,
  buildWhatsAppDurangoUrl,
  buildWhatsAppRHUnidadUrl,
} from '@/utils/salidasCamionetas'

interface Props {
  defaultChoferNombre?: string
  darkTheme?: boolean
}

const QUICK_SHOW_CHIPS = [
  '✅ Todo al 100, sin novedad',
  '🛣️ Saliendo de caseta Unidad Bacis',
  '⛰️ Entrando a sierra (poca señal)',
  '⛽ Llegando a Durango por el vale de diésel',
  '🚧 Tráfico / Retén / Camino lento',
  '⚠️ Detalle mecánico / Ponchadura',
]

function captureSig(canvas: SignatureCanvas | null): string {
  if (!canvas || canvas.isEmpty()) return ''
  try {
    return canvas.getTrimmedCanvas().toDataURL('image/png')
  } catch {
    return canvas.toDataURL('image/png')
  }
}

export default function ChoferSalidasDurangoWidget({ defaultChoferNombre, darkTheme = false }: Props) {
  const [salidas, setSalidas] = useState<SalidaCamionetaCompleta[]>([])
  const [camiones, setCamiones] = useState<any[]>([])
  const [departamentos, setDepartamentos] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [busqueda, setBusqueda] = useState('')
  const [statusFeedback, setStatusFeedback] = useState('')

  // Quick note input per card
  const [showInputs, setShowInputs] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)

  // Signature collapse per card
  const [openSignId, setOpenSignId] = useState<string | null>(null)
  const [signCaptured, setSignCaptured] = useState<Record<string, string>>({})
  const sigRefs = useRef<Record<string, SignatureCanvas | null>>({})

  // Quick create drawer
  const [showQuickCreate, setShowQuickCreate] = useState(false)
  const [qcCamionId, setQcCamionId] = useState('')
  const [qcCamionManual, setQcCamionManual] = useState('')
  const [qcDeptoId, setQcDeptoId] = useState('')
  const [qcDeptoNombre, setQcDeptoNombre] = useState('Recursos Humanos')
  const [qcChofer, setQcChofer] = useState(defaultChoferNombre || '')
  const [qcRuta, setQcRuta] = useState<'bacis_durango' | 'durango_bacis'>('bacis_durango')
  const [qcRequiereDiesel, setQcRequiereDiesel] = useState(true)
  const [qcLitros, setQcLitros] = useState('60 Lts')
  const [qcMotivo, setQcMotivo] = useState('Salida comisión a Durango')
  const [qcFirma, setQcFirma] = useState('')
  const qcSigRef = useRef<SignatureCanvas | null>(null)
  const [savingQuick, setSavingQuick] = useState(false)

  useEffect(() => {
    if (defaultChoferNombre && !qcChofer) {
      setQcChofer(defaultChoferNombre)
    }
  }, [defaultChoferNombre])

  useEffect(() => {
    loadData(true)

    const channel = supabase
      .channel('chofer-salidas-durango-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'logistica_accesos' }, () => loadData(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'logistica_acceso_firmas' }, () => loadData(false))
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  const loadData = async (initial = false) => {
    if (initial) setLoading(true)
    try {
      const [salData, camRes, depRes] = await Promise.all([
        fetchSalidasCamionetas(),
        supabase.from('logistica_camiones').select('*').eq('activo', true).order('numero_economico'),
        supabase.from('cat_departamentos').select('*').eq('activo', true).order('departamento'),
      ])
      setSalidas(salData)
      if (camRes.data) setCamiones(camRes.data)
      if (depRes.data) {
        setDepartamentos(depRes.data)
        const rh = depRes.data.find((d: any) => (d.departamento || '').toLowerCase().includes('recursos humanos'))
        if (rh && !qcDeptoId) {
          setQcDeptoId(rh.id_departamento)
          setQcDeptoNombre(rh.departamento)
        }
      }
    } catch (err) {
      console.error('Error loading driver salidas:', err)
    } finally {
      if (initial) setLoading(false)
    }
  }

  const notify = (msg: string) => {
    setStatusFeedback(msg)
    setTimeout(() => setStatusFeedback(''), 5000)
  }

  const handleAction = async (
    s: SalidaCamionetaCompleta,
    tipo: 'SALIDA' | 'CARGA_DIESEL' | 'LLEGADA' | 'QUE_SHOW',
    customMsg?: string
  ) => {
    const msgText = (customMsg ?? showInputs[s.id_acceso] ?? '').trim()
    if (tipo === 'QUE_SHOW' && !msgText) return

    setBusyId(s.id_acceso)
    try {
      const nowIso = new Date().toISOString()
      const hora = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
      const nextMeta = { ...s.meta }
      let nuevoEstatusTabla: 'Aprobado' | 'Completado' | undefined

      if (tipo === 'SALIDA') {
        nextMeta.estado_ruta = 'En Camino'
        nextMeta.hora_salida_confirmada = hora
        nextMeta.ultimo_show_chofer = `🚀 Ya voy de salida de ${s.meta.origen} rumbo a ${s.meta.destino} (${hora})`
        nextMeta.ultimo_show_hora = nowIso
        nextMeta.eventos = [
          ...s.meta.eventos,
          { fecha: nowIso, autor: s.meta.chofer_nombre, tipo: 'CHOFER_SALIDA', mensaje: nextMeta.ultimo_show_chofer },
        ]
        notify(`✅ Salida confirmada para ${s.meta.camion_eco}. RH Unidad y Durango ya lo ven en vivo.`)
      } else if (tipo === 'CARGA_DIESEL') {
        nextMeta.estado_ruta = 'Cargando Combustible'
        nextMeta.ultimo_show_chofer = `⛽ Cargando combustible (${s.meta.diesel_litros}) en ${s.meta.diesel_estacion} (${hora})`
        nextMeta.ultimo_show_hora = nowIso
        nextMeta.eventos = [
          ...s.meta.eventos,
          { fecha: nowIso, autor: s.meta.chofer_nombre, tipo: 'CHOFER_CARGA_DIESEL', mensaje: nextMeta.ultimo_show_chofer },
        ]
        notify(`⛽ Carga de combustible reportada (${s.meta.camion_eco}).`)
      } else if (tipo === 'LLEGADA') {
        nextMeta.estado_ruta = 'En Destino'
        nextMeta.hora_llegada_confirmada = hora
        nextMeta.ultimo_show_chofer = `🏁 Llegué a ${s.meta.destino} sin novedad (${hora})`
        nextMeta.ultimo_show_hora = nowIso
        nextMeta.eventos = [
          ...s.meta.eventos,
          { fecha: nowIso, autor: s.meta.chofer_nombre, tipo: 'CHOFER_LLEGADA', mensaje: nextMeta.ultimo_show_chofer },
        ]
        nuevoEstatusTabla = 'Completado'
        notify(`🏁 Llegada confirmada en ${s.meta.destino}.`)
      } else if (tipo === 'QUE_SHOW') {
        nextMeta.ultimo_show_chofer = msgText
        nextMeta.ultimo_show_hora = nowIso
        nextMeta.eventos = [
          ...s.meta.eventos,
          { fecha: nowIso, autor: s.meta.chofer_nombre, tipo: 'QUE_SHOW', mensaje: msgText },
        ]
        setShowInputs((prev) => ({ ...prev, [s.id_acceso]: '' }))
        notify(`📡 Reporte enviado: "${msgText}"`)
      }

      await actualizarMetaSalida(s.id_acceso, s.metaFirmaId, nextMeta, nuevoEstatusTabla)
      await loadData(false)
    } catch (err: any) {
      alert('Error al actualizar: ' + (err.message || err))
    } finally {
      setBusyId(null)
    }
  }

  const handleSaveDriverSignature = async (s: SalidaCamionetaCompleta) => {
    const sig = signCaptured[s.id_acceso] || captureSig(sigRefs.current[s.id_acceso] || null)
    if (!sig) return alert('Dibuja tu firma en la pantalla antes de guardar.')

    setBusyId(s.id_acceso)
    try {
      const nextMeta = { ...s.meta, firma_chofer_base64: sig }
      await actualizarMetaSalida(s.id_acceso, s.metaFirmaId, nextMeta)
      setOpenSignId(null)
      notify(`✍️ Firma del chofer guardada para ${s.meta.camion_eco}.`)
      await loadData(false)
    } catch (err: any) {
      alert('Error guardando firma: ' + (err.message || err))
    } finally {
      setBusyId(null)
    }
  }

  const handleQuickCreateSubmit = async () => {
    const camObj = camiones.find((c) => c.id_camion === qcCamionId)
    const camEco = camObj ? camObj.numero_economico : qcCamionManual.trim()
    if (!camEco) return alert('Selecciona o escribe la camioneta (ej. Eco 25 de RH).')
    if (!qcChofer.trim()) return alert('Escribe el nombre del chofer.')

    const sig = qcFirma || captureSig(qcSigRef.current)
    setSavingQuick(true)
    try {
      const depObj = departamentos.find((d) => d.id_departamento === qcDeptoId)
      const created = await crearSalidaCamioneta({
        tipoMovimiento: qcRuta === 'bacis_durango' ? 'Salida' : 'Entrada',
        idCamion: camObj?.id_camion || null,
        camionEco: camEco,
        camionPlacas: camObj?.placas || '',
        idChofer: null,
        choferNombre: qcChofer.trim(),
        departamentoId: depObj?.id_departamento || null,
        departamentoNombre: depObj?.departamento || qcDeptoNombre.trim() || 'Recursos Humanos',
        origen: qcRuta === 'bacis_durango' ? 'Unidad Mina Bacis' : 'Durango',
        destino: qcRuta === 'bacis_durango' ? 'Durango' : 'Unidad Mina Bacis',
        motivo: qcMotivo.trim() || 'Viaje Durango - Bacis',
        pasajeros: [],
        firmasExtras: [],
        firmanteUnidadNombre: qcChofer.trim(),
        firmaUnidadBase64: sig || undefined,
        firmaChoferBase64: sig || undefined,
        requiereDiesel: qcRequiereDiesel,
        dieselTipo: 'Diésel',
        dieselLitros: qcLitros.trim() || '60 Lts',
        dieselEstacion: 'Estación Autorizada Durango',
        autorizarDieselAhora: false,
        avisoRhUnidad: true,
        avisoDurango: true,
      })

      setShowQuickCreate(false)
      setQcCamionId('')
      setQcCamionManual('')
      setQcFirma('')
      qcSigRef.current?.clear()
      notify(`🚀 Salida creada (${created.codigo_acceso}). Ya puedes confirmar salida y reportar qué show.`)
      await loadData(false)
    } catch (err: any) {
      alert('Error al crear salida rápida: ' + (err.message || err))
    } finally {
      setSavingQuick(false)
    }
  }

  const filtradas = salidas.filter((s) => {
    if (!busqueda.trim()) return true
    const q = busqueda.toLowerCase()
    return (
      s.codigo_acceso.toLowerCase().includes(q) ||
      s.meta.camion_eco.toLowerCase().includes(q) ||
      s.meta.chofer_nombre.toLowerCase().includes(q) ||
      s.meta.departamento_nombre.toLowerCase().includes(q)
    )
  })

  const cardBg = darkTheme ? 'bg-zinc-900/90 border-zinc-800 text-zinc-100' : 'bg-white border-zinc-200 text-zinc-900'
  const subBoxBg = darkTheme ? 'bg-zinc-950 border-zinc-800 text-zinc-200' : 'bg-zinc-50 border-zinc-200 text-zinc-800'
  const inputCls = darkTheme
    ? 'bg-zinc-950 border-zinc-700 text-white placeholder-zinc-500'
    : 'bg-white border-zinc-200 text-zinc-900 placeholder-zinc-400'

  return (
    <div className="space-y-4">
      {/* Header Barra */}
      <div className={`rounded-3xl border p-4 sm:p-5 space-y-3 ${cardBg}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-black flex items-center gap-2">
              <Truck className="w-5 h-5 text-amber-500" />
              Salidas de Camionetas, Diésel Durango y Reporte del Chofer
            </h2>
            <p className={`text-xs ${darkTheme ? 'text-zinc-400' : 'text-zinc-500'}`}>
              Confirma cuando vas de salida, revisa si Durango ya autorizó el diésel y avisa qué show hay en el camino.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowQuickCreate(!showQuickCreate)}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs rounded-xl flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" /> Avisar Nueva Salida
            </button>
            <button
              type="button"
              onClick={() => loadData(false)}
              className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1 ${
                darkTheme ? 'bg-zinc-800 border-zinc-700 text-zinc-200' : 'bg-zinc-100 border-zinc-200 text-zinc-700'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" /> Actualizar
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por código (SAL-...), camioneta (ej. 25), departamento o chofer..."
            className={`w-full pl-9 pr-3 py-2 rounded-xl border text-xs font-bold ${inputCls}`}
          />
        </div>
      </div>

      {statusFeedback && (
        <div className="bg-emerald-500/15 border border-emerald-500 text-emerald-400 px-4 py-3 rounded-2xl text-xs font-black flex items-center justify-between">
          <span>{statusFeedback}</span>
          <button onClick={() => setStatusFeedback('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Alta rápida desde el celular */}
      {showQuickCreate && (
        <div className={`rounded-3xl border-2 border-amber-500/60 p-5 space-y-4 ${cardBg}`}>
          <div className="flex justify-between items-center">
            <h3 className="text-sm font-black text-amber-500 uppercase">
              🛻 Aviso Rápido de Salida desde Celular
            </h3>
            <button onClick={() => setShowQuickCreate(false)} className="text-zinc-400 hover:text-zinc-200">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold mb-1">Camioneta</label>
              <select
                value={qcCamionId}
                onChange={(e) => {
                  setQcCamionId(e.target.value)
                  if (e.target.value) setQcCamionManual('')
                }}
                className={`w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
              >
                <option value="">Selecciona camioneta (o escribe abajo)...</option>
                {camiones.map((c) => (
                  <option key={c.id_camion} value={c.id_camion}>
                    {c.numero_economico} {c.placas ? `(${c.placas})` : ''}
                  </option>
                ))}
              </select>
              {!qcCamionId && (
                <input
                  type="text"
                  value={qcCamionManual}
                  onChange={(e) => setQcCamionManual(e.target.value)}
                  placeholder="Ej. Camioneta 25 de RH"
                  className={`mt-1.5 w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
                />
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold mb-1">Departamento</label>
              <select
                value={qcDeptoId}
                onChange={(e) => {
                  setQcDeptoId(e.target.value)
                  const dep = departamentos.find((d) => d.id_departamento === e.target.value)
                  if (dep) setQcDeptoNombre(dep.departamento)
                }}
                className={`w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
              >
                <option value="">Recursos Humanos / Otro...</option>
                {departamentos.map((d) => (
                  <option key={d.id_departamento} value={d.id_departamento}>
                    {d.departamento}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold mb-1">Chofer</label>
              <input
                type="text"
                value={qcChofer}
                onChange={(e) => setQcChofer(e.target.value)}
                placeholder="Nombre del chofer..."
                className={`w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold mb-1">Ruta</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setQcRuta('bacis_durango')}
                  className={`py-2 px-2 rounded-xl text-[11px] font-black border ${
                    qcRuta === 'bacis_durango'
                      ? 'bg-amber-500 text-black border-amber-500'
                      : 'border-zinc-700 text-zinc-400'
                  }`}
                >
                  Bacis ➔ Durango
                </button>
                <button
                  type="button"
                  onClick={() => setQcRuta('durango_bacis')}
                  className={`py-2 px-2 rounded-xl text-[11px] font-black border ${
                    qcRuta === 'durango_bacis'
                      ? 'bg-emerald-500 text-black border-emerald-500'
                      : 'border-zinc-700 text-zinc-400'
                  }`}
                >
                  Durango ➔ Bacis
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={qcRequiereDiesel}
                onChange={(e) => setQcRequiereDiesel(e.target.checked)}
              />
              ⛽ Pedir autorización de Diésel a Durango
            </label>
            {qcRequiereDiesel && (
              <input
                type="text"
                value={qcLitros}
                onChange={(e) => setQcLitros(e.target.value)}
                placeholder="Litros (ej. 60 Lts)"
                className={`rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
              />
            )}
          </div>

          <input
            type="text"
            value={qcMotivo}
            onChange={(e) => setQcMotivo(e.target.value)}
            placeholder="Motivo del viaje..."
            className={`w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
          />

          <div>
            <div className="flex justify-between items-center mb-1">
              <span className="text-[11px] font-bold">✍️ Firma en pantalla (opcional)</span>
              <button
                type="button"
                onClick={() => {
                  qcSigRef.current?.clear()
                  setQcFirma('')
                }}
                className="text-[11px] text-rose-400 font-bold"
              >
                Limpiar
              </button>
            </div>
            <div className="border-2 border-dashed border-zinc-400 rounded-xl bg-white h-28 overflow-hidden">
              <SignatureCanvas
                ref={qcSigRef}
                clearOnResize={false}
                penColor="#18181b"
                onEnd={() => setQcFirma(captureSig(qcSigRef.current))}
                canvasProps={{ className: 'w-full h-full touch-none' }}
              />
            </div>
          </div>

          <button
            type="button"
            disabled={savingQuick}
            onClick={handleQuickCreateSubmit}
            className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs rounded-xl"
          >
            {savingQuick ? 'Enviando aviso...' : '🚀 Registrar Salida y Avisar a RH / Durango'}
          </button>
        </div>
      )}

      {/* Lista de viajes */}
      {loading ? (
        <div className={`rounded-3xl border p-8 text-center text-xs font-bold ${cardBg}`}>
          Cargando salidas activas...
        </div>
      ) : filtradas.length === 0 ? (
        <div className={`rounded-3xl border border-dashed p-8 text-center text-xs ${cardBg}`}>
          No hay salidas registradas aún. Pulsa <strong>&ldquo;Avisar Nueva Salida&rdquo;</strong> para registrar una.
        </div>
      ) : (
        <div className="space-y-4">
          {filtradas.map((s) => {
            const isBusy = busyId === s.id_acceso
            return (
              <div key={s.id_acceso} className={`rounded-3xl border p-4 sm:p-5 space-y-4 ${cardBg}`}>
                {/* Header Card */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-800/20 pb-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="bg-amber-500 text-black font-mono font-black text-xs px-2.5 py-1 rounded-lg">
                        {s.codigo_acceso}
                      </span>
                      <span className="font-black text-base">🛻 {s.meta.camion_eco}</span>
                      <span className="text-[11px] font-black px-2 py-0.5 rounded bg-amber-500/15 text-amber-500">
                        {s.meta.departamento_nombre}
                      </span>
                    </div>
                    <div className={`text-xs ${darkTheme ? 'text-zinc-400' : 'text-zinc-600'}`}>
                      🛣️ <strong>{s.meta.origen} ➔ {s.meta.destino}</strong> • 👤 {s.meta.chofer_nombre}
                    </div>
                  </div>

                  {/* Badge de Diésel Durango */}
                  {s.meta.requiere_diesel && (
                    <div
                      className={`px-3 py-2 rounded-xl text-xs font-black border flex items-center gap-1.5 ${
                        s.meta.diesel_autorizado
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500'
                          : 'bg-orange-500/15 border-orange-500/40 text-orange-400'
                      }`}
                    >
                      <Fuel className="w-4 h-4 shrink-0" />
                      {s.meta.diesel_autorizado
                        ? `✅ DIÉSEL AUTORIZADO DURANGO (${s.meta.diesel_litros} • ${s.meta.diesel_folio || ''})`
                        : `⏳ Diésel solicitado (${s.meta.diesel_litros}) — Pend. Vo.Bo. Durango`}
                    </div>
                  )}
                </div>

                {/* Estado actual + Último qué show */}
                <div className={`rounded-2xl border p-3.5 space-y-1.5 ${subBoxBg}`}>
                  <div className="flex items-center justify-between text-[11px] font-black uppercase">
                    <span className="text-amber-500 flex items-center gap-1">
                      <Navigation className="w-3.5 h-3.5" /> Estado: {s.meta.estado_ruta}
                    </span>
                    {s.meta.ultimo_show_hora && (
                      <span className="opacity-70 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(s.meta.ultimo_show_hora).toLocaleTimeString('es-MX', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                  </div>
                  <div className="text-xs sm:text-sm font-bold">
                    {s.meta.ultimo_show_chofer || 'Sin reporte de camino todavía.'}
                  </div>
                </div>

                {/* Botones Grandes de Confirmación para el Chofer */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleAction(s, 'SALIDA')}
                    className="py-3 px-3 bg-blue-600 hover:bg-blue-500 text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all"
                  >
                    🚀 Confirmar: ¡Ya voy de Salida!
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleAction(s, 'CARGA_DIESEL')}
                    className="py-3 px-3 bg-orange-500 hover:bg-orange-400 text-black font-black text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all"
                  >
                    ⛽ Confirmar Carga de Diésel
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleAction(s, 'LLEGADA')}
                    className="py-3 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all"
                  >
                    🏁 Confirmar: ¡Llegué a Destino!
                  </button>
                </div>

                {/* Sección ¿Qué show hay en el camino? */}
                <div className={`rounded-2xl border p-3.5 space-y-2.5 ${subBoxBg}`}>
                  <div className="text-xs font-black flex items-center gap-1.5">
                    <MessageSquare className="w-4 h-4 text-amber-500" />
                    Reportar &ldquo;¿Qué show hay en el camino?&rdquo;
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_SHOW_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAction(s, 'QUE_SHOW', chip)}
                        className={`text-[11px] font-bold px-2.5 py-1.5 rounded-lg border transition-all ${
                          darkTheme
                            ? 'bg-zinc-900 border-zinc-700 text-zinc-200 hover:border-amber-500'
                            : 'bg-white border-zinc-200 text-zinc-700 hover:border-amber-500'
                        }`}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={showInputs[s.id_acceso] || ''}
                      onChange={(e) => setShowInputs((prev) => ({ ...prev, [s.id_acceso]: e.target.value }))}
                      placeholder="Escribe qué show (ej. Ya salí en la 25 de RH, llego a las 2pm a Durango)..."
                      className={`flex-1 rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
                    />
                    <button
                      type="button"
                      disabled={isBusy || !(showInputs[s.id_acceso] || '').trim()}
                      onClick={() => handleAction(s, 'QUE_SHOW')}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs rounded-xl disabled:opacity-40"
                    >
                      📡 Enviar
                    </button>
                  </div>
                </div>

                {/* Firma en pantalla chofer (opcional) + acciones */}
                {openSignId === s.id_acceso && (
                  <div className={`rounded-2xl border p-3.5 space-y-2 ${subBoxBg}`}>
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-black">✍️ Firma Digital del Chofer en Pantalla</span>
                      <button
                        type="button"
                        onClick={() => {
                          sigRefs.current[s.id_acceso]?.clear()
                          setSignCaptured((prev) => ({ ...prev, [s.id_acceso]: '' }))
                        }}
                        className="text-xs font-bold text-rose-500"
                      >
                        Limpiar
                      </button>
                    </div>
                    <div className="border-2 border-dashed border-zinc-400 rounded-xl bg-white h-32 overflow-hidden">
                      <SignatureCanvas
                        ref={(ref) => {
                          sigRefs.current[s.id_acceso] = ref
                        }}
                        clearOnResize={false}
                        penColor="#18181b"
                        onEnd={() =>
                          setSignCaptured((prev) => ({
                            ...prev,
                            [s.id_acceso]: captureSig(sigRefs.current[s.id_acceso] || null),
                          }))
                        }
                        canvasProps={{ className: 'w-full h-full touch-none' }}
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleSaveDriverSignature(s)}
                        className="flex-1 py-2 bg-emerald-600 text-white font-black text-xs rounded-xl"
                      >
                        ✓ Guardar Firma
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpenSignId(null)}
                        className="px-4 py-2 bg-zinc-700 text-white font-bold text-xs rounded-xl"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  {!s.meta.firma_chofer_base64 && (
                    <button
                      type="button"
                      onClick={() => setOpenSignId(openSignId === s.id_acceso ? null : s.id_acceso)}
                      className={`px-3 py-1.5 rounded-xl border text-[11px] font-black flex items-center gap-1 ${
                        darkTheme ? 'border-zinc-700 text-amber-400' : 'border-zinc-300 text-zinc-800'
                      }`}
                    >
                      <PenTool className="w-3.5 h-3.5" /> Firmar en Pantalla
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => generarPDFSalidaCamioneta(s)}
                    className={`px-3 py-1.5 rounded-xl border text-[11px] font-black flex items-center gap-1 ${
                      darkTheme ? 'border-zinc-700 text-zinc-200' : 'border-zinc-300 text-zinc-800'
                    }`}
                  >
                    <FileDown className="w-3.5 h-3.5" /> Pase / Vale PDF
                  </button>

                  <a
                    href={buildWhatsAppDurangoUrl(s)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-[11px] font-black flex items-center gap-1"
                  >
                    <Bell className="w-3.5 h-3.5" /> WhatsApp Durango
                  </a>

                  <a
                    href={buildWhatsAppRHUnidadUrl(s)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-[11px] font-black flex items-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5" /> WhatsApp RH
                  </a>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
