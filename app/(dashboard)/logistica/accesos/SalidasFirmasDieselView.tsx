'use client'

import { useState, useEffect, useRef } from 'react'
import { supabase } from '@/utils/supabase/client'
import { useAuth } from '@/components/AuthProvider'
import SignatureCanvas from 'react-signature-canvas'
import {
  Truck,
  Users,
  PenTool,
  FileDown,
  Mail,
  CheckCircle2,
  ShieldCheck,
  MapPin,
  Fuel,
  Bell,
  Plus,
  Search,
  MessageSquare,
  RefreshCw,
  Clock,
  Navigation,
  X,
  Send,
  Sparkles,
  Trash2,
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

const OFFICIAL_DRIVERS = [
  'Adalberto Pinales',
  'Ramon Yañez',
  'Oscar Vazquez',
  'Enrique Linares',
  'Samuel Madriles',
  'Jesus Saucedo',
]

function captureSigData(canvas: SignatureCanvas | null): string {
  if (!canvas || canvas.isEmpty()) return ''
  try {
    return canvas.getTrimmedCanvas().toDataURL('image/png')
  } catch {
    return canvas.toDataURL('image/png')
  }
}

export default function SalidasFirmasDieselView() {
  const { profile } = useAuth()
  const [mounted, setMounted] = useState(false)
  const [loading, setLoading] = useState(true)

  // View mode: board vs form
  const [vista, setVista] = useState<'tablero' | 'nueva'>('nueva')
  const [filtroTablero, setFiltroTablero] = useState<'todas' | 'activas' | 'diesel_pendiente' | 'completadas'>('todas')
  const [busquedaTablero, setBusquedaTablero] = useState('')

  // Catalogs & records
  const [salidas, setSalidas] = useState<SalidaCamionetaCompleta[]>([])
  const [camiones, setCamiones] = useState<any[]>([])
  const [empleados, setEmpleados] = useState<any[]>([])
  const [departamentos, setDepartamentos] = useState<any[]>([])

  // Quick add truck inline
  const [showAddCamion, setShowAddCamion] = useState(false)
  const [nuevoCamionEco, setNuevoCamionEco] = useState('')
  const [nuevoCamionPlacas, setNuevoCamionPlacas] = useState('')
  const [savingCamion, setSavingCamion] = useState(false)

  // Form state: Section 1 (Camioneta & Depto)
  const [busquedaCamion, setBusquedaCamion] = useState('')
  const [idCamion, setIdCamion] = useState('')
  const [camionEcoManual, setCamionEcoManual] = useState('')
  const [departamentoId, setDepartamentoId] = useState('')
  const [departamentoNombreManual, setDepartamentoNombreManual] = useState('Recursos Humanos')

  // Form state: Section 2 (Ruta, Chofer, Pasajeros)
  const [rutaPreset, setRutaPreset] = useState<'bacis_durango' | 'durango_bacis' | 'otra'>('bacis_durango')
  const [origen, setOrigen] = useState('Unidad Mina Bacis')
  const [destino, setDestino] = useState('Durango')
  const [tipoMovimiento, setTipoMovimiento] = useState<'Entrada' | 'Salida'>('Salida')
  const [choferSelect, setChoferSelect] = useState('')
  const [choferManual, setChoferManual] = useState('')
  const [motivo, setMotivo] = useState('Comisión RH a Durango')

  const [pasajeros, setPasajeros] = useState<
    { id_empleado?: string | null; nombre: string; id_departamento?: string | null; departamento: string }[]
  >([])
  const [depPasajero, setDepPasajero] = useState('')
  const [empPasajero, setEmpPasajero] = useState('')

  // Form state: Section 3 (Diesel & Avisos)
  const [requiereDiesel, setRequiereDiesel] = useState(true)
  const [dieselTipo, setDieselTipo] = useState<'Diésel' | 'Gasolina Magna' | 'Gasolina Premium'>('Diésel')
  const [dieselLitros, setDieselLitros] = useState('60 Lts')
  const [dieselEstacion, setDieselEstacion] = useState('Estación Autorizada Durango')
  const [autorizarDieselAhora, setAutorizarDieselAhora] = useState(false)
  const [dieselAutorizadoPor, setDieselAutorizadoPor] = useState('')

  const [avisoRhUnidad, setAvisoRhUnidad] = useState(true)
  const [avisoDurango, setAvisoDurango] = useState(true)
  const [publicarEnMuro, setPublicarEnMuro] = useState(true)

  // Form state: Section 4 (Firmas)
  const [firmanteUnidadNombre, setFirmanteUnidadNombre] = useState('')
  const [firmaUnidad, setFirmaUnidad] = useState('')
  const [firmaChofer, setFirmaChofer] = useState('')
  const [firmaDiesel, setFirmaDiesel] = useState('')
  const [firmasExtras, setFirmasExtras] = useState<Record<string, string>>({})

  const sigUnidadRef = useRef<SignatureCanvas | null>(null)
  const sigChoferRef = useRef<SignatureCanvas | null>(null)
  const sigDieselRef = useRef<SignatureCanvas | null>(null)
  const sigExtrasRef = useRef<Record<string, SignatureCanvas | null>>({})

  // Submit & Modals
  const [isSaving, setIsSaving] = useState(false)
  const [salidaCreadaModal, setSalidaCreadaModal] = useState<SalidaCamionetaCompleta | null>(null)
  const [emailToast, setEmailToast] = useState('')

  // Modal: Firmar Diésel Durango desde Tablero
  const [dieselModalSalida, setDieselModalSalida] = useState<SalidaCamionetaCompleta | null>(null)
  const [dieselModalFirmante, setDieselModalFirmante] = useState('')
  const [dieselModalLitros, setDieselModalLitros] = useState('')
  const [dieselModalFirma, setDieselModalFirma] = useState('')
  const sigModalDieselRef = useRef<SignatureCanvas | null>(null)
  const [savingModalDiesel, setSavingModalDiesel] = useState(false)

  // Modal: Actualizar Estado / Qué Show desde Tablero
  const [showModalSalida, setShowModalSalida] = useState<SalidaCamionetaCompleta | null>(null)
  const [showModalTexto, setShowModalTexto] = useState('')
  const [savingModalShow, setSavingModalShow] = useState(false)

  useEffect(() => {
    setMounted(true)
    loadAll(true)

    const channel = supabase
      .channel('salidas-vehiculos-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'logistica_accesos' }, () => loadAll(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'logistica_acceso_firmas' }, () => loadAll(false))
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  useEffect(() => {
    if (profile?.nombre_completo) {
      setFirmanteUnidadNombre((prev) => prev || profile.nombre_completo)
      setDieselAutorizadoPor((prev) => prev || profile.nombre_completo)
      setDieselModalFirmante((prev) => prev || profile.nombre_completo)
    }
  }, [profile])

  const loadAll = async (isInitial = false) => {
    if (isInitial) setLoading(true)
    try {
      const [salidasData, camRes, empRes, depRes] = await Promise.all([
        fetchSalidasCamionetas(),
        supabase.from('logistica_camiones').select('*').eq('activo', true).order('numero_economico'),
        supabase.from('empleados').select('id_empleado, nombre, apellido_paterno, apellido_materno').eq('estado_empleado', 'Activo').order('nombre'),
        supabase.from('cat_departamentos').select('*').eq('activo', true).order('departamento'),
      ])

      setSalidas(salidasData)
      if (isInitial && salidasData.length > 0) {
        setVista('tablero')
      }

      if (camRes.data) setCamiones(camRes.data)
      if (empRes.data) setEmpleados(empRes.data)
      if (depRes.data) {
        setDepartamentos(depRes.data)
        const rhDep = depRes.data.find((d: any) =>
          (d.departamento || '').toLowerCase().includes('recursos humanos') ||
          (d.departamento || '').toLowerCase() === 'rh'
        )
        if (rhDep && !departamentoId) {
          setDepartamentoId(rhDep.id_departamento)
          setDepartamentoNombreManual(rhDep.departamento)
        }
      }
    } catch (err) {
      console.error('Error cargando salidas vehiculares:', err)
    } finally {
      if (isInitial) setLoading(false)
    }
  }

  const handleSelectRutaPreset = (preset: 'bacis_durango' | 'durango_bacis' | 'otra') => {
    setRutaPreset(preset)
    if (preset === 'bacis_durango') {
      setOrigen('Unidad Mina Bacis')
      setDestino('Durango')
      setTipoMovimiento('Salida')
      setRequiereDiesel(true)
      setAvisoDurango(true)
    } else if (preset === 'durango_bacis') {
      setOrigen('Durango')
      setDestino('Unidad Mina Bacis')
      setTipoMovimiento('Entrada')
      setRequiereDiesel(true)
      setAvisoDurango(true)
    } else {
      setTipoMovimiento('Salida')
    }
  }

  const handleQuickAddCamion = async () => {
    if (!nuevoCamionEco.trim()) return alert('Escribe el número económico o nombre de la camioneta (ej. Eco 25 - Camioneta RH).')
    setSavingCamion(true)
    try {
      const { data, error } = await supabase
        .from('logistica_camiones')
        .insert([{ numero_economico: nuevoCamionEco.trim(), placas: nuevoCamionPlacas.trim() || null, activo: true }])
        .select()
        .single()
      if (error) throw error
      if (data) {
        setCamiones((prev) => [...prev, data])
        setIdCamion(data.id_camion)
        setCamionEcoManual('')
        setNuevoCamionEco('')
        setNuevoCamionPlacas('')
        setShowAddCamion(false)
      }
    } catch (err: any) {
      alert('No se pudo agregar la camioneta: ' + (err.message || err))
    } finally {
      setSavingCamion(false)
    }
  }

  const addPasajero = () => {
    if (!depPasajero || !empPasajero) return
    const emp = empleados.find((e) => e.id_empleado === empPasajero)
    const dep = departamentos.find((d) => d.id_departamento === depPasajero)
    if (!emp || !dep) return
    if (pasajeros.some((p) => p.id_empleado === empPasajero)) return

    setPasajeros((prev) => [
      ...prev,
      {
        id_empleado: emp.id_empleado,
        nombre: `${emp.nombre} ${emp.apellido_paterno || ''}`.trim(),
        id_departamento: dep.id_departamento,
        departamento: dep.departamento,
      },
    ])
    setEmpPasajero('')
  }

  const extraDeptosInvolucrados = () => {
    const ids = new Set(pasajeros.map((p) => p.id_departamento).filter(Boolean) as string[])
    return Array.from(ids)
      .filter((id) => id !== departamentoId)
      .map((id) => departamentos.find((d) => d.id_departamento === id))
      .filter(Boolean)
  }

  const resetForm = () => {
    setIdCamion('')
    setCamionEcoManual('')
    setPasajeros([])
    setFirmaUnidad('')
    setFirmaChofer('')
    setFirmaDiesel('')
    setFirmasExtras({})
    sigUnidadRef.current?.clear()
    sigChoferRef.current?.clear()
    sigDieselRef.current?.clear()
  }

  const handleSubmitSalida = async () => {
    const selectedCam = camiones.find((c) => c.id_camion === idCamion)
    const camionEco = selectedCam ? selectedCam.numero_economico : camionEcoManual.trim()
    if (!camionEco) {
      return alert('Selecciona una camioneta de la lista o escribe su número económico (ej. Camioneta 25 de RH).')
    }

    let finalChoferId: string | null = null
    let finalChoferNombre = ''
    if (choferSelect === '__MANUAL__') {
      finalChoferNombre = choferManual.trim()
    } else if (choferSelect.startsWith('OFF:')) {
      finalChoferNombre = choferSelect.slice(4)
    } else if (choferSelect) {
      finalChoferId = choferSelect
      const emp = empleados.find((e) => e.id_empleado === choferSelect)
      finalChoferNombre = emp ? `${emp.nombre} ${emp.apellido_paterno || ''}`.trim() : 'Chofer Asignado'
    }

    if (!finalChoferNombre) {
      return alert('Selecciona al chofer asignado o escribe su nombre.')
    }

    const capturedUnidad = firmaUnidad || captureSigData(sigUnidadRef.current)
    const capturedChofer = firmaChofer || captureSigData(sigChoferRef.current)
    const capturedDiesel = firmaDiesel || captureSigData(sigDieselRef.current)

    if (!capturedUnidad) {
      return alert('Por favor dibuja la firma de autorización de salida (Jefe de Depto / RH Unidad) antes de generar el pase.')
    }

    const selectedDep = departamentos.find((d) => d.id_departamento === departamentoId)
    const deptoNombre = selectedDep?.departamento || departamentoNombreManual.trim() || 'Recursos Humanos'

    const extrasPayload = extraDeptosInvolucrados()
      .map((d: any) => ({
        id_departamento: d.id_departamento,
        departamento_nombre: d.departamento,
        firma_base64: firmasExtras[d.id_departamento] || captureSigData(sigExtrasRef.current[d.id_departamento] || null),
      }))
      .filter((x) => !!x.firma_base64)

    setIsSaving(true)
    try {
      const nuevaSalida = await crearSalidaCamioneta({
        tipoMovimiento,
        idCamion: selectedCam?.id_camion || null,
        camionEco,
        camionPlacas: selectedCam?.placas || '',
        idChofer: finalChoferId,
        choferNombre: finalChoferNombre,
        departamentoId: selectedDep?.id_departamento || null,
        departamentoNombre: deptoNombre,
        origen: origen.trim() || 'Unidad Mina Bacis',
        destino: destino.trim() || 'Durango',
        motivo: motivo.trim() || 'Comisión Oficial',
        pasajeros,
        firmasExtras: extrasPayload,
        firmanteUnidadNombre: firmanteUnidadNombre.trim() || profile?.nombre_completo || 'Jefe / RH Unidad',
        firmaUnidadBase64: capturedUnidad,
        firmaChoferBase64: capturedChofer || undefined,
        requiereDiesel,
        dieselTipo,
        dieselLitros: dieselLitros.trim() || '60 Lts',
        dieselEstacion: dieselEstacion.trim() || 'Estación Autorizada Durango',
        autorizarDieselAhora,
        dieselAutorizadoPor: autorizarDieselAhora ? (dieselAutorizadoPor.trim() || profile?.nombre_completo || 'Autorizado') : undefined,
        firmaDieselBase64: autorizarDieselAhora ? capturedDiesel || undefined : undefined,
        avisoRhUnidad,
        avisoDurango,
        publicarEnMuro,
        autorPerfilId: profile?.id || null,
      })

      setSalidaCreadaModal(nuevaSalida)
      resetForm()
      await loadAll(false)
      setVista('tablero')
    } catch (err: any) {
      alert('Error al guardar la salida vehicular: ' + (err.message || err))
    } finally {
      setIsSaving(false)
    }
  }

  const handleSimularCorreo = (salida: SalidaCamionetaCompleta) => {
    generarPDFSalidaCamioneta(salida)
    setEmailToast(
      `📧 Correo simulado enviado con PDF adjunto (${salida.codigo_acceso}) a RH Unidad (rh.unidad@bacis.com) y Oficina Durango (logistica.durango@bacis.com).`
    )
    setTimeout(() => setEmailToast(''), 7000)
  }

  const openAutorizarDieselModal = (s: SalidaCamionetaCompleta) => {
    setDieselModalSalida(s)
    setDieselModalFirmante(profile?.nombre_completo || 'Encargado Durango')
    setDieselModalLitros(s.meta.diesel_litros || '60 Lts')
    setDieselModalFirma('')
    setTimeout(() => sigModalDieselRef.current?.clear(), 50)
  }

  const handleGuardarAutorizacionDiesel = async () => {
    if (!dieselModalSalida) return
    const firma = dieselModalFirma || captureSigData(sigModalDieselRef.current)
    if (!firma) return alert('Por favor dibuja la firma de autorización de diésel en la pantalla.')

    setSavingModalDiesel(true)
    try {
      const nowIso = new Date().toISOString()
      const firmante = dieselModalFirmante.trim() || 'Oficina Durango'
      const litros = dieselModalLitros.trim() || dieselModalSalida.meta.diesel_litros || '60 Lts'
      const nextMeta = {
        ...dieselModalSalida.meta,
        diesel_litros: litros,
        diesel_autorizado: true,
        diesel_autorizado_por: firmante,
        diesel_fecha_autorizacion: nowIso,
        firma_diesel_base64: firma,
        eventos: [
          ...dieselModalSalida.meta.eventos,
          {
            fecha: nowIso,
            autor: firmante,
            tipo: 'DIESEL_AUTORIZADO' as const,
            mensaje: `Diésel (${litros}) autorizado y firmado desde Durango. Folio: ${dieselModalSalida.meta.diesel_folio || 'N/A'}.`,
          },
        ],
      }

      await actualizarMetaSalida(dieselModalSalida.id_acceso, dieselModalSalida.metaFirmaId, nextMeta)
      setDieselModalSalida(null)
      await loadAll(false)
    } catch (err: any) {
      alert('Error al guardar autorización de diésel: ' + (err.message || err))
    } finally {
      setSavingModalDiesel(false)
    }
  }

  const handleActualizarEstadoRapido = async (
    s: SalidaCamionetaCompleta,
    accion: 'SALIDA' | 'CARGA_DIESEL' | 'LLEGADA' | 'QUE_SHOW',
    mensajeCustom?: string
  ) => {
    setSavingModalShow(true)
    try {
      const nowIso = new Date().toISOString()
      const horaCorta = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
      let nextMeta = { ...s.meta }
      let nuevoEstatusTabla: 'Aprobado' | 'Completado' | undefined

      if (accion === 'SALIDA') {
        nextMeta.estado_ruta = 'En Camino'
        nextMeta.hora_salida_confirmada = horaCorta
        nextMeta.ultimo_show_chofer = `🟢 Salió de ${s.meta.origen} rumbo a ${s.meta.destino} (${horaCorta})`
        nextMeta.ultimo_show_hora = nowIso
        nextMeta.eventos = [
          ...s.meta.eventos,
          { fecha: nowIso, autor: s.meta.chofer_nombre, tipo: 'CHOFER_SALIDA', mensaje: nextMeta.ultimo_show_chofer },
        ]
      } else if (accion === 'CARGA_DIESEL') {
        nextMeta.estado_ruta = 'Cargando Combustible'
        nextMeta.ultimo_show_chofer = `⛽ Cargando combustible (${s.meta.diesel_litros}) en ${s.meta.diesel_estacion}`
        nextMeta.ultimo_show_hora = nowIso
        nextMeta.eventos = [
          ...s.meta.eventos,
          { fecha: nowIso, autor: s.meta.chofer_nombre, tipo: 'CHOFER_CARGA_DIESEL', mensaje: nextMeta.ultimo_show_chofer },
        ]
      } else if (accion === 'LLEGADA') {
        nextMeta.estado_ruta = 'En Destino'
        nextMeta.hora_llegada_confirmada = horaCorta
        nextMeta.ultimo_show_chofer = `🏁 Llegó a ${s.meta.destino} sin novedad (${horaCorta})`
        nextMeta.ultimo_show_hora = nowIso
        nextMeta.eventos = [
          ...s.meta.eventos,
          { fecha: nowIso, autor: s.meta.chofer_nombre, tipo: 'CHOFER_LLEGADA', mensaje: nextMeta.ultimo_show_chofer },
        ]
        nuevoEstatusTabla = 'Completado'
      } else if (accion === 'QUE_SHOW' && mensajeCustom?.trim()) {
        nextMeta.ultimo_show_chofer = mensajeCustom.trim()
        nextMeta.ultimo_show_hora = nowIso
        nextMeta.eventos = [
          ...s.meta.eventos,
          { fecha: nowIso, autor: profile?.nombre_completo || s.meta.chofer_nombre, tipo: 'QUE_SHOW', mensaje: mensajeCustom.trim() },
        ]
      }

      await actualizarMetaSalida(s.id_acceso, s.metaFirmaId, nextMeta, nuevoEstatusTabla)
      setShowModalSalida(null)
      setShowModalTexto('')
      await loadAll(false)
    } catch (err: any) {
      alert('Error al actualizar estado: ' + (err.message || err))
    } finally {
      setSavingModalShow(false)
    }
  }

  if (!mounted) return null

  const kpiEnRuta = salidas.filter((s) => s.estatus !== 'Completado' && s.estatus !== 'Cancelado').length
  const kpiDieselPendiente = salidas.filter((s) => s.meta.requiere_diesel && !s.meta.diesel_autorizado).length
  const kpiCompletados = salidas.filter((s) => s.estatus === 'Completado').length

  const salidasFiltradas = salidas.filter((s) => {
    if (filtroTablero === 'activas' && (s.estatus === 'Completado' || s.estatus === 'Cancelado')) return false
    if (filtroTablero === 'diesel_pendiente' && !(s.meta.requiere_diesel && !s.meta.diesel_autorizado)) return false
    if (filtroTablero === 'completadas' && s.estatus !== 'Completado') return false
    if (busquedaTablero.trim()) {
      const q = busquedaTablero.toLowerCase()
      return (
        s.codigo_acceso.toLowerCase().includes(q) ||
        s.meta.camion_eco.toLowerCase().includes(q) ||
        s.meta.departamento_nombre.toLowerCase().includes(q) ||
        s.meta.chofer_nombre.toLowerCase().includes(q) ||
        s.meta.destino.toLowerCase().includes(q)
      )
    }
    return true
  })

  const camionesFiltrados = camiones.filter((c) => {
    if (!busquedaCamion.trim()) return true
    const q = busquedaCamion.toLowerCase()
    return (c.numero_economico || '').toLowerCase().includes(q) || (c.placas || '').toLowerCase().includes(q)
  })

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Encabezado Principal + KPIs */}
      <div className="bg-zinc-950 text-white p-6 rounded-3xl shadow-xl border border-zinc-800 relative overflow-hidden">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div>
            <div className="flex items-center gap-2 text-amber-400 text-xs font-black uppercase tracking-widest mb-1">
              <ShieldCheck className="w-4 h-4" /> Logística Unidad Bacis ↔ Durango
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Salidas de Camionetas, Firmas Digitales y Diésel
            </h1>
            <p className="text-zinc-400 text-xs sm:text-sm mt-1">
              Autoriza salidas con firma en pantalla, avisa a RH Unidad y Durango para el vale de diésel, y sigue en vivo el reporte del chofer.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="bg-zinc-900 border border-zinc-800 px-3.5 py-2 rounded-2xl text-center">
              <div className="text-lg font-black text-amber-400">{kpiEnRuta}</div>
              <div className="text-[10px] font-bold text-zinc-400 uppercase">En Ruta / Por Salir</div>
            </div>
            <div className="bg-zinc-900 border border-amber-500/30 px-3.5 py-2 rounded-2xl text-center">
              <div className="text-lg font-black text-orange-400">{kpiDieselPendiente}</div>
              <div className="text-[10px] font-bold text-zinc-400 uppercase">Pend. Diésel Dgo</div>
            </div>
            <div className="bg-zinc-900 border border-emerald-500/30 px-3.5 py-2 rounded-2xl text-center">
              <div className="text-lg font-black text-emerald-400">{kpiCompletados}</div>
              <div className="text-[10px] font-bold text-zinc-400 uppercase">Completados</div>
            </div>
          </div>
        </div>

        {/* Selector de Modo Principal */}
        <div className="flex flex-wrap gap-2 mt-5 pt-4 border-t border-zinc-800/80">
          <button
            type="button"
            onClick={() => setVista('nueva')}
            className={`px-5 py-2.5 rounded-xl font-black text-xs sm:text-sm flex items-center gap-2 transition-all ${
              vista === 'nueva'
                ? 'bg-amber-500 text-black shadow-lg shadow-amber-500/20'
                : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-700'
            }`}
          >
            <PenTool className="w-4 h-4" />
            ✍️ Nueva Salida, Firmas y Diésel
          </button>

          <button
            type="button"
            onClick={() => setVista('tablero')}
            className={`px-5 py-2.5 rounded-xl font-black text-xs sm:text-sm flex items-center gap-2 transition-all ${
              vista === 'tablero'
                ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/20'
                : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-700'
            }`}
          >
            <Navigation className="w-4 h-4" />
            📡 Tablero en Vivo, Diésel y Choferes ({salidas.length})
          </button>

          <button
            type="button"
            onClick={() => loadAll(false)}
            className="ml-auto px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Actualizar
          </button>
        </div>
      </div>

      {emailToast && (
        <div className="bg-blue-50 border-2 border-blue-400 text-blue-900 px-5 py-3.5 rounded-2xl font-bold text-sm flex items-center justify-between shadow-sm">
          <span>{emailToast}</span>
          <button onClick={() => setEmailToast('')} className="text-blue-600 hover:text-blue-900">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VISTA 1: FORMULARIO INTEGRAL CON FIRMAS EN PANTALLA Y SOLICITUD DIÉSEL */}
      {/* ===================================================================== */}
      {vista === 'nueva' && (
        <div className="space-y-6">
          {/* SECCIÓN 1: CAMIONETA Y DEPARTAMENTO */}
          <div className="bg-white rounded-3xl border border-zinc-200 p-6 shadow-sm space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-100 pb-4">
              <div>
                <h2 className="text-lg font-black text-zinc-900 flex items-center gap-2">
                  <Truck className="w-5 h-5 text-amber-500" />
                  1. Camioneta Designada y Departamento
                </h2>
                <p className="text-xs text-zinc-500">
                  Elige la unidad (ej. Camioneta 25 de RH) o agrégala en un segundo si aún no está en catálogo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddCamion(!showAddCamion)}
                className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-amber-400 text-xs font-black flex items-center gap-1.5 shrink-0"
              >
                <Plus className="w-4 h-4" /> Alta Rápida de Camioneta
              </button>
            </div>

            {showAddCamion && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Núm. Económico / Nombre</label>
                  <input
                    type="text"
                    value={nuevoCamionEco}
                    onChange={(e) => setNuevoCamionEco(e.target.value)}
                    placeholder="Ej. Eco 25 (Camioneta RH)"
                    className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Placas (Opcional)</label>
                  <input
                    type="text"
                    value={nuevoCamionPlacas}
                    onChange={(e) => setNuevoCamionPlacas(e.target.value)}
                    placeholder="Ej. FY-2501-B"
                    className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="button"
                  disabled={savingCamion}
                  onClick={handleQuickAddCamion}
                  className="bg-amber-500 hover:bg-amber-400 text-black font-black py-2.5 px-4 rounded-xl text-xs"
                >
                  {savingCamion ? 'Guardando...' : '✓ Guardar y Seleccionar'}
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
              <div className="md:col-span-2 relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={busquedaCamion}
                  onChange={(e) => setBusquedaCamion(e.target.value)}
                  placeholder="Buscar camioneta por número (ej. 25, ECO-02, Hilux) o placas..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-zinc-200 bg-zinc-50 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-black uppercase text-zinc-500 mb-1">
                  Departamento Responsable
                </label>
                <select
                  value={departamentoId}
                  onChange={(e) => {
                    setDepartamentoId(e.target.value)
                    const dep = departamentos.find((d) => d.id_departamento === e.target.value)
                    if (dep) setDepartamentoNombreManual(dep.departamento)
                  }}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm font-bold text-zinc-800"
                >
                  <option value="">Escribir / Otro...</option>
                  {departamentos.map((d) => (
                    <option key={d.id_departamento} value={d.id_departamento}>
                      {d.departamento}
                    </option>
                  ))}
                </select>
                {!departamentoId && (
                  <input
                    type="text"
                    value={departamentoNombreManual}
                    onChange={(e) => setDepartamentoNombreManual(e.target.value)}
                    placeholder="Ej. Recursos Humanos"
                    className="mt-2 w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs font-bold"
                  />
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {camionesFiltrados.map((cam) => {
                const selected = idCamion === cam.id_camion
                return (
                  <button
                    type="button"
                    key={cam.id_camion}
                    onClick={() => {
                      setIdCamion(cam.id_camion)
                      setCamionEcoManual('')
                    }}
                    className={`p-4 rounded-2xl border-2 text-left transition-all flex flex-col gap-1.5 ${
                      selected
                        ? 'border-amber-500 bg-amber-50 shadow-md shadow-amber-500/10'
                        : 'border-zinc-100 hover:border-amber-200 hover:bg-zinc-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Truck className={`w-6 h-6 ${selected ? 'text-amber-600' : 'text-zinc-400'}`} />
                      {selected && <CheckCircle2 className="w-4 h-4 text-amber-600" />}
                    </div>
                    <div className="font-black text-zinc-900 text-sm leading-tight">{cam.numero_economico}</div>
                    <div className="text-[11px] text-zinc-500 font-medium">{cam.placas || 'Sin Placas'}</div>
                  </button>
                )
              })}
            </div>

            <div className="pt-2 border-t border-zinc-100">
              <label className="block text-xs font-bold text-zinc-500 mb-1">
                ¿O escribir unidad manual? (Opcional si no la seleccionaste arriba)
              </label>
              <input
                type="text"
                value={camionEcoManual}
                onChange={(e) => {
                  setCamionEcoManual(e.target.value)
                  if (e.target.value.trim()) setIdCamion('')
                }}
                placeholder="Ej. Camioneta 25 de RH"
                className="w-full sm:w-96 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm font-bold"
              />
            </div>
          </div>

          {/* SECCIÓN 2: RUTA (BACIS - DURANGO), CHOFER Y PASAJEROS OPCIONALES */}
          <div className="bg-white rounded-3xl border border-zinc-200 p-6 shadow-sm space-y-5">
            <h2 className="text-lg font-black text-zinc-900 flex items-center gap-2 border-b border-zinc-100 pb-4">
              <MapPin className="w-5 h-5 text-amber-500" />
              2. Ruta (Durango ↔ Bacis), Chofer y Pasajeros
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => handleSelectRutaPreset('bacis_durango')}
                className={`p-3.5 rounded-2xl border-2 text-left transition-all ${
                  rutaPreset === 'bacis_durango'
                    ? 'border-rose-500 bg-rose-50 text-rose-900'
                    : 'border-zinc-200 hover:bg-zinc-50 text-zinc-600'
                }`}
              >
                <div className="font-black text-sm">🏔️ Unidad Bacis ➔ Durango</div>
                <div className="text-[11px] opacity-80 mt-0.5">Salida hacia Durango (avisa a RH y Dgo)</div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectRutaPreset('durango_bacis')}
                className={`p-3.5 rounded-2xl border-2 text-left transition-all ${
                  rutaPreset === 'durango_bacis'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                    : 'border-zinc-200 hover:bg-zinc-50 text-zinc-600'
                }`}
              >
                <div className="font-black text-sm">🏙️ Durango ➔ Unidad Bacis</div>
                <div className="text-[11px] opacity-80 mt-0.5">Entrada / retorno hacia la mina</div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectRutaPreset('otra')}
                className={`p-3.5 rounded-2xl border-2 text-left transition-all ${
                  rutaPreset === 'otra'
                    ? 'border-amber-500 bg-amber-50 text-amber-900'
                    : 'border-zinc-200 hover:bg-zinc-50 text-zinc-600'
                }`}
              >
                <div className="font-black text-sm">📍 Otra Ruta / Comisión</div>
                <div className="text-[11px] opacity-80 mt-0.5">Escribir origen y destino libre</div>
              </button>
            </div>

            {rutaPreset === 'otra' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-zinc-50 p-4 rounded-2xl border border-zinc-200">
                <div>
                  <label className="block text-xs font-bold text-zinc-600 mb-1">Origen</label>
                  <input
                    type="text"
                    value={origen}
                    onChange={(e) => setOrigen(e.target.value)}
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-600 mb-1">Destino</label>
                  <input
                    type="text"
                    value={destino}
                    onChange={(e) => setDestino(e.target.value)}
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm font-bold"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-black uppercase text-zinc-600 mb-2">Chofer Asignado</label>
                <select
                  value={choferSelect}
                  onChange={(e) => setChoferSelect(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm font-bold text-zinc-800"
                >
                  <option value="">Selecciona al conductor...</option>
                  <optgroup label="Choferes Oficiales">
                    {OFFICIAL_DRIVERS.map((drv) => (
                      <option key={drv} value={`OFF:${drv}`}>
                        🚌 {drv}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Empleados Activos">
                    {empleados.map((emp) => (
                      <option key={emp.id_empleado} value={emp.id_empleado}>
                        {emp.nombre} {emp.apellido_paterno || ''}
                      </option>
                    ))}
                  </optgroup>
                  <option value="__MANUAL__">✍️ Escribir nombre manualmente...</option>
                </select>
                {choferSelect === '__MANUAL__' && (
                  <input
                    type="text"
                    value={choferManual}
                    onChange={(e) => setChoferManual(e.target.value)}
                    placeholder="Nombre del conductor..."
                    className="mt-2 w-full rounded-xl border border-zinc-200 px-3.5 py-2 text-sm font-bold"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-black uppercase text-zinc-600 mb-2">Motivo del Viaje</label>
                <input
                  type="text"
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Ej. Comisión RH a Durango y carga de diésel"
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm font-bold text-zinc-800"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[
                    'Comisión RH a Durango',
                    'Autorización Diésel / Insumos',
                    'Traslado de Personal',
                    'Traslado Médico',
                  ].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMotivo(m)}
                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-amber-100 text-zinc-700"
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Pasajeros Opcionales */}
            <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div className="text-sm font-black text-zinc-800 flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-500" />
                  Pasajeros a Bordo ({pasajeros.length}) — <span className="text-xs font-semibold text-zinc-500">Opcional</span>
                </div>
                <span className="text-[11px] text-zinc-500">
                  Si solo viaja el chofer en la camioneta 25, puedes dejar esto vacío.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={depPasajero}
                  onChange={(e) => setDepPasajero(e.target.value)}
                  className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-bold"
                >
                  <option value="">1. Departamento del pasajero...</option>
                  {departamentos.map((d) => (
                    <option key={d.id_departamento} value={d.id_departamento}>
                      {d.departamento}
                    </option>
                  ))}
                </select>
                <select
                  value={empPasajero}
                  onChange={(e) => setEmpPasajero(e.target.value)}
                  disabled={!depPasajero}
                  className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-bold disabled:opacity-50"
                >
                  <option value="">2. Empleado...</option>
                  {empleados.map((e) => (
                    <option key={e.id_empleado} value={e.id_empleado}>
                      {e.nombre} {e.apellido_paterno || ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={addPasajero}
                  disabled={!depPasajero || !empPasajero}
                  className="bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl px-4 py-2 text-xs font-black disabled:opacity-40"
                >
                  + Subir Pasajero
                </button>
              </div>

              {pasajeros.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {pasajeros.map((p) => (
                    <div
                      key={p.id_empleado}
                      className="bg-white border border-zinc-200 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2"
                    >
                      <span>{p.nombre}</span>
                      <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md">
                        {p.departamento}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPasajeros(pasajeros.filter((x) => x.id_empleado !== p.id_empleado))}
                        className="text-rose-500 hover:text-rose-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* SECCIÓN 3: AUTORIZACIÓN DE DIÉSEL (DURANGO) Y AVISOS */}
          <div className="bg-white rounded-3xl border border-zinc-200 p-6 shadow-sm space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-100 pb-4">
              <div>
                <h2 className="text-lg font-black text-zinc-900 flex items-center gap-2">
                  <Fuel className="w-5 h-5 text-orange-500" />
                  3. Autorización de Diésel (Durango) y Avisos Automáticos
                </h2>
                <p className="text-xs text-zinc-500">
                  Avisa a Durango para que autoricen el diésel y avisa a RH en Unidad que la camioneta va de salida.
                </p>
              </div>

              <label className="flex items-center gap-2.5 bg-orange-50 border border-orange-200 px-4 py-2.5 rounded-2xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={requiereDiesel}
                  onChange={(e) => setRequiereDiesel(e.target.checked)}
                  className="rounded text-orange-600 focus:ring-orange-500"
                />
                <span className="text-xs font-black text-orange-950">⛽ Solicitar Vale de Diésel / Combustible</span>
              </label>
            </div>

            {requiereDiesel && (
              <div className="bg-orange-50/70 border border-orange-200 rounded-2xl p-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-black text-orange-950 mb-1">Tipo de Combustible</label>
                    <select
                      value={dieselTipo}
                      onChange={(e) => setDieselTipo(e.target.value as any)}
                      className="w-full rounded-xl border border-orange-200 bg-white px-3 py-2 text-sm font-bold"
                    >
                      <option value="Diésel">Diésel</option>
                      <option value="Gasolina Magna">Gasolina Magna</option>
                      <option value="Gasolina Premium">Gasolina Premium</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-black text-orange-950 mb-1">Cantidad / Litros</label>
                    <input
                      type="text"
                      value={dieselLitros}
                      onChange={(e) => setDieselLitros(e.target.value)}
                      placeholder="Ej. 60 Lts o Tanque Lleno"
                      className="w-full rounded-xl border border-orange-200 bg-white px-3 py-2 text-sm font-bold"
                    />
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {['40 Lts', '60 Lts', '80 Lts', '100 Lts', 'Tanque Lleno'].map((lt) => (
                        <button
                          key={lt}
                          type="button"
                          onClick={() => setDieselLitros(lt)}
                          className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${
                            dieselLitros === lt
                              ? 'bg-orange-500 text-white border-orange-500'
                              : 'bg-white text-orange-900 border-orange-200'
                          }`}
                        >
                          {lt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-black text-orange-950 mb-1">Estación / Lugar de Carga</label>
                    <input
                      type="text"
                      value={dieselEstacion}
                      onChange={(e) => setDieselEstacion(e.target.value)}
                      className="w-full rounded-xl border border-orange-200 bg-white px-3 py-2 text-sm font-bold"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-orange-200/70">
                  <button
                    type="button"
                    onClick={() => setAutorizarDieselAhora(false)}
                    className={`flex-1 p-3 rounded-xl border-2 text-left text-xs font-bold transition-all ${
                      !autorizarDieselAhora
                        ? 'border-orange-500 bg-white text-orange-950 shadow-xs'
                        : 'border-orange-200/60 text-orange-900/70'
                    }`}
                  >
                    ⏳ Solicitar que Oficina Durango autorice y firme al recibir aviso
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutorizarDieselAhora(true)}
                    className={`flex-1 p-3 rounded-xl border-2 text-left text-xs font-bold transition-all ${
                      autorizarDieselAhora
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-950 shadow-xs'
                        : 'border-orange-200/60 text-orange-900/70'
                    }`}
                  >
                    ✅ Firmar Autorización de Diésel aquí mismo ahora
                  </button>
                </div>
              </div>
            )}

            {/* Toggles de Avisos */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex items-center gap-2.5 p-3.5 rounded-2xl border border-zinc-200 bg-zinc-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={avisoRhUnidad}
                  onChange={(e) => setAvisoRhUnidad(e.target.checked)}
                  className="rounded text-amber-500"
                />
                <span className="text-xs font-bold text-zinc-800">📢 Avisar a RH en Unidad (Salida)</span>
              </label>

              <label className="flex items-center gap-2.5 p-3.5 rounded-2xl border border-zinc-200 bg-zinc-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={avisoDurango}
                  onChange={(e) => setAvisoDurango(e.target.checked)}
                  className="rounded text-amber-500"
                />
                <span className="text-xs font-bold text-zinc-800">🏙️ Avisar a Durango (Recepción / Diésel)</span>
              </label>

              <label className="flex items-center gap-2.5 p-3.5 rounded-2xl border border-zinc-200 bg-zinc-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={publicarEnMuro}
                  onChange={(e) => setPublicarEnMuro(e.target.checked)}
                  className="rounded text-amber-500"
                />
                <span className="text-xs font-bold text-zinc-800">💬 Publicar aviso en Muro Interno</span>
              </label>
            </div>
          </div>

          {/* SECCIÓN 4: FIRMAS DIGITALES EN PANTALLA (VISIBLE DIRECTAMENTE) */}
          <div className="bg-white rounded-3xl border-2 border-amber-400/70 p-6 shadow-md space-y-5">
            <div className="border-b border-zinc-100 pb-4">
              <h2 className="text-lg font-black text-zinc-900 flex items-center gap-2">
                <PenTool className="w-5 h-5 text-amber-500" />
                4. Firmas Digitales en Pantalla (Celular o Mouse)
              </h2>
              <p className="text-xs text-zinc-500">
                Dibuja con el dedo o el mouse dentro de los recuadros blancos. La firma se captura automáticamente al soltar.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Pad 1: Firma Autorización Salida Unidad / Depto */}
              <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-4 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-black uppercase text-zinc-800">
                    1. Firma Autoriza Salida (Unidad / Depto) *
                  </span>
                  {firmaUnidad ? (
                    <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-full">
                      ✓ CAPTURADA
                    </span>
                  ) : (
                    <span className="bg-amber-100 text-amber-800 text-[10px] font-black px-2 py-0.5 rounded-full">
                      OBLIGATORIA
                    </span>
                  )}
                </div>

                <input
                  type="text"
                  value={firmanteUnidadNombre}
                  onChange={(e) => setFirmanteUnidadNombre(e.target.value)}
                  placeholder="Nombre quien autoriza (ej. Jefe RH Unidad)"
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-bold"
                />

                <div className="border-2 border-dashed border-zinc-300 rounded-xl bg-white overflow-hidden h-40">
                  <SignatureCanvas
                    ref={sigUnidadRef}
                    clearOnResize={false}
                    penColor="#18181b"
                    onEnd={() => setFirmaUnidad(captureSigData(sigUnidadRef.current))}
                    canvasProps={{ className: 'w-full h-full cursor-crosshair touch-none' }}
                  />
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-[11px] text-zinc-500">Firma con el dedo o mouse aquí arriba</span>
                  <button
                    type="button"
                    onClick={() => {
                      sigUnidadRef.current?.clear()
                      setFirmaUnidad('')
                    }}
                    className="text-xs font-bold text-rose-600 hover:underline"
                  >
                    Limpiar firma
                  </button>
                </div>
              </div>

              {/* Pad 2: Firma Chofer */}
              <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-4 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-black uppercase text-zinc-800">
                    2. Firma del Chofer / Operador (Opcional aquí)
                  </span>
                  {firmaChofer && (
                    <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-full">
                      ✓ CAPTURADA
                    </span>
                  )}
                </div>

                <div className="text-xs text-zinc-500 bg-white border border-zinc-200 rounded-xl px-3 py-2 font-medium">
                  También puede firmar o confirmar salida desde su celular en la App de Viajes/Choferes.
                </div>

                <div className="border-2 border-dashed border-zinc-300 rounded-xl bg-white overflow-hidden h-40">
                  <SignatureCanvas
                    ref={sigChoferRef}
                    clearOnResize={false}
                    penColor="#18181b"
                    onEnd={() => setFirmaChofer(captureSigData(sigChoferRef.current))}
                    canvasProps={{ className: 'w-full h-full cursor-crosshair touch-none' }}
                  />
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-[11px] text-zinc-500">Firma de recibido del chofer</span>
                  <button
                    type="button"
                    onClick={() => {
                      sigChoferRef.current?.clear()
                      setFirmaChofer('')
                    }}
                    className="text-xs font-bold text-rose-600 hover:underline"
                  >
                    Limpiar firma
                  </button>
                </div>
              </div>

              {/* Pad 3: Firma Diésel Durango (si autoriza ahora) */}
              {requiereDiesel && autorizarDieselAhora && (
                <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 space-y-3 md:col-span-2">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-black uppercase text-orange-950">
                      3. Firma Autorización de Diésel ({dieselLitros})
                    </span>
                    {firmaDiesel && (
                      <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-full">
                        ✓ CAPTURADA
                      </span>
                    )}
                  </div>

                  <input
                    type="text"
                    value={dieselAutorizadoPor}
                    onChange={(e) => setDieselAutorizadoPor(e.target.value)}
                    placeholder="Nombre quien autoriza el vale de diésel"
                    className="w-full rounded-xl border border-orange-200 bg-white px-3 py-2 text-xs font-bold"
                  />

                  <div className="border-2 border-dashed border-orange-300 rounded-xl bg-white overflow-hidden h-36">
                    <SignatureCanvas
                      ref={sigDieselRef}
                      clearOnResize={false}
                      penColor="#18181b"
                      onEnd={() => setFirmaDiesel(captureSigData(sigDieselRef.current))}
                      canvasProps={{ className: 'w-full h-full cursor-crosshair touch-none' }}
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        sigDieselRef.current?.clear()
                        setFirmaDiesel('')
                      }}
                      className="text-xs font-bold text-rose-600 hover:underline"
                    >
                      Limpiar firma diésel
                    </button>
                  </div>
                </div>
              )}

              {/* Pads adicionales por departamentos de pasajeros */}
              {extraDeptosInvolucrados().map((d: any) => (
                <div key={d.id_departamento} className="bg-zinc-50 border border-zinc-200 rounded-2xl p-4 space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-black uppercase text-zinc-800">
                      Firma Adicional Depto: {d.departamento}
                    </span>
                    {firmasExtras[d.id_departamento] && (
                      <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-full">
                        ✓ CAPTURADA
                      </span>
                    )}
                  </div>
                  <div className="border-2 border-dashed border-zinc-300 rounded-xl bg-white overflow-hidden h-36">
                    <SignatureCanvas
                      ref={(ref) => {
                        sigExtrasRef.current[d.id_departamento] = ref
                      }}
                      clearOnResize={false}
                      penColor="#18181b"
                      onEnd={() => {
                        const val = captureSigData(sigExtrasRef.current[d.id_departamento] || null)
                        setFirmasExtras((prev) => ({ ...prev, [d.id_departamento]: val }))
                      }}
                      canvasProps={{ className: 'w-full h-full cursor-crosshair touch-none' }}
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        sigExtrasRef.current[d.id_departamento]?.clear()
                        setFirmasExtras((prev) => {
                          const copy = { ...prev }
                          delete copy[d.id_departamento]
                          return copy
                        })
                      }}
                      className="text-xs font-bold text-rose-600 hover:underline"
                    >
                      Limpiar
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-zinc-100 flex justify-end">
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSubmitSalida}
                className="w-full sm:w-auto bg-amber-500 hover:bg-amber-400 text-black font-black px-8 py-4 rounded-2xl text-sm shadow-xl shadow-amber-500/20 flex items-center justify-center gap-2 disabled:opacity-50 transition-all"
              >
                <Sparkles className="w-5 h-5" />
                {isSaving ? 'Generando Pase y Avisos...' : '🚀 Generar Pase, Avisar a RH/Durango y Crear Código'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VISTA 2: TABLERO EN VIVO DE SALIDAS, DIÉSEL DURANGO Y "QUÉ SHOW"      */}
      {/* ===================================================================== */}
      {vista === 'tablero' && (
        <div className="space-y-5">
          {/* Filtros */}
          <div className="bg-white rounded-2xl border border-zinc-200 p-4 flex flex-col md:flex-row gap-3 items-center justify-between">
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'todas', label: `Todas (${salidas.length})` },
                { id: 'activas', label: `En Ruta / Por Salir (${kpiEnRuta})` },
                { id: 'diesel_pendiente', label: `⛽ Pend. Diésel Durango (${kpiDieselPendiente})` },
                { id: 'completadas', label: `Completadas (${kpiCompletados})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFiltroTablero(f.id as any)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all ${
                    filtroTablero === f.id
                      ? 'bg-zinc-900 text-white'
                      : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={busquedaTablero}
                onChange={(e) => setBusquedaTablero(e.target.value)}
                placeholder="Buscar código, camioneta 25, chofer..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-zinc-200 bg-zinc-50 text-xs font-bold"
              />
            </div>
          </div>

          {loading ? (
            <div className="bg-white rounded-3xl p-12 text-center text-zinc-400 font-bold">
              Cargando tablero de salidas y autorizaciones...
            </div>
          ) : salidasFiltradas.length === 0 ? (
            <div className="bg-white rounded-3xl border-2 border-dashed border-zinc-200 p-12 text-center space-y-3">
              <Truck className="w-10 h-10 text-zinc-300 mx-auto" />
              <div className="font-black text-zinc-700">No hay salidas registradas con este filtro</div>
              <button
                type="button"
                onClick={() => setVista('nueva')}
                className="bg-amber-500 hover:bg-amber-400 text-black px-5 py-2.5 rounded-xl font-black text-xs"
              >
                + Registrar Nueva Salida con Firmas
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {salidasFiltradas.map((s) => (
                <div key={s.id_acceso} className="bg-white rounded-3xl border border-zinc-200 p-5 sm:p-6 shadow-sm space-y-4">
                  {/* Top Row */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-zinc-100 pb-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="bg-zinc-900 text-amber-400 font-mono font-black text-xs px-3 py-1 rounded-lg">
                          {s.codigo_acceso}
                        </span>
                        <span className="font-black text-lg text-zinc-900">
                          🛻 {s.meta.camion_eco}
                        </span>
                        <span className="bg-amber-100 text-amber-900 text-xs font-black px-2.5 py-0.5 rounded-lg">
                          {s.meta.departamento_nombre}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-600 flex flex-wrap items-center gap-2">
                        <span className="font-bold text-zinc-900">
                          🛣️ {s.meta.origen} ➔ {s.meta.destino}
                        </span>
                        <span>•</span>
                        <span>👤 Chofer: <strong>{s.meta.chofer_nombre}</strong></span>
                        <span>•</span>
                        <span>🕒 {new Date(s.creado_el).toLocaleString('es-MX')}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {s.meta.requiere_diesel && (
                        <span
                          className={`px-3 py-1.5 rounded-xl text-xs font-black border ${
                            s.meta.diesel_autorizado
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-orange-50 text-orange-800 border-orange-300 animate-pulse'
                          }`}
                        >
                          {s.meta.diesel_autorizado
                            ? `⛽ Diésel Autorizado (${s.meta.diesel_litros}) • ${s.meta.diesel_folio || ''}`
                            : `⏳ Pendiente Diésel Durango (${s.meta.diesel_litros})`}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 4-Step Visual Progress */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                      <div className="text-[10px] font-black text-emerald-700 uppercase">1. Salida Unidad</div>
                      <div className="font-bold text-emerald-950 truncate">
                        ✅ Firmada ({s.meta.firmante_unidad_nombre || 'RH/Jefe'})
                      </div>
                    </div>

                    <div
                      className={`p-2.5 rounded-xl border ${
                        !s.meta.requiere_diesel
                          ? 'bg-zinc-50 border-zinc-200'
                          : s.meta.diesel_autorizado
                          ? 'bg-emerald-50 border-emerald-200'
                          : 'bg-orange-50 border-orange-200'
                      }`}
                    >
                      <div className="text-[10px] font-black uppercase text-zinc-600">2. Diésel Durango</div>
                      <div className="font-bold text-zinc-900 truncate">
                        {!s.meta.requiere_diesel
                          ? 'No solicitado'
                          : s.meta.diesel_autorizado
                          ? `✅ ${s.meta.diesel_folio || 'Autorizado'}`
                          : '⏳ Esperando firma Dgo'}
                      </div>
                    </div>

                    <div
                      className={`p-2.5 rounded-xl border ${
                        s.meta.hora_salida_confirmada
                          ? 'bg-blue-50 border-blue-200'
                          : 'bg-zinc-50 border-zinc-200'
                      }`}
                    >
                      <div className="text-[10px] font-black uppercase text-zinc-600">3. App Chofer</div>
                      <div className="font-bold text-zinc-900 truncate">
                        {s.meta.hora_salida_confirmada
                          ? `🚀 Salió ${s.meta.hora_salida_confirmada}`
                          : `⏳ ${s.meta.estado_ruta}`}
                      </div>
                    </div>

                    <div
                      className={`p-2.5 rounded-xl border ${
                        s.estatus === 'Completado'
                          ? 'bg-emerald-50 border-emerald-200'
                          : 'bg-zinc-50 border-zinc-200'
                      }`}
                    >
                      <div className="text-[10px] font-black uppercase text-zinc-600">4. Llegada</div>
                      <div className="font-bold text-zinc-900 truncate">
                        {s.meta.hora_llegada_confirmada
                          ? `🏁 Llegó ${s.meta.hora_llegada_confirmada}`
                          : 'En curso'}
                      </div>
                    </div>
                  </div>

                  {/* Driver "Qué show" Box + Signatures thumbnails */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <div className="lg:col-span-2 bg-zinc-50 border border-zinc-200 rounded-2xl p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-black text-zinc-700">
                        <span className="flex items-center gap-1.5">
                          <MessageSquare className="w-4 h-4 text-amber-500" />
                          Reporte en Vivo del Chofer (&ldquo;¿Qué show?&rdquo;)
                        </span>
                        {s.meta.ultimo_show_hora && (
                          <span className="text-[10px] font-medium text-zinc-500 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {new Date(s.meta.ultimo_show_hora).toLocaleTimeString('es-MX', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-bold text-zinc-900">
                        {s.meta.ultimo_show_chofer || 'Aún sin reporte en camino del chofer.'}
                      </div>
                      {s.meta.motivo && (
                        <div className="text-[11px] text-zinc-500">
                          <strong>Motivo:</strong> {s.meta.motivo}
                        </div>
                      )}
                    </div>

                    {/* Mini Firmas */}
                    <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-3 flex items-center justify-around gap-2">
                      <div className="text-center">
                        <div className="text-[10px] font-bold text-zinc-500 mb-1">Firma Unidad</div>
                        {s.meta.firma_unidad_base64 ? (
                          <img src={s.meta.firma_unidad_base64} alt="Firma Unidad" className="h-10 mx-auto object-contain bg-white rounded border px-1" />
                        ) : (
                          <span className="text-[10px] text-zinc-400">N/A</span>
                        )}
                      </div>
                      <div className="text-center">
                        <div className="text-[10px] font-bold text-zinc-500 mb-1">Firma Chofer</div>
                        {s.meta.firma_chofer_base64 ? (
                          <img src={s.meta.firma_chofer_base64} alt="Firma Chofer" className="h-10 mx-auto object-contain bg-white rounded border px-1" />
                        ) : (
                          <span className="text-[10px] text-zinc-400">Pendiente</span>
                        )}
                      </div>
                      {s.meta.requiere_diesel && (
                        <div className="text-center">
                          <div className="text-[10px] font-bold text-zinc-500 mb-1">Vo.Bo. Diésel</div>
                          {s.meta.firma_diesel_base64 ? (
                            <img src={s.meta.firma_diesel_base64} alt="Firma Diésel" className="h-10 mx-auto object-contain bg-white rounded border px-1" />
                          ) : (
                            <span className="text-[10px] text-orange-600 font-bold">Pendiente</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-zinc-100">
                    {s.meta.requiere_diesel && !s.meta.diesel_autorizado && (
                      <button
                        type="button"
                        onClick={() => openAutorizarDieselModal(s)}
                        className="px-4 py-2 bg-orange-500 hover:bg-orange-400 text-black font-black text-xs rounded-xl flex items-center gap-1.5 shadow-sm"
                      >
                        <Fuel className="w-4 h-4" /> ⛽ Autorizar y Firmar Diésel (Durango)
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setShowModalSalida(s)
                        setShowModalTexto('')
                      }}
                      className="px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white font-bold text-xs rounded-xl flex items-center gap-1.5"
                    >
                      <Navigation className="w-3.5 h-3.5 text-amber-400" /> Actualizar Estado / Qué Show
                    </button>

                    <button
                      type="button"
                      onClick={() => generarPDFSalidaCamioneta(s)}
                      className="px-3.5 py-2 bg-white border border-zinc-200 hover:bg-zinc-50 text-zinc-800 font-bold text-xs rounded-xl flex items-center gap-1.5"
                    >
                      <FileDown className="w-3.5 h-3.5" /> PDF con Firmas
                    </button>

                    <a
                      href={buildWhatsAppDurangoUrl(s)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center gap-1.5"
                    >
                      <Bell className="w-3.5 h-3.5" /> WhatsApp Durango
                    </a>

                    <a
                      href={buildWhatsAppRHUnidadUrl(s)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" /> WhatsApp RH Unidad
                    </a>

                    <button
                      type="button"
                      onClick={() => handleSimularCorreo(s)}
                      className="px-3.5 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-bold text-xs rounded-xl flex items-center gap-1.5"
                    >
                      <Mail className="w-3.5 h-3.5" /> Simular Correo
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: CONFIRMACIÓN DE SALIDA CREADA                                  */}
      {/* ===================================================================== */}
      {salidaCreadaModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl space-y-5 text-center relative">
            <button
              type="button"
              onClick={() => setSalidaCreadaModal(null)}
              className="absolute right-4 top-4 text-zinc-400 hover:text-zinc-700"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mx-auto">
              <ShieldCheck className="w-9 h-9 text-emerald-600" />
            </div>

            <div>
              <h3 className="text-2xl font-black text-zinc-900">¡Salida Autorizada!</h3>
              <p className="text-xs text-zinc-500 mt-1">
                {salidaCreadaModal.meta.camion_eco} ({salidaCreadaModal.meta.departamento_nombre}) • {salidaCreadaModal.meta.origen} ➔ {salidaCreadaModal.meta.destino}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-zinc-900 text-white p-4 rounded-2xl">
                <div className="text-[10px] font-bold uppercase text-zinc-400">Código Caseta</div>
                <div className="text-2xl font-black font-mono text-amber-400 tracking-wider">
                  {salidaCreadaModal.codigo_acceso}
                </div>
              </div>
              {salidaCreadaModal.meta.requiere_diesel && (
                <div className="bg-orange-50 border border-orange-200 p-4 rounded-2xl">
                  <div className="text-[10px] font-bold uppercase text-orange-700">Folio Vale Diésel</div>
                  <div className="text-2xl font-black font-mono text-orange-900 tracking-wider">
                    {salidaCreadaModal.meta.diesel_folio}
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => generarPDFSalidaCamioneta(salidaCreadaModal)}
                className="px-4 py-3 bg-zinc-900 hover:bg-zinc-800 text-white font-black text-xs rounded-xl flex items-center justify-center gap-2"
              >
                <FileDown className="w-4 h-4 text-amber-400" /> Descargar PDF con Firmas
              </button>

              <button
                type="button"
                onClick={() => handleSimularCorreo(salidaCreadaModal)}
                className="px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs rounded-xl flex items-center justify-center gap-2"
              >
                <Mail className="w-4 h-4" /> Simular Envío Correo
              </button>

              <a
                href={buildWhatsAppDurangoUrl(salidaCreadaModal)}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs rounded-xl flex items-center justify-center gap-2"
              >
                <Bell className="w-4 h-4" /> Avisar WhatsApp Durango
              </a>

              <a
                href={buildWhatsAppRHUnidadUrl(salidaCreadaModal)}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-3 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs rounded-xl flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" /> Avisar WhatsApp RH Unidad
              </a>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: AUTORIZAR Y FIRMAR DIÉSEL DESDE DURANGO                        */}
      {/* ===================================================================== */}
      {dieselModalSalida && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-zinc-100 pb-3">
              <h3 className="text-lg font-black text-zinc-900 flex items-center gap-2">
                <Fuel className="w-5 h-5 text-orange-500" />
                Autorizar Diésel en Durango
              </h3>
              <button onClick={() => setDieselModalSalida(null)} className="text-zinc-400 hover:text-zinc-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-orange-50 border border-orange-200 rounded-2xl p-3 text-xs space-y-1">
              <div className="font-black text-orange-950">
                🛻 {dieselModalSalida.meta.camion_eco} ({dieselModalSalida.meta.departamento_nombre})
              </div>
              <div className="text-orange-900">
                Chofer: <strong>{dieselModalSalida.meta.chofer_nombre}</strong> • Folio:{' '}
                <strong>{dieselModalSalida.meta.diesel_folio}</strong>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">Autoriza (Durango)</label>
                <input
                  type="text"
                  value={dieselModalFirmante}
                  onChange={(e) => setDieselModalFirmante(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">Litros Autorizados</label>
                <input
                  type="text"
                  value={dieselModalLitros}
                  onChange={(e) => setDieselModalLitros(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs font-bold"
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="text-xs font-black text-zinc-700">Firma Vo.Bo. Diésel *</label>
                <button
                  type="button"
                  onClick={() => {
                    sigModalDieselRef.current?.clear()
                    setDieselModalFirma('')
                  }}
                  className="text-xs font-bold text-rose-600"
                >
                  Limpiar
                </button>
              </div>
              <div className="border-2 border-dashed border-orange-300 rounded-xl bg-zinc-50 h-40 overflow-hidden">
                <SignatureCanvas
                  ref={sigModalDieselRef}
                  clearOnResize={false}
                  penColor="#18181b"
                  onEnd={() => setDieselModalFirma(captureSigData(sigModalDieselRef.current))}
                  canvasProps={{ className: 'w-full h-full cursor-crosshair touch-none' }}
                />
              </div>
            </div>

            <button
              type="button"
              disabled={savingModalDiesel}
              onClick={handleGuardarAutorizacionDiesel}
              className="w-full bg-orange-500 hover:bg-orange-400 text-black font-black py-3 rounded-xl text-sm shadow-md"
            >
              {savingModalDiesel ? 'Guardando Autorización...' : '✅ Firmar y Liberar Vale de Diésel'}
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: ACTUALIZAR ESTADO / QUÉ SHOW                                   */}
      {/* ===================================================================== */}
      {showModalSalida && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-zinc-100 pb-3">
              <h3 className="text-lg font-black text-zinc-900">
                Estado en Ruta — {showModalSalida.meta.camion_eco}
              </h3>
              <button onClick={() => setShowModalSalida(null)} className="text-zinc-400 hover:text-zinc-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                disabled={savingModalShow}
                onClick={() => handleActualizarEstadoRapido(showModalSalida, 'SALIDA')}
                className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs rounded-xl"
              >
                🚀 Confirmar que ya salió de {showModalSalida.meta.origen}
              </button>
              <button
                type="button"
                disabled={savingModalShow}
                onClick={() => handleActualizarEstadoRapido(showModalSalida, 'CARGA_DIESEL')}
                className="w-full py-3 px-4 bg-orange-500 hover:bg-orange-400 text-black font-black text-xs rounded-xl"
              >
                ⛽ Reportar carga de Diésel
              </button>
              <button
                type="button"
                disabled={savingModalShow}
                onClick={() => handleActualizarEstadoRapido(showModalSalida, 'LLEGADA')}
                className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs rounded-xl"
              >
                🏁 Confirmar llegada a {showModalSalida.meta.destino}
              </button>
            </div>

            <div className="pt-3 border-t border-zinc-100 space-y-2">
              <label className="block text-xs font-black text-zinc-700">
                O escribir novedad (&ldquo;¿Qué show?&rdquo;)
              </label>
              <textarea
                rows={2}
                value={showModalTexto}
                onChange={(e) => setShowModalTexto(e.target.value)}
                placeholder="Ej. Ya va en camino la 25 de RH rumbo a Durango por diésel..."
                className="w-full rounded-xl border border-zinc-200 p-3 text-xs font-medium"
              />
              <button
                type="button"
                disabled={savingModalShow || !showModalTexto.trim()}
                onClick={() => handleActualizarEstadoRapido(showModalSalida, 'QUE_SHOW', showModalTexto)}
                className="w-full py-2.5 bg-zinc-900 text-white font-black text-xs rounded-xl disabled:opacity-40"
              >
                📡 Guardar Reporte en Vivo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
