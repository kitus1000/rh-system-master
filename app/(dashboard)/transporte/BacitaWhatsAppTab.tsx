'use client'

import { useState, useEffect, useMemo } from 'react'
import * as XLSX from 'xlsx'
import { supabase } from '@/utils/supabase/client'
import {
  Sparkles,
  FileSpreadsheet,
  Megaphone,
  ShieldCheck,
  Send,
  Users,
  Plane,
  Bus,
  Car,
  CheckCircle2,
  Clock,
  Trash2,
  Plus,
  MessageSquare,
  Upload,
  Armchair,
  Eye,
  Bell,
} from 'lucide-react'
import { formatFechaCorta, formatHoraCorta, normalizePhone } from '@/utils/viajesPortal'

interface Props {
  viajes: any[]
  solicitudes: any[]
  onRefreshAll: () => void
}

interface MedicalRow {
  pase_medico: string
  acompanante: string
}

export default function BacitaWhatsAppTab({ viajes, solicitudes, onRefreshAll }: Props) {
  const [subTab, setSubTab] = useState<'acomodo' | 'pases_excel' | 'avisos' | 'rh_bot'>('acomodo')
  const [dbWarn, setDbWarn] = useState('')

  // --- 1. ACOMODO IA ---
  const [selectedViajeId, setSelectedViajeId] = useState('')
  const [choferInput, setChoferInput] = useState('')
  const [instruccionIA, setInstruccionIA] = useState(
    'Primero las mujeres en los asientos delanteros, los pases médicos con su acompañante juntos, y los demás ordenados por departamento.'
  )
  const [incluirPendientes, setIncluirPendientes] = useState(true)
  const [proposal, setProposal] = useState<any[]>([])
  const [proposalSummary, setProposalSummary] = useState('')
  const [loadingProp, setLoadingProp] = useState(false)
  const [savingProp, setSavingProp] = useState(false)
  const [actionMsg, setActionMsg] = useState('')

  // --- 2. PASES MÉDICOS EXCEL ---
  const [excelViajeId, setExcelViajeId] = useState('')
  const [excelRows, setExcelRows] = useState<MedicalRow[]>([])
  const [pasteText, setPasteText] = useState('')
  const [autoAssignExcel, setAutoAssignExcel] = useState(true)
  const [savingExcel, setSavingExcel] = useState(false)
  const [excelMsg, setExcelMsg] = useState('')

  // --- 3. AVISOS MASIVOS & CONFIRMACIÓN ---
  const [avisoViajeId, setAvisoViajeId] = useState('')
  const [avisoTexto, setAvisoTexto] = useState('')
  const [sendingAviso, setSendingAviso] = useState(false)
  const [avisoMsg, setAvisoMsg] = useState('')

  // --- 4. RH ADMINS, OUTBOX & SIMULADOR ---
  const [rhAdmins, setRhAdmins] = useState<any[]>([])
  const [outbox, setOutbox] = useState<any[]>([])
  const [newRhNombre, setNewRhNombre] = useState('')
  const [newRhTel, setNewRhTel] = useState('')
  const [simPhone, setSimPhone] = useState('')
  const [simText, setSimText] = useState('')
  const [simHistory, setSimHistory] = useState<Array<{ from: string; text: string; reply: string; engine?: string }>>([])
  const [simLoading, setSimLoading] = useState(false)

  const upcomingViajes = useMemo(() => {
    const today = new Date().toISOString().split('T')[0]
    return viajes.filter((v) => v.estado !== 'Cancelado' && v.fecha >= today)
  }, [viajes])

  const selectedViaje = viajes.find((v) => v.id_viaje === selectedViajeId)

  useEffect(() => {
    if (selectedViaje?.chofer_nombre) {
      setChoferInput(selectedViaje.chofer_nombre)
    }
  }, [selectedViaje?.id_viaje, selectedViaje?.chofer_nombre])

  const fetchRhAndOutbox = async () => {
    setDbWarn('')
    const [rRes, oRes] = await Promise.all([
      supabase.from('viajes_rh_admins').select('*').order('creado_el', { ascending: false }),
      supabase.from('viajes_whatsapp_outbox').select('*').order('creado_el', { ascending: false }).limit(30),
    ])
    const err = rRes.error || oRes.error
    if (err) {
      setDbWarn(`Ejecuta SQL_BACITA_WHATSAPP_FASE1_3.sql en Supabase para habilitar todas las tablas nuevas. (${err.message})`)
    }
    if (rRes.data) setRhAdmins(rRes.data)
    if (oRes.data) setOutbox(oRes.data)
  }

  useEffect(() => {
    fetchRhAndOutbox()
  }, [])

  // --- HANDLERS ACOMODO ---
  const handleProposeSeats = async () => {
    if (!selectedViajeId) return alert('Selecciona primero un viaje.')
    setLoadingProp(true)
    setActionMsg('')
    try {
      const res = await fetch('/api/viajes-portal/bacita-acomodo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'propose',
          id_viaje: selectedViajeId,
          instruccion: instruccionIA,
          incluir_pendientes: incluirPendientes,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error proponiendo acomodo')
      setProposal(data.assignments || [])
      setProposalSummary(data.summary || '')
      if ((data.assignments || []).length === 0) {
        setActionMsg('No se encontraron solicitudes activas o autorizadas para este viaje.')
      }
    } catch (err: any) {
      alert(err.message)
    } finally {
      setLoadingProp(false)
    }
  }

  const handlePreviewToRhOnly = async () => {
    if (!selectedViajeId || proposal.length === 0) return
    setSavingProp(true)
    setActionMsg('')
    try {
      const res = await fetch('/api/viajes-portal/bacita-acomodo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'preview_rh',
          id_viaje: selectedViajeId,
          chofer_nombre: choferInput,
          assignments: proposal,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setActionMsg(
        data.total === 0
          ? '⚠️ No hay números de RH registrados aún en la pestaña "Números RH y Pruebas".'
          : `✅ Vista previa del acomodo enviada/encolada SOLO a ${data.sent}/${data.total} número(s) de RH.`
      )
      fetchRhAndOutbox()
    } catch (err: any) {
      alert(err.message)
    } finally {
      setSavingProp(false)
    }
  }

  const handleCommitSeats = async () => {
    if (!selectedViajeId || proposal.length === 0) return
    if (!confirm(`¿Guardar el acomodo interno de ${proposal.length} pasajero(s) para el manifiesto de RH y el chofer?`)) return
    setSavingProp(true)
    setActionMsg('')
    try {
      const res = await fetch('/api/viajes-portal/bacita-acomodo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'commit',
          id_viaje: selectedViajeId,
          chofer_nombre: choferInput,
          assignments: proposal,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setActionMsg(`✅ Acomodo interno guardado (${data.saved} lugares). Ahora puedes enviar los WhatsApps de viaje autorizado (sin decir asiento).`)
      onRefreshAll()
    } catch (err: any) {
      alert(err.message)
    } finally {
      setSavingProp(false)
    }
  }

  const handleNotifyPassengersNoSeat = async () => {
    if (!selectedViajeId) return
    if (!confirm('¿Enviar WhatsApp de VIAJE AUTORIZADO a los pasajeros asignados? (Sin número de asiento y omitiendo pases médicos silenciosos)')) return
    setSavingProp(true)
    setActionMsg('')
    try {
      const res = await fetch('/api/viajes-portal/bacita-acomodo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'notify_passengers',
          id_viaje: selectedViajeId,
          chofer_nombre: choferInput,
          portal_url: typeof window !== 'undefined' ? `${window.location.origin}/reservar-viaje` : '',
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setActionMsg(
        `📨 Listo: ${data.sent} pasajero(s) notificados SIN asiento | ${data.skippedMedical} pase(s) médico(s) respetados en silencio.`
      )
      fetchRhAndOutbox()
    } catch (err: any) {
      alert(err.message)
    } finally {
      setSavingProp(false)
    }
  }

  // --- HANDLERS EXCEL PASES MÉDICOS ---
  const handleExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const buf = await file.arrayBuffer()
      const wb = XLSX.read(buf, { type: 'array' })
      const sheet = wb.Sheets[wb.SheetNames[0]]
      const matrix = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1 })
      const parsed: MedicalRow[] = []

      for (let i = 0; i < matrix.length; i++) {
        const row = matrix[i] || []
        const c0 = String(row[0] || '').trim()
        const c1 = String(row[1] || '').trim()
        if (!c0) continue
        // Skip header row automatically
        if (i === 0 && /pase|paciente|nombre|trabajador/i.test(c0)) continue
        parsed.push({ pase_medico: c0, acompanante: c1 })
      }
      setExcelRows(parsed)
      setExcelMsg(`✅ Se detectaron ${parsed.length} fila(s) del Excel. Revisa y presiona "Apartar en Silencio".`)
    } catch (err: any) {
      alert('No se pudo leer el archivo Excel: ' + err.message)
    }
  }

  const handleParsePastedMedical = () => {
    const lines = pasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    const parsed: MedicalRow[] = []
    for (const line of lines) {
      const parts = line.split(/\t|;|,|\s-\s|\|/).map((x) => x.trim())
      if (parts[0]) {
        parsed.push({ pase_medico: parts[0], acompanante: parts[1] || '' })
      }
    }
    setExcelRows(parsed)
    setExcelMsg(`✅ Se detectaron ${parsed.length} fila(s) pegadas.`)
  }

  const handleSaveMedicalExcel = async () => {
    if (!excelViajeId) return alert('Selecciona el viaje donde apartar estos pases médicos.')
    if (excelRows.length === 0) return alert('Carga un Excel o pega al menos un nombre.')
    setSavingExcel(true)
    setExcelMsg('')
    try {
      const res = await fetch('/api/viajes-portal/pases-excel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_viaje: excelViajeId,
          rows: excelRows,
          auto_assign_seats: autoAssignExcel,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setExcelMsg(
        `🏥 ¡Listo! Se apartaron ${data.totalRegistered} lugar(es) en modo SILENCIOSO (0 WhatsApps enviados)${
          data.overflow > 0 ? ` — ${data.overflow} quedaron sin asiento por cupo lleno.` : '.'
        }`
      )
      setExcelRows([])
      setPasteText('')
      onRefreshAll()
    } catch (err: any) {
      alert(err.message)
    } finally {
      setSavingExcel(false)
    }
  }

  // --- HANDLERS AVISOS MASIVOS ---
  const handleSendMassAction = async (action: 'aviso_masivo' | 'pedir_confirmacion') => {
    if (!avisoViajeId) return alert('Selecciona un viaje.')
    if (action === 'aviso_masivo' && !avisoTexto.trim()) return alert('Escribe el mensaje del aviso.')
    setSendingAviso(true)
    setAvisoMsg('')
    try {
      const res = await fetch('/api/viajes-portal/avisos-masivos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          id_viaje: avisoViajeId,
          mensaje: avisoTexto.trim(),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setAvisoMsg(
        action === 'pedir_confirmacion'
          ? `✅ Solicitud de confirmación SÍ/NO enviada/encolada a ${data.sent} pasajero(s) (${data.skipped} omitidos).`
          : `📢 Aviso masivo enviado/encolado a ${data.sent} pasajero(s) (${data.skipped} omitidos).`
      )
      if (action === 'aviso_masivo') setAvisoTexto('')
      fetchRhAndOutbox()
    } catch (err: any) {
      alert(err.message)
    } finally {
      setSendingAviso(false)
    }
  }

  // --- HANDLERS RH ADMINS & SIMULADOR ---
  const handleAddRhAdmin = async (e: React.FormEvent) => {
    e.preventDefault()
    const clean = normalizePhone(newRhTel)
    if (!newRhNombre.trim() || clean.length < 10) return alert('Ingresa nombre y teléfono de 10 dígitos.')
    const { error } = await supabase.from('viajes_rh_admins').insert([
      { nombre: newRhNombre.trim(), telefono: clean, recibe_alertas: true, activo: true },
    ])
    if (error) alert(error.message)
    else {
      setNewRhNombre('')
      setNewRhTel('')
      fetchRhAndOutbox()
    }
  }

  const handleDeleteRhAdmin = async (id: string) => {
    if (!confirm('¿Quitar este número de RH?')) return
    await supabase.from('viajes_rh_admins').delete().eq('id_rh', id)
    fetchRhAndOutbox()
  }

  const handleSimulateBacita = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!simPhone.trim() || !simText.trim()) return
    setSimLoading(true)
    try {
      const res = await fetch('/api/whatsapp/simular', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: simPhone.trim(), text: simText.trim() }),
      })
      const data = await res.json()
      setSimHistory((prev) => [
        {
          from: simPhone.trim(),
          text: simText.trim(),
          reply: data.reply || data.error || '(Sin respuesta — número no registrado)',
          engine: data.engine,
        },
        ...prev,
      ])
      setSimText('')
      onRefreshAll()
      fetchRhAndOutbox()
    } finally {
      setSimLoading(false)
    }
  }

  const avisoTripSols = solicitudes.filter(
    (s) => s.id_viaje === avisoViajeId && ['Asignado', 'Autorizado'].includes(s.estatus)
  )

  return (
    <div className="space-y-5">
      {dbWarn && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl p-4 text-xs font-bold">
          ⚠️ {dbWarn}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-2 flex flex-wrap gap-2 shadow-xs">
        {[
          { id: 'acomodo', label: 'Acomodar con Bacita IA', icon: Sparkles },
          { id: 'pases_excel', label: 'Pases Médicos (Excel Silencioso)', icon: FileSpreadsheet },
          { id: 'avisos', label: 'Avisos Masivos y Confirmación', icon: Megaphone },
          { id: 'rh_bot', label: 'Números RH y Pruebas WhatsApp', icon: ShieldCheck, badge: rhAdmins.length },
        ].map((t) => {
          const Icon = t.icon
          const active = subTab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as any)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition-all ${
                active ? 'bg-red-600 text-white shadow-sm' : 'text-zinc-600 hover:bg-zinc-100'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
              {t.badge !== undefined && (
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${active ? 'bg-white/25 text-white' : 'bg-zinc-200 text-zinc-700'}`}>
                  {t.badge}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* ========== 1. ACOMODAR CON BACITA IA ========== */}
      {subTab === 'acomodo' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-4 shadow-xs h-fit">
            <h3 className="text-sm font-black text-zinc-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-red-600" /> Instrucciones para Bacita IA
            </h3>
            <p className="text-xs text-zinc-500">
              Dile a Bacita cómo quieres acomodar el viaje. La vista previa se envía <strong>SOLO a RH</strong> y el aviso final al pasajero va <strong>sin número de asiento</strong>.
            </p>

            <div>
              <label className="text-[10px] font-black uppercase text-zinc-500">1. Selecciona el viaje</label>
              <select
                value={selectedViajeId}
                onChange={(e) => {
                  setSelectedViajeId(e.target.value)
                  setProposal([])
                  setActionMsg('')
                }}
                className="w-full mt-1 p-2.5 text-xs font-bold border border-zinc-200 rounded-xl bg-zinc-50"
              >
                <option value="">Elige un viaje...</option>
                {upcomingViajes.map((v) => (
                  <option key={v.id_viaje} value={v.id_viaje}>
                    [{v.tipo_vehiculo}] {v.nombre_ruta} — {formatFechaCorta(v.fecha)} {formatHoraCorta(v.hora)} ({v.tipo_vehiculo === 'Avioneta' ? 4 : v.capacidad_total} lgs)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-black uppercase text-zinc-500">2. Chofer / Piloto asignado</label>
              <input
                type="text"
                value={choferInput}
                onChange={(e) => setChoferInput(e.target.value)}
                placeholder="Ej. Pedro Ramírez"
                className="w-full mt-1 p-2.5 text-xs font-bold border border-zinc-200 rounded-xl bg-zinc-50"
              />
            </div>

            <div>
              <label className="text-[10px] font-black uppercase text-zinc-500">3. Reglas de acomodo (lenguaje natural)</label>
              <textarea
                rows={4}
                value={instruccionIA}
                onChange={(e) => setInstruccionIA(e.target.value)}
                placeholder="Ej. Primero las mujeres, pon a María en el lugar 1, deja a los pases médicos juntos..."
                className="w-full mt-1 p-2.5 text-xs border border-zinc-200 rounded-xl bg-zinc-50 resize-none"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-bold text-zinc-700">
              <input
                type="checkbox"
                checked={incluirPendientes}
                onChange={(e) => setIncluirPendientes(e.target.checked)}
              />
              Incluir solicitudes Pendientes además de Autorizadas
            </label>

            <button
              type="button"
              disabled={loadingProp || !selectedViajeId}
              onClick={handleProposeSeats}
              className="w-full py-3 rounded-xl bg-zinc-900 hover:bg-black disabled:opacity-40 text-white font-black text-xs flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-amber-400" />
              {loadingProp ? 'Bacita está acomodando...' : 'Proponer Acomodo con Bacita IA'}
            </button>
          </div>

          {/* Seat Proposal Preview */}
          <div className="lg:col-span-2 bg-white border border-zinc-200 rounded-2xl p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3">
              <div>
                <h3 className="text-sm font-black text-zinc-900 flex items-center gap-2">
                  <Armchair className="w-4 h-4 text-indigo-600" /> Vista Previa Interna (SOLO RH y Chofer)
                </h3>
                {proposalSummary && <p className="text-xs text-emerald-700 font-bold mt-0.5">{proposalSummary}</p>}
              </div>
              {proposal.length > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-black">
                  {proposal.length} pasajeros
                </span>
              )}
            </div>

            {actionMsg && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-3 text-xs font-bold">
                {actionMsg}
              </div>
            )}

            {proposal.length === 0 ? (
              <div className="py-12 text-center text-xs font-bold text-zinc-400 border border-dashed border-zinc-200 rounded-2xl">
                Selecciona un viaje y presiona &quot;Proponer Acomodo con Bacita IA&quot; para ver el mapa sugerido.
              </div>
            ) : (
              <>
                <div className="max-h-[340px] overflow-y-auto divide-y divide-zinc-100 border border-zinc-200 rounded-xl">
                  {proposal.map((item, idx) => (
                    <div key={item.id_solicitud} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-zinc-50">
                      <div className="flex items-center gap-3">
                        <input
                          type="number"
                          min={1}
                          max={selectedViaje?.tipo_vehiculo === 'Avioneta' ? 4 : selectedViaje?.capacidad_total || 45}
                          value={item.numero_asiento}
                          onChange={(e) => {
                            const nextVal = parseInt(e.target.value) || 1
                            setProposal((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, numero_asiento: nextVal } : x))
                            )
                          }}
                          className="w-14 p-1.5 text-center font-black border border-indigo-200 rounded-lg bg-indigo-50 text-indigo-900"
                          title="Puedes ajustar manualmente el número de asiento"
                        />
                        <div>
                          <p className="font-black text-zinc-900 flex items-center gap-1.5">
                            {item.nombre_completo}
                            {item.es_pase_medico && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-black">
                                PASE MÉDICO (SIN WA)
                              </span>
                            )}
                            {item.es_raite && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-black">
                                RAITE
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-zinc-500">
                            {item.departamento} • {item.genero} • <span className="italic">{item.motivo}</span>
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    disabled={savingProp}
                    onClick={handlePreviewToRhOnly}
                    className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-black font-black text-xs flex items-center gap-1.5"
                  >
                    <Eye className="w-4 h-4" /> Enviar Previo SOLO a RH (WhatsApp)
                  </button>
                  <button
                    type="button"
                    disabled={savingProp}
                    onClick={handleCommitSeats}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Guardar Acomodo Interno
                  </button>
                  <button
                    type="button"
                    disabled={savingProp}
                    onClick={handleNotifyPassengersNoSeat}
                    className="px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white font-black text-xs flex items-center gap-1.5"
                  >
                    <Send className="w-4 h-4" /> Avisar a Pasajeros (SIN asiento)
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ========== 2. PASES MÉDICOS EXCEL SILENCIOSO ========== */}
      {subTab === 'pases_excel' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-emerald-200 rounded-2xl p-5 space-y-4 shadow-xs">
            <div>
              <h3 className="text-sm font-black text-emerald-950 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Apartar Pases Médicos y Acompañantes (Modo Silencioso)
              </h3>
              <p className="text-xs text-zinc-500 mt-1">
                Sube el Excel con <strong>Columna A: Pase Médico</strong> y <strong>Columna B: Acompañante</strong> (o pégalos directo). Bacita aparta ambos lugares juntos y <strong>jamás les manda WhatsApp</strong>.
              </p>
            </div>

            <div>
              <label className="text-[10px] font-black uppercase text-zinc-500">1. Selecciona el viaje</label>
              <select
                value={excelViajeId}
                onChange={(e) => setExcelViajeId(e.target.value)}
                className="w-full mt-1 p-2.5 text-xs font-bold border border-zinc-200 rounded-xl bg-zinc-50"
              >
                <option value="">Elige el autobús / camioneta / vuelo...</option>
                {upcomingViajes.map((v) => (
                  <option key={v.id_viaje} value={v.id_viaje}>
                    [{v.tipo_vehiculo}] {v.nombre_ruta} — {formatFechaCorta(v.fecha)} {formatHoraCorta(v.hora)}
                  </option>
                ))}
              </select>
            </div>

            <div className="border-2 border-dashed border-emerald-300 bg-emerald-50/50 rounded-2xl p-4 text-center space-y-2">
              <Upload className="w-6 h-6 text-emerald-600 mx-auto" />
              <p className="text-xs font-bold text-emerald-900">Subir archivo Excel (.xlsx / .xls / .csv)</p>
              <label className="inline-block px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer">
                Elegir Excel
                <input type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelFile} className="hidden" />
              </label>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase text-zinc-500">O pega los nombres aquí (una línea por pase: Paciente - Acompañante)</label>
              <textarea
                rows={4}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'María López - José López\nCarlos Ruiz - Sin acompañante'}
                className="w-full p-2.5 text-xs border border-zinc-200 rounded-xl bg-zinc-50"
              />
              <button
                type="button"
                onClick={handleParsePastedMedical}
                className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-bold"
              >
                Leer texto pegado
              </button>
            </div>

            <label className="flex items-center gap-2 text-xs font-bold text-zinc-700">
              <input
                type="checkbox"
                checked={autoAssignExcel}
                onChange={(e) => setAutoAssignExcel(e.target.checked)}
              />
              Apartar asientos contiguos automáticamente (paciente + acompañante juntos)
            </label>
          </div>

          <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-4 shadow-xs">
            <h4 className="text-sm font-black text-zinc-900">Vista Previa ({excelRows.length} registros)</h4>
            {excelMsg && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 p-3 rounded-xl text-xs font-bold">
                {excelMsg}
              </div>
            )}
            {excelRows.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-400 font-bold border border-dashed border-zinc-200 rounded-2xl">
                Aún no hay nombres cargados.
              </div>
            ) : (
              <>
                <div className="max-h-[300px] overflow-y-auto border border-zinc-200 rounded-xl">
                  <table className="w-full text-xs">
                    <thead className="bg-zinc-50 border-b text-[10px] uppercase text-zinc-500">
                      <tr>
                        <th className="text-left p-2.5 font-black">Pase Médico</th>
                        <th className="text-left p-2.5 font-black">Acompañante</th>
                        <th className="p-2.5"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {excelRows.map((r, i) => (
                        <tr key={i}>
                          <td className="p-2.5 font-bold text-zinc-900">{r.pase_medico}</td>
                          <td className="p-2.5 text-zinc-600">{r.acompanante || 'Sin acompañante'}</td>
                          <td className="p-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => setExcelRows((prev) => prev.filter((_, idx) => idx !== i))}
                              className="text-rose-500 hover:text-rose-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button
                  type="button"
                  disabled={savingExcel || !excelViajeId}
                  onClick={handleSaveMedicalExcel}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-black text-xs"
                >
                  {savingExcel ? 'Apartando lugares...' : `🏥 Apartar ${excelRows.length} Pase(s) en Silencio (Sin WhatsApp)`}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ========== 3. AVISOS MASIVOS & CONFIRMACIÓN ========== */}
      {subTab === 'avisos' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-4 shadow-xs">
            <h3 className="text-sm font-black text-zinc-900 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-red-600" /> Avisos Masivos y Confirmación de Abordaje
            </h3>
            <div>
              <label className="text-[10px] font-black uppercase text-zinc-500">Selecciona el viaje</label>
              <select
                value={avisoViajeId}
                onChange={(e) => {
                  setAvisoViajeId(e.target.value)
                  setAvisoMsg('')
                }}
                className="w-full mt-1 p-2.5 text-xs font-bold border border-zinc-200 rounded-xl bg-zinc-50"
              >
                <option value="">Elige un viaje...</option>
                {upcomingViajes.map((v) => (
                  <option key={v.id_viaje} value={v.id_viaje}>
                    [{v.tipo_vehiculo}] {v.nombre_ruta} — {formatFechaCorta(v.fecha)} {formatHoraCorta(v.hora)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-black uppercase text-zinc-500">Mensaje de aviso masivo (clima, retraso, cambio de chofer)</label>
              <textarea
                rows={3}
                value={avisoTexto}
                onChange={(e) => setAvisoTexto(e.target.value)}
                placeholder="Ej. Por neblina en la sierra salimos 30 minutos después (07:30 hrs). ¡Gracias por su comprensión!"
                className="w-full mt-1 p-2.5 text-xs border border-zinc-200 rounded-xl bg-zinc-50"
              />
            </div>

            {avisoMsg && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 p-3 rounded-xl text-xs font-bold">
                {avisoMsg}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={sendingAviso || !avisoViajeId || !avisoTexto.trim()}
                onClick={() => handleSendMassAction('aviso_masivo')}
                className="flex-1 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white font-black text-xs flex items-center justify-center gap-1.5"
              >
                <Megaphone className="w-4 h-4" /> Enviar Aviso Masivo
              </button>
              <button
                type="button"
                disabled={sendingAviso || !avisoViajeId}
                onClick={() => handleSendMassAction('pedir_confirmacion')}
                className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-black text-xs flex items-center justify-center gap-1.5"
              >
                <Clock className="w-4 h-4" /> Pedir Confirmación SÍ/NO
              </button>
            </div>
          </div>

          <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-3 shadow-xs">
            <h4 className="text-sm font-black text-zinc-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600" /> Estado de Confirmación del Viaje ({avisoTripSols.length})
            </h4>
            {avisoTripSols.length === 0 ? (
              <p className="text-xs text-zinc-400 font-bold py-8 text-center">Selecciona un viaje con pasajeros asignados.</p>
            ) : (
              <div className="max-h-[300px] overflow-y-auto divide-y divide-zinc-100 border border-zinc-200 rounded-xl">
                {avisoTripSols.map((s) => (
                  <div key={s.id_solicitud} className="p-2.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-black text-zinc-900">{s.nombre_completo}</p>
                      <p className="text-[10px] text-zinc-500">
                        {s.departamento} {s.numero_asiento ? `• Asiento #${s.numero_asiento}` : ''}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                        s.es_pase_medico
                          ? 'bg-zinc-100 text-zinc-600'
                          : s.confirmacion_abordaje === 'Confirmado'
                          ? 'bg-emerald-100 text-emerald-800'
                          : s.confirmacion_abordaje === 'Cancelado'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {s.es_pase_medico ? 'Silencioso' : s.confirmacion_abordaje || 'Pendiente'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========== 4. NÚMEROS RH, SIMULADOR Y BITÁCORA OUTBOX ========== */}
      {subTab === 'rh_bot' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* RH Admins */}
          <div className="space-y-4">
            <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-3 shadow-xs">
              <h3 className="text-sm font-black text-zinc-900 flex items-center gap-2">
                <Bell className="w-4 h-4 text-red-600" /> Números de RH Autorizados (Reciben Alertas y Ordenan a Bacita)
              </h3>
              <form onSubmit={handleAddRhAdmin} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newRhNombre}
                  onChange={(e) => setNewRhNombre(e.target.value)}
                  placeholder="Nombre (Ej. Jesús RH)"
                  className="p-2 text-xs font-bold border border-zinc-200 rounded-xl bg-zinc-50"
                />
                <input
                  type="tel"
                  value={newRhTel}
                  onChange={(e) => setNewRhTel(e.target.value)}
                  placeholder="Celular 10 dígitos"
                  className="p-2 text-xs font-bold border border-zinc-200 rounded-xl bg-zinc-50"
                />
                <button type="submit" className="py-2 px-3 rounded-xl bg-zinc-900 text-white text-xs font-black flex items-center justify-center gap-1">
                  <Plus className="w-3.5 h-3.5" /> Agregar RH
                </button>
              </form>

              <div className="divide-y divide-zinc-100 border border-zinc-200 rounded-xl">
                {rhAdmins.length === 0 ? (
                  <p className="p-4 text-center text-xs text-zinc-400 font-bold">
                    Agrega aquí tu celular de RH para recibir folios, acomodos previos y darle órdenes a Bacita por WhatsApp.
                  </p>
                ) : (
                  rhAdmins.map((r) => (
                    <div key={r.id_rh} className="p-2.5 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-black text-zinc-900">{r.nombre}</p>
                        <p className="text-[11px] font-mono text-zinc-500">{r.telefono}</p>
                      </div>
                      <button onClick={() => handleDeleteRhAdmin(r.id_rh)} className="text-rose-500 hover:text-rose-700 p-1">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Outbox log */}
            <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-2 shadow-xs">
              <h4 className="text-xs font-black uppercase text-zinc-700">Bitácora de Envíos WhatsApp Bacita ({outbox.length})</h4>
              <div className="max-h-56 overflow-y-auto space-y-1.5">
                {outbox.map((o) => (
                  <div key={o.id_outbox} className="p-2.5 rounded-xl bg-zinc-50 border border-zinc-200 text-[11px] space-y-0.5">
                    <div className="flex justify-between items-center">
                      <span className="font-black text-zinc-900">{o.nombre_destino || o.telefono}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-black ${
                          o.estatus === 'Enviado'
                            ? 'bg-emerald-100 text-emerald-800'
                            : o.estatus === 'Error'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {o.estatus} {o.canal ? `(${o.canal})` : ''}
                      </span>
                    </div>
                    <p className="text-zinc-600 line-clamp-2">{o.mensaje}</p>
                  </div>
                ))}
                {outbox.length === 0 && <p className="text-xs text-zinc-400 text-center py-4">Sin envíos registrados todavía.</p>}
              </div>
            </div>
          </div>

          {/* Live Bacita WhatsApp Simulator */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 flex flex-col gap-3 shadow-xs">
            <h3 className="text-sm font-black text-zinc-900 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#25D366]" /> Probar a Bacita WhatsApp Aquí Mismo
            </h3>
            <p className="text-xs text-zinc-500">
              Prueba como <strong>RH</strong> (ej. &quot;Programa avioneta viernes 8am piloto Carlos&quot;, &quot;Pon un raite para Juan en el lugar 5&quot;, &quot;Acomoda el camión primero mujeres&quot;) o como <strong>Empleado</strong> (&quot;Hola Bacita, qué vuelos hay?&quot;).
            </p>
            <form onSubmit={handleSimulateBacita} className="space-y-2">
              <input
                type="tel"
                value={simPhone}
                onChange={(e) => setSimPhone(e.target.value)}
                placeholder="Teléfono que escribe (10 dígitos — RH o Empleado)"
                className="w-full p-2.5 text-xs font-bold border border-zinc-200 rounded-xl bg-zinc-50"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={simText}
                  onChange={(e) => setSimText(e.target.value)}
                  placeholder="Escribe un mensaje de WhatsApp para Bacita..."
                  className="flex-1 p-2.5 text-xs border border-zinc-200 rounded-xl bg-zinc-50"
                />
                <button
                  type="submit"
                  disabled={simLoading}
                  className="px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white font-black text-xs"
                >
                  {simLoading ? '...' : 'Enviar'}
                </button>
              </div>
            </form>

            <div className="flex-1 max-h-[320px] overflow-y-auto space-y-2.5 pt-2">
              {simHistory.map((h, i) => (
                <div key={i} className="border border-zinc-200 rounded-2xl p-3 space-y-2 text-xs">
                  <div className="flex justify-between text-[10px] font-bold text-zinc-500">
                    <span>📱 {h.from}</span>
                    {h.engine && <span className="uppercase text-emerald-700">{h.engine}</span>}
                  </div>
                  <p className="font-bold text-zinc-900 bg-zinc-100 rounded-xl px-3 py-1.5">{h.text}</p>
                  <p className="whitespace-pre-wrap text-emerald-950 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                    {h.reply}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
