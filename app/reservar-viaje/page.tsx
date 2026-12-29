'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import dynamic from 'next/dynamic'
import { supabase } from '@/utils/supabase/client'
import BacitaNpcWidget from '@/components/viajes/BacitaNpcWidget'
import {
  MuroTipo,
  TEMAS_CHAT,
  TemaChatId,
  ViajeUsuarioPublico,
  formatFechaCorta,
  formatHoraCorta,
  muroFromVehiculo,
  normalizePhone,
} from '@/utils/viajesPortal'
import {
  Bus,
  Plane,
  Car,
  Calendar,
  Clock,
  MessageSquare,
  Send,
  Ticket,
  Palette,
  LogOut,
  Pin,
  CheckCircle2,
  XCircle,
  Lock,
  UserPlus,
  LogIn,
  Bell,
  Printer,
  Truck,
  ArrowLeft,
  ArrowRight,
  Search,
  Sparkles,
  FileText,
  Armchair,
  ShieldCheck,
  X,
} from 'lucide-react'

const ChoferSalidasDurangoWidget = dynamic(
  () => import('@/app/(dashboard)/logistica/choferes/ChoferSalidasDurangoWidget'),
  {
    ssr: false,
    loading: () => <div className="p-8 text-center text-xs text-amber-400 font-bold">Cargando panel de choferes Durango-Bacis...</div>,
  }
)

const STORAGE_USER_KEY = 'bacis_viajes_user_v1'

export default function ReservarViajePortal() {
  // Auth / Session
  const [user, setUser] = useState<ViajeUsuarioPublico | null>(null)
  const [authView, setAuthView] = useState<'login' | 'register' | 'driver' | 'quick_folio'>('login')
  const [authLoading, setAuthLoading] = useState(false)
  const [authError, setAuthError] = useState('')
  const [authSuccess, setAuthSuccess] = useState('')

  // Login / Register forms
  const [loginForm, setLoginForm] = useState({ telefono: '', pin: '' })
  const [regForm, setRegForm] = useState({
    nombre_completo: '',
    departamento: '',
    telefono: '',
    email: '',
    genero: 'Femenino',
    notas_asiento: '',
    pin: '',
  })

  // Main navigation
  const [mainTab, setMainTab] = useState<'muros' | 'reservar' | 'boletos' | 'privados'>('muros')
  const [muroActivo, setMuroActivo] = useState<MuroTipo>('Autobús')
  const [showThemePicker, setShowThemePicker] = useState(false)

  // Live portal data
  const [viajes, setViajes] = useState<any[]>([])
  const [ocupadosMap, setOcupadosMap] = useState<Record<string, number>>({})
  const [posts, setPosts] = useState<any[]>([])
  const [chats, setChats] = useState<any[]>([])
  const [accesosEspeciales, setAccesosEspeciales] = useState<any[]>([])
  const [invitaciones, setInvitaciones] = useState<any[]>([])
  const [misSolicitudes, setMisSolicitudes] = useState<any[]>([])

  // Active temporary chat modal/drawer
  const [activeChat, setActiveChat] = useState<any | null>(null)
  const [chatMsgs, setChatMsgs] = useState<any[]>([])
  const [newChatMsg, setNewChatMsg] = useState('')
  const chatEndRef = useRef<HTMLDivElement>(null)

  // Private invitation thread
  const [activeInvite, setActiveInvite] = useState<any | null>(null)
  const [inviteMsgs, setInviteMsgs] = useState<any[]>([])
  const [newInviteMsg, setNewInviteMsg] = useState('')

  // Reservation / Own travel forms
  const [reserveSubMode, setReserveSubMode] = useState<'solicitud' | 'cuenta_propia'>('solicitud')
  const [reqTipo, setReqTipo] = useState<MuroTipo>('Autobús')
  const [reqFecha, setReqFecha] = useState(new Date().toISOString().split('T')[0])
  const [reqNota, setReqNota] = useState('')
  const [reqStatus, setReqStatus] = useState<{ ok?: boolean; msg: string } | null>(null)
  const [reqSaving, setReqSaving] = useState(false)

  // Quick pass query (for non-logged or manual folio check)
  const [quickQuery, setQuickQuery] = useState({ telefono: '', clave: '' })
  const [passToPrint, setPassToPrint] = useState<any | null>(null)

  const theme: (typeof TEMAS_CHAT)[TemaChatId] =
    TEMAS_CHAT[(user?.tema_chat as TemaChatId) || 'bacis-oscuro'] || TEMAS_CHAT['bacis-oscuro']

  // Restore saved session on mount & revalidate with backend
  useEffect(() => {
    const raw = localStorage.getItem(STORAGE_USER_KEY)
    if (!raw) return
    try {
      const saved = JSON.parse(raw) as ViajeUsuarioPublico
      if (!saved?.id_usuario) return
      fetch('/api/viajes-portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'refresh', id_usuario: saved.id_usuario }),
      })
        .then((r) => r.json())
        .then((data) => {
          if (data?.ok && data.user) {
            setUser(data.user)
            localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(data.user))
          } else {
            localStorage.removeItem(STORAGE_USER_KEY)
          }
        })
        .catch(() => setUser(saved))
    } catch {
      localStorage.removeItem(STORAGE_USER_KEY)
    }
  }, [])

  const loadPortalData = async (currentUser: ViajeUsuarioPublico) => {
    const today = new Date().toISOString().split('T')[0]
    const [vRes, aRes, pRes, cRes, accRes, invRes, sRes] = await Promise.all([
      supabase
        .from('transporte_personal_viajes')
        .select('*')
        .gte('fecha', today)
        .neq('estado', 'Cancelado')
        .order('fecha', { ascending: true })
        .order('hora', { ascending: true }),
      supabase.from('transporte_personal_asientos').select('id_viaje'),
      supabase.from('viajes_muro_publicaciones').select('*').order('fijado', { ascending: false }).order('creado_el', { ascending: false }),
      supabase.from('viajes_chats_temporales').select('*').order('creado_el', { ascending: false }),
      supabase.from('viajes_accesos_especiales').select('*').eq('id_usuario', currentUser.id_usuario).eq('estatus', 'Activo'),
      supabase.from('viajes_invitaciones_privadas').select('*').eq('id_usuario', currentUser.id_usuario).order('creado_el', { ascending: false }),
      supabase
        .from('transporte_personal_solicitudes')
        .select('*, viajes:transporte_personal_viajes(id_viaje, nombre_ruta, fecha, hora, tipo_vehiculo)')
        .eq('celular_whatsapp', currentUser.telefono)
        .order('creado_el', { ascending: false }),
    ])

    const occ: Record<string, number> = {}
    for (const row of aRes.data || []) {
      occ[row.id_viaje] = (occ[row.id_viaje] || 0) + 1
    }

    setViajes(vRes.data || [])
    setOcupadosMap(occ)
    setPosts(pRes.data || [])
    setChats(cRes.data || [])
    setAccesosEspeciales(accRes.data || [])
    setInvitaciones(invRes.data || [])
    setMisSolicitudes(sRes.data || [])
  }

  useEffect(() => {
    if (!user) return
    loadPortalData(user)

    const channel = supabase
      .channel(`viajes-portal-${user.id_usuario}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'viajes_muro_publicaciones' }, () => loadPortalData(user))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'viajes_chats_temporales' }, () => loadPortalData(user))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'viajes_accesos_especiales' }, () => loadPortalData(user))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'viajes_invitaciones_privadas' }, () => loadPortalData(user))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'transporte_personal_viajes' }, () => loadPortalData(user))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'transporte_personal_solicitudes' }, () => loadPortalData(user))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'viajes_chat_mensajes' }, (payload) => {
        if (activeChat && payload.new.id_chat === activeChat.id_chat) {
          fetchChatMsgs(activeChat.id_chat)
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'viajes_invitaciones_mensajes' }, (payload) => {
        if (activeInvite && payload.new.id_invitacion === activeInvite.id_invitacion) {
          fetchInviteMsgs(activeInvite.id_invitacion)
        }
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id_usuario, activeChat?.id_chat, activeInvite?.id_invitacion])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMsgs])

  const fetchChatMsgs = async (idChat: string) => {
    const { data } = await supabase
      .from('viajes_chat_mensajes')
      .select('*')
      .eq('id_chat', idChat)
      .order('creado_el', { ascending: true })
    setChatMsgs(data || [])
  }

  const fetchInviteMsgs = async (idInv: string) => {
    const { data } = await supabase
      .from('viajes_invitaciones_mensajes')
      .select('*')
      .eq('id_invitacion', idInv)
      .order('creado_el', { ascending: true })
    setInviteMsgs(data || [])
  }

  // Auth actions
  const parseApiResponse = async (res: Response) => {
    const contentType = res.headers.get('content-type') || ''
    if (contentType.includes('application/json')) {
      return await res.json()
    }
    const text = await res.text()
    if (text.trim().startsWith('<')) {
      return {
        error: `El servidor respondió una página HTML (HTTP ${res.status}). Verifica que los cambios estén desplegados y que la ruta sea pública.`,
      }
    }
    return { error: text || `Error HTTP ${res.status}` }
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthLoading(true)
    setAuthError('')
    try {
      const res = await fetch('/api/viajes-portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', ...loginForm }),
      })
      const data = await parseApiResponse(res)
      if (!res.ok || data.error) {
        setAuthError(data.error || 'No se pudo iniciar sesión.')
        return
      }
      setUser(data.user)
      localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(data.user))
      localStorage.setItem('rh_viaje_celular', data.user.telefono)
    } catch (err: any) {
      setAuthError(`Error de conexión: ${err?.message || 'intenta nuevamente.'}`)
    } finally {
      setAuthLoading(false)
    }
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthLoading(true)
    setAuthError('')
    setAuthSuccess('')
    try {
      const res = await fetch('/api/viajes-portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'register', ...regForm }),
      })
      const data = await parseApiResponse(res)
      if (!res.ok || data.error) {
        setAuthError(data.error || 'No se pudo crear el perfil.')
        return
      }
      setAuthSuccess(data.message || 'Perfil registrado. Espera autorización del administrador.')
      setRegForm({ nombre_completo: '', departamento: '', telefono: '', email: '', genero: 'Femenino', notas_asiento: '', pin: '' })
    } catch (err: any) {
      setAuthError(`Error de conexión: ${err?.message || 'intenta nuevamente.'}`)
    } finally {
      setAuthLoading(false)
    }
  }

  const handleLogout = () => {
    localStorage.removeItem(STORAGE_USER_KEY)
    setUser(null)
    setActiveChat(null)
    setActiveInvite(null)
    setPassToPrint(null)
  }

  const handleChangeTheme = async (temaId: TemaChatId) => {
    if (!user) return
    const updated = { ...user, tema_chat: temaId }
    setUser(updated)
    localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(updated))
    setShowThemePicker(false)
    await fetch('/api/viajes-portal/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update_theme', id_usuario: user.id_usuario, tema_chat: temaId }),
    }).catch(() => {})
  }

  // Send message inside temporary trip chat
  const handleSendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || !activeChat || !newChatMsg.trim()) return
    const { error } = await supabase.from('viajes_chat_mensajes').insert([
      {
        id_chat: activeChat.id_chat,
        autor_id: user.id_usuario,
        autor_nombre: `${user.nombre_completo} (${user.departamento})`,
        es_admin: false,
        mensaje: newChatMsg.trim(),
      },
    ])
    if (!error) {
      setNewChatMsg('')
      fetchChatMsgs(activeChat.id_chat)
    }
  }

  // Respond to private avioneta invitation
  const handleRespondInvite = async (inv: any, decision: 'Aceptada' | 'Rechazada') => {
    if (!user) return
    await supabase
      .from('viajes_invitaciones_privadas')
      .update({ estatus: decision, respondido_el: new Date().toISOString() })
      .eq('id_invitacion', inv.id_invitacion)

    await supabase.from('viajes_invitaciones_mensajes').insert([
      {
        id_invitacion: inv.id_invitacion,
        autor_nombre: user.nombre_completo,
        es_admin: false,
        mensaje:
          decision === 'Aceptada'
            ? '✅ SÍ tomo el lugar en la avioneta. ¡Gracias!'
            : '❌ Por esta ocasión no puedo tomar el lugar. ¡Gracias por avisar!',
      },
    ])

    if (decision === 'Aceptada' && inv.id_viaje) {
      // Ensure 1-trip special access is active
      await supabase.from('viajes_accesos_especiales').upsert(
        [
          {
            id_usuario: user.id_usuario,
            id_viaje: inv.id_viaje,
            otorgado_por: 'Confirmación de invitación',
            nota: 'Aceptó lugar temporal en avioneta',
            estatus: 'Activo',
          },
        ],
        { onConflict: 'id_usuario,id_viaje' }
      )
    }

    loadPortalData(user)
    if (activeInvite?.id_invitacion === inv.id_invitacion) {
      setActiveInvite({ ...inv, estatus: decision })
      fetchInviteMsgs(inv.id_invitacion)
    }
  }

  const handleSendInviteChatMsg = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || !activeInvite || !newInviteMsg.trim()) return
    await supabase.from('viajes_invitaciones_mensajes').insert([
      {
        id_invitacion: activeInvite.id_invitacion,
        autor_nombre: user.nombre_completo,
        es_admin: false,
        mensaje: newInviteMsg.trim(),
      },
    ])
    setNewInviteMsg('')
    fetchInviteMsgs(activeInvite.id_invitacion)
  }

  // Create reservation request from profile
  const handleCreateReservation = async (e: React.FormEvent, tripOverride?: any) => {
    e.preventDefault()
    if (!user) return
    setReqSaving(true)
    setReqStatus(null)
    try {
      const targetTipo = tripOverride ? tripOverride.tipo_vehiculo : reqTipo
      const targetFecha = tripOverride ? tripOverride.fecha : reqFecha

      if (reserveSubMode === 'cuenta_propia' && !tripOverride) {
        const { error } = await supabase.from('transporte_personal_solicitudes').insert([
          {
            nombre_completo: user.nombre_completo,
            departamento: user.departamento,
            celular_whatsapp: user.telefono,
            tipo_vehiculo: 'Particular',
            estatus: 'Por cuenta propia',
            fecha_sugerida: targetFecha,
            id_usuario: user.id_usuario,
            observaciones: reqNota.trim() || null,
          },
        ])
        if (error) throw error
        setReqStatus({ ok: true, msg: '✅ Aviso registrado: viajarás por tu cuenta.' })
        setReqNota('')
        loadPortalData(user)
        return
      }

      // Check matching scheduled trips
      const matches = viajes.filter(
        (v) => v.fecha === targetFecha && muroFromVehiculo(v.tipo_vehiculo) === muroFromVehiculo(targetTipo)
      )
      if (matches.length === 0) {
        setReqStatus({
          ok: false,
          msg: `No hay salidas de ${targetTipo} programadas para el ${formatFechaCorta(targetFecha)}. Revisa el calendario en los muros.`,
        })
        return
      }

      const { data: inserted, error } = await supabase
        .from('transporte_personal_solicitudes')
        .insert([
          {
            nombre_completo: user.nombre_completo,
            departamento: user.departamento,
            celular_whatsapp: user.telefono,
            tipo_vehiculo: targetTipo,
            fecha_sugerida: targetFecha,
            estatus: 'Pendiente',
          },
        ])
        .select('id_solicitud')
        .single()

      if (error) throw error
      // Try attaching optional fields cleanly if migration already ran
      if (inserted?.id_solicitud) {
        await supabase
          .from('transporte_personal_solicitudes')
          .update({
            id_usuario: user.id_usuario,
            observaciones: reqNota.trim() || null,
            pase_temporal_avioneta:
              muroFromVehiculo(targetTipo) === 'Avioneta' && user.tipo_acceso !== 'Avioneta',
          })
          .eq('id_solicitud', inserted.id_solicitud)
          .then(() => {})
      }

      setReqStatus({
        ok: true,
        msg: `✅ Solicitud enviada (${targetTipo} — ${formatFechaCorta(targetFecha)}). Te confirmaremos tu asiento y boleto aquí mismo y por WhatsApp.`,
      })
      setReqNota('')
      loadPortalData(user)
    } catch (err: any) {
      setReqStatus({ ok: false, msg: err.message || 'Error al registrar solicitud.' })
    } finally {
      setReqSaving(false)
    }
  }

  // Cancel booking
  const handleCancelBooking = async (sol: any) => {
    if (!confirm('¿Seguro que deseas cancelar esta reservación? Tu asiento se liberará.')) return
    if (sol.id_viaje && sol.numero_asiento) {
      await supabase
        .from('transporte_personal_asientos')
        .delete()
        .eq('id_viaje', sol.id_viaje)
        .eq('numero_asiento', sol.numero_asiento)
    }
    await supabase
      .from('transporte_personal_solicitudes')
      .update({
        estatus: 'Cancelado',
        clave_confirmacion: null,
        id_viaje: null,
        numero_asiento: null,
        chofer_nombre: null,
      })
      .eq('id_solicitud', sol.id_solicitud)

    setPassToPrint(null)
    if (user) loadPortalData(user)
  }

  // Quick manual folio lookup (non-logged)
  const handleQuickFolioSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthLoading(true)
    setAuthError('')
    try {
      const cleanPhone = normalizePhone(quickQuery.telefono)
      const { data, error } = await supabase
        .from('transporte_personal_solicitudes')
        .select('*, viajes:transporte_personal_viajes(nombre_ruta, fecha, hora, tipo_vehiculo)')
        .eq('celular_whatsapp', cleanPhone)
        .eq('clave_confirmacion', quickQuery.clave.trim())
        .maybeSingle()

      if (error || !data || !data.viajes) {
        setAuthError('No encontramos un boleto asignado con ese teléfono y clave.')
        return
      }
      setPassToPrint(data)
    } finally {
      setAuthLoading(false)
    }
  }

  // Permission helpers
  const specialFlightIds = useMemo(
    () => new Set(accesosEspeciales.map((a) => a.id_viaje)),
    [accesosEspeciales]
  )
  const canSeeAvionetaWall = user?.tipo_acceso === 'Avioneta'
  const allowedWalls: MuroTipo[] = canSeeAvionetaWall
    ? ['Autobús', 'Avioneta', 'Camioneta']
    : ['Autobús', 'Camioneta']

  const specialAvionetaTrips = useMemo(() => {
    if (!user || canSeeAvionetaWall) return []
    return viajes.filter((v) => muroFromVehiculo(v.tipo_vehiculo) === 'Avioneta' && specialFlightIds.has(v.id_viaje))
  }, [viajes, specialFlightIds, canSeeAvionetaWall, user])

  const pendingInvitesCount = invitaciones.filter((i) => i.estatus === 'Pendiente').length

  const wallViajes = viajes.filter((v) => muroFromVehiculo(v.tipo_vehiculo) === muroActivo)
  const wallPosts = posts.filter((p) => p.muro === muroActivo)
  const chatByViaje = useMemo(() => new Map(chats.map((c) => [c.id_viaje, c])), [chats])
  const viajeById = useMemo(() => new Map(viajes.map((v) => [v.id_viaje, v])), [viajes])
  const myTicketByViaje = useMemo(() => {
    const m = new Map<string, any>()
    for (const s of misSolicitudes) {
      if (s.estatus === 'Asignado' && s.id_viaje) m.set(s.id_viaje, s)
    }
    return m
  }, [misSolicitudes])

  // Keep muroActivo allowed if user loses Avioneta role
  useEffect(() => {
    if (user && !canSeeAvionetaWall && muroActivo === 'Avioneta') {
      setMuroActivo('Autobús')
    }
  }, [user, canSeeAvionetaWall, muroActivo])

  // ====================== BOARDING PASS PRINT VIEW ======================
  if (passToPrint) {
    const v = passToPrint.viajes
    return (
      <div className="min-h-screen bg-slate-950 text-white p-4 sm:p-8 flex flex-col items-center justify-center">
        <div className="max-w-md w-full bg-white text-slate-900 rounded-3xl overflow-hidden shadow-2xl border-4 border-red-600 print:shadow-none">
          <div className="bg-[#0b1220] text-white p-5 flex items-center justify-between border-b-4 border-red-600">
            <div className="flex items-center gap-3">
              <img src="/logo-grupo-bacis.jpg" alt="Grupo Bacis" className="h-11 w-auto rounded bg-white p-1" />
              <div>
                <p className="text-[10px] font-black tracking-widest text-red-400 uppercase">Pase de Abordaje</p>
                <h2 className="font-black text-base">{v?.tipo_vehiculo || passToPrint.tipo_vehiculo}</h2>
              </div>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase text-slate-400 block">Estatus</span>
              <span className="text-sm font-black text-emerald-400 uppercase tracking-wide">AUTORIZADO</span>
            </div>
          </div>

          <div className="p-6 space-y-4">
            <div>
              <p className="text-[10px] font-bold uppercase text-slate-400">Pasajero</p>
              <p className="text-lg font-black">{passToPrint.nombre_completo}</p>
              <p className="text-xs text-slate-500 font-bold">{passToPrint.departamento}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200 text-xs">
              <div>
                <span className="text-[10px] uppercase text-slate-400 font-bold block">Ruta</span>
                <span className="font-black">{v?.nombre_ruta || 'Por confirmar'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-400 font-bold block">Clave</span>
                <span className="font-mono font-black text-red-600">{passToPrint.clave_confirmacion}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-400 font-bold block">Fecha</span>
                <span className="font-black">{formatFechaCorta(v?.fecha || passToPrint.fecha_sugerida)}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-400 font-bold block">Hora Salida</span>
                <span className="font-black">{formatHoraCorta(v?.hora)}</span>
              </div>
            </div>
            {passToPrint.chofer_nombre && (
              <p className="text-xs text-slate-600">
                <strong>Operador / Piloto:</strong> {passToPrint.chofer_nombre}
              </p>
            )}
            <div className="flex gap-2 print:hidden pt-2">
              <button
                onClick={() => window.print()}
                className="flex-1 bg-slate-900 hover:bg-black text-white font-black text-xs py-3 rounded-xl flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" /> Imprimir / Guardar PDF
              </button>
              <button
                onClick={() => setPassToPrint(null)}
                className="px-4 py-3 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs"
              >
                Volver
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ====================== AUTH SCREEN (LOGIN / REGISTER / DRIVER) ======================
  if (!user) {
    return (
      <div className="min-h-screen bg-[#070b14] text-slate-100 flex flex-col justify-between relative overflow-x-hidden">
        <div className="absolute inset-0 opacity-20 pointer-events-none bg-[radial-gradient(circle_at_top_right,#dc2626_0%,transparent_38%),radial-gradient(circle_at_bottom_left,#1d4ed8_0%,transparent_40%)]" />

        <header className="relative z-10 border-b border-slate-800/80 bg-[#0b1220]/90 backdrop-blur-md px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/logo-grupo-bacis.jpg" alt="Grupo Bacis" className="h-10 w-auto rounded-lg bg-white p-1 shadow" />
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-red-400 leading-none">Grupo Bacis</p>
              <h1 className="text-sm font-black text-white tracking-wide">Portal de Viajes y Muros</h1>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => {
                setAuthView('quick_folio')
                setAuthError('')
              }}
              className="text-[11px] font-bold px-3 py-1.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 flex items-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5" /> Consultar Folio
            </button>
            <button
              onClick={() => {
                setAuthView('driver')
                setAuthError('')
              }}
              className="text-[11px] font-bold px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 hover:bg-amber-500/30 flex items-center gap-1.5"
            >
              <Truck className="w-3.5 h-3.5" /> Choferes
            </button>
          </div>
        </header>

        <main className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-8">
          {authView === 'driver' ? (
            <div className="w-full max-w-3xl space-y-4">
              <button
                onClick={() => setAuthView('login')}
                className="flex items-center gap-2 text-xs font-bold text-amber-400 hover:text-amber-300"
              >
                <ArrowLeft className="w-4 h-4" /> Volver al inicio de sesión
              </button>
              <ChoferSalidasDurangoWidget darkTheme />
            </div>
          ) : (
            <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
              {/* Welcome Card with Bacita */}
              <div className="hidden md:flex flex-col items-center text-center bg-[#0d1526]/80 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4">
                <div className="relative w-48 h-48 rounded-full bg-white p-1.5 border-4 border-red-600 shadow-2xl shadow-red-900/40 overflow-hidden">
                  <img
                    src="/bacita/bacita-idle.jpg"
                    alt="Bacita - Asistente Grupo Bacis"
                    className="w-full h-full object-cover object-top rounded-full"
                  />
                </div>
                <div className="space-y-1.5">
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-red-600/20 border border-red-500/40 text-red-300 text-[10px] font-black uppercase">
                    <Sparkles className="w-3 h-3" /> Conoce a Bacita IA
                  </span>
                  <h2 className="text-2xl font-black text-white">Tus viajes, muros y boletos en un solo lugar</h2>
                  <p className="text-xs text-slate-400 leading-relaxed max-w-sm">
                    Registra tu perfil una sola vez. Cuando el administrador te autorice, recibirás aviso por WhatsApp o correo para entrar a los muros, chats temporales y tus boletos digitales.
                  </p>
                </div>
              </div>

              {/* Auth Form Card */}
              <div className="bg-[#0d1526]/95 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5">
                {authView !== 'quick_folio' && (
                  <div className="grid grid-cols-2 gap-2 bg-slate-900/90 p-1 rounded-2xl border border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthView('login')
                        setAuthError('')
                        setAuthSuccess('')
                      }}
                      className={`py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                        authView === 'login' ? 'bg-red-600 text-white shadow' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <LogIn className="w-3.5 h-3.5" /> Iniciar Sesión
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthView('register')
                        setAuthError('')
                        setAuthSuccess('')
                      }}
                      className={`py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                        authView === 'register' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5" /> Crear Perfil
                    </button>
                  </div>
                )}

                {authView === 'login' && (
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div>
                      <h3 className="text-lg font-black text-white">Entrar al Portal</h3>
                      <p className="text-xs text-slate-400">Usa tu teléfono registrado y tu PIN/contraseña.</p>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-slate-400">Teléfono / WhatsApp (10 dígitos)</label>
                      <input
                        type="tel"
                        required
                        value={loginForm.telefono}
                        onChange={(e) => setLoginForm({ ...loginForm, telefono: e.target.value })}
                        placeholder="Ej. 6181234567"
                        className="w-full mt-1 p-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-red-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-slate-400">Contraseña o PIN</label>
                      <input
                        type="password"
                        required
                        value={loginForm.pin}
                        onChange={(e) => setLoginForm({ ...loginForm, pin: e.target.value })}
                        placeholder="Tu PIN de acceso"
                        className="w-full mt-1 p-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-red-500"
                      />
                    </div>
                    {authError && (
                      <div className="bg-red-500/15 border border-red-500/40 text-red-300 text-xs font-bold p-3 rounded-xl">
                        {authError}
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full py-3.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-black text-xs flex items-center justify-center gap-2 shadow-lg"
                    >
                      {authLoading ? 'VERIFICANDO...' : 'ENTRAR A LOS MUROS'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>
                )}

                {authView === 'register' && (
                  <form onSubmit={handleRegister} className="space-y-3">
                    <div>
                      <h3 className="text-lg font-black text-white">Crear mi Perfil de Viajero</h3>
                      <p className="text-xs text-slate-400">El administrador autorizará tu cuenta y te avisará para ingresar.</p>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="Nombre completo"
                      value={regForm.nombre_completo}
                      onChange={(e) => setRegForm({ ...regForm, nombre_completo: e.target.value })}
                      className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Departamento (Ej. Mina, Planta, RH)"
                      value={regForm.departamento}
                      onChange={(e) => setRegForm({ ...regForm, departamento: e.target.value })}
                      className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                    <input
                      type="tel"
                      required
                      placeholder="Teléfono / WhatsApp (10 dígitos)"
                      value={regForm.telefono}
                      onChange={(e) => setRegForm({ ...regForm, telefono: e.target.value })}
                      className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                    <input
                      type="email"
                      placeholder="Correo (opcional, para recibir aviso de activación)"
                      value={regForm.email}
                      onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                      className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={regForm.genero}
                        onChange={(e) => setRegForm({ ...regForm, genero: e.target.value })}
                        className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                      >
                        <option value="Femenino">Género: Femenino</option>
                        <option value="Masculino">Género: Masculino</option>
                        <option value="No especificado">Prefiero no decir</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Nota (ej. mareo atrás)"
                        value={regForm.notas_asiento}
                        onChange={(e) => setRegForm({ ...regForm, notas_asiento: e.target.value })}
                        className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                    </div>
                    <input
                      type="password"
                      required
                      minLength={4}
                      placeholder="Crea una contraseña o PIN (mínimo 4 caracteres)"
                      value={regForm.pin}
                      onChange={(e) => setRegForm({ ...regForm, pin: e.target.value })}
                      className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                    {authError && (
                      <div className="bg-red-500/15 border border-red-500/40 text-red-300 text-xs font-bold p-2.5 rounded-xl">
                        {authError}
                      </div>
                    )}
                    {authSuccess && (
                      <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold p-3 rounded-xl">
                        {authSuccess}
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-black text-xs"
                    >
                      {authLoading ? 'REGISTRANDO...' : 'SOLICITAR ALTA DE PERFIL'}
                    </button>
                  </form>
                )}

                {authView === 'quick_folio' && (
                  <form onSubmit={handleQuickFolioSearch} className="space-y-4">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthView('login')
                        setAuthError('')
                      }}
                      className="text-xs font-bold text-slate-400 hover:text-white flex items-center gap-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Volver al Login
                    </button>
                    <div>
                      <h3 className="text-lg font-black text-white">Consulta Rápida de Boleto</h3>
                      <p className="text-xs text-slate-400">Ingresa tu celular y clave de confirmación.</p>
                    </div>
                    <input
                      type="tel"
                      required
                      placeholder="Celular / WhatsApp"
                      value={quickQuery.telefono}
                      onChange={(e) => setQuickQuery({ ...quickQuery, telefono: e.target.value })}
                      className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Clave de confirmación"
                      value={quickQuery.clave}
                      onChange={(e) => setQuickQuery({ ...quickQuery, clave: e.target.value })}
                      className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                    {authError && (
                      <div className="bg-red-500/15 border border-red-500/40 text-red-300 text-xs font-bold p-2.5 rounded-xl">
                        {authError}
                      </div>
                    )}
                    <button type="submit" disabled={authLoading} className="w-full py-3 rounded-xl bg-amber-500 text-black font-black text-xs">
                      VER MI BOLETO
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </main>

        <footer className="relative z-10 border-t border-slate-900 px-6 py-3 text-[10px] text-slate-500 flex justify-between items-center">
          <span>GRUPO BACIS • TRANSPORTE DE PERSONAL</span>
          <span>Asistente IA: Bacita</span>
        </footer>
      </div>
    )
  }

  // ====================== AUTHENTICATED TRAVELER WORKSPACE ======================
  return (
    <div className={`min-h-screen transition-colors duration-300 ${theme.pageBg} ${theme.text} flex flex-col`}>
      {/* Header */}
      <header className={`sticky top-0 z-30 border-b backdrop-blur-md px-4 sm:px-6 py-3 flex items-center justify-between gap-3 ${theme.headerBg} ${theme.border}`}>
        <div className="flex items-center gap-3 min-w-0">
          <img src="/logo-grupo-bacis.jpg" alt="Grupo Bacis" className="h-9 w-auto rounded-lg bg-white p-0.5 shadow-sm shrink-0" />
          <div className="min-w-0">
            <h1 className="text-sm font-black truncate">Viajes Grupo Bacis</h1>
            <p className={`text-[10px] truncate flex items-center gap-1.5 ${theme.muted}`}>
              <span>{user.nombre_completo}</span>
              <span>•</span>
              <span className={`font-black ${canSeeAvionetaWall ? 'text-sky-400' : 'text-amber-400'}`}>
                {canSeeAvionetaWall ? '✈️ Acceso Avioneta + Camión' : '🚌 Acceso Camión'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Theme selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowThemePicker((s) => !s)}
              className={`px-2.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 ${theme.cardBg} ${theme.border}`}
              title="Elegir tema del chat"
            >
              <Palette className="w-4 h-4" />
              <span className="hidden sm:inline">Tema</span>
            </button>
            {showThemePicker && (
              <div className={`absolute right-0 mt-2 w-56 rounded-2xl border shadow-2xl p-2.5 space-y-1.5 z-50 ${theme.panelBg} ${theme.border}`}>
                <p className={`text-[10px] font-black uppercase px-2 ${theme.muted}`}>Tema del Chat</p>
                {Object.values(TEMAS_CHAT).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleChangeTheme(t.id)}
                    className={`w-full p-2 rounded-xl flex items-center gap-2.5 text-left text-xs font-bold transition-all ${
                      theme.id === t.id ? 'ring-2 ring-red-500 ' + theme.cardBg : 'hover:opacity-80'
                    }`}
                  >
                    <span className={`w-6 h-6 rounded-lg bg-gradient-to-br ${t.swatch} border border-white/20 shrink-0`} />
                    <div className="min-w-0">
                      <p className="font-black text-[11px]">{t.nombre}</p>
                      <p className={`text-[9px] truncate ${theme.muted}`}>{t.descripcion}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className={`p-2 rounded-xl border text-xs font-bold ${theme.cardBg} ${theme.border}`}
            title="Cerrar sesión"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Nav Tabs */}
      <nav className={`border-b px-4 sm:px-6 py-2 flex gap-2 overflow-x-auto ${theme.headerBg} ${theme.border}`}>
        {[
          { id: 'muros', label: 'Muros y Salidas', icon: MessageSquare },
          { id: 'reservar', label: 'Reservar / Aviso', icon: Calendar },
          { id: 'boletos', label: 'Mis Boletos', icon: Ticket, badge: misSolicitudes.filter((s) => s.estatus === 'Asignado').length || undefined },
          { id: 'privados', label: 'Privados', icon: Bell, badge: pendingInvitesCount || undefined },
        ].map((t) => {
          const Icon = t.icon
          const active = mainTab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setMainTab(t.id as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap flex items-center gap-1.5 transition-all ${
                active ? theme.accentBg + ' shadow-sm' : theme.muted + ' hover:opacity-90'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
              {t.badge && (
                <span className="px-1.5 py-0.5 rounded-full text-[9px] bg-white/25 font-black">
                  {t.badge}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 pb-28 space-y-5">
        {/* ========== TAB 1: MUROS Y CALENDARIO DE SALIDAS ========== */}
        {mainTab === 'muros' && (
          <div className="space-y-5">
            {/* Special 1-trip Avioneta pass banner for Camión users */}
            {specialAvionetaTrips.length > 0 && (
              <div className="bg-gradient-to-r from-sky-900/90 to-cyan-900/80 border border-cyan-400/50 rounded-3xl p-4 sm:p-5 text-white shadow-xl space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-cyan-300" />
                  <h2 className="text-sm font-black uppercase tracking-wide">Pase Especial Temporal de Avioneta</h2>
                </div>
                <p className="text-xs text-sky-100">
                  El administrador te autorizó acceso por única ocasión a este vuelo. Puedes entrar a su chat temporal y consultar tu boleto:
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {specialAvionetaTrips.map((v) => {
                    const chat = chatByViaje.get(v.id_viaje)
                    const ticket = myTicketByViaje.get(v.id_viaje)
                    return (
                      <div key={v.id_viaje} className="bg-black/25 border border-white/15 rounded-2xl p-3.5 space-y-2.5">
                        <div>
                          <p className="font-black text-sm">✈️ {v.nombre_ruta}</p>
                          <p className="text-xs text-sky-200">{formatFechaCorta(v.fecha)} • {formatHoraCorta(v.hora)}</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {chat && (
                            <button
                              onClick={() => {
                                setActiveChat(chat)
                                fetchChatMsgs(chat.id_chat)
                              }}
                              className="px-3 py-1.5 rounded-xl bg-cyan-400 text-slate-950 text-[11px] font-black flex items-center gap-1"
                            >
                              <MessageSquare className="w-3.5 h-3.5" /> Abrir Chat del Vuelo
                            </button>
                          )}
                          {ticket ? (
                            <button
                              onClick={() => setPassToPrint(ticket)}
                              className="px-3 py-1.5 rounded-xl bg-white text-slate-900 text-[11px] font-black flex items-center gap-1"
                            >
                              <Ticket className="w-3.5 h-3.5" /> Ver Pase Autorizado
                            </button>
                          ) : (
                            <button
                              onClick={(e) => handleCreateReservation(e, v)}
                              className="px-3 py-1.5 rounded-xl bg-emerald-500 text-black text-[11px] font-black"
                            >
                              Confirmar Solicitud
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Wall Switcher */}
            <div className="flex flex-wrap gap-2.5">
              {allowedWalls.map((m) => {
                const active = muroActivo === m
                const label = m === 'Autobús' ? 'Muro de Camiones' : m === 'Avioneta' ? 'Muro de Avionetas' : 'Muro de Camionetas'
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMuroActivo(m)}
                    className={`px-4 py-2.5 rounded-2xl border text-xs font-black flex items-center gap-2 transition-all ${
                      active
                        ? m === 'Avioneta'
                          ? 'bg-sky-600 text-white border-sky-400 shadow-lg'
                          : m === 'Camioneta'
                          ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-lg'
                          : theme.accentBg + ' border-transparent shadow-lg'
                        : `${theme.cardBg} ${theme.border} ${theme.muted}`
                    }`}
                  >
                    {m === 'Avioneta' ? <Plane className="w-4 h-4" /> : m === 'Camioneta' ? <Car className="w-4 h-4" /> : <Bus className="w-4 h-4" />}
                    {label}
                  </button>
                )
              })}
              {!canSeeAvionetaWall && (
                <span className={`px-3 py-2.5 rounded-2xl border border-dashed text-[11px] font-bold flex items-center gap-1.5 opacity-60 ${theme.border} ${theme.muted}`}>
                  <Lock className="w-3.5 h-3.5" /> Avionetas: solo con invitación
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Calendario de Próximas Salidas del Muro */}
              <div className={`rounded-3xl border p-4 space-y-3 h-fit ${theme.panelBg} ${theme.border}`}>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-red-500" /> Próximas Salidas
                  </h3>
                  <span className={`text-[10px] font-bold ${theme.muted}`}>{wallViajes.length}</span>
                </div>

                {wallViajes.length === 0 ? (
                  <p className={`text-xs py-6 text-center ${theme.muted}`}>Sin salidas programadas próximas en este muro.</p>
                ) : (
                  <div className="space-y-2.5">
                    {wallViajes.map((v) => {
                      const libres = Math.max(0, (v.capacidad_total || 0) - (ocupadosMap[v.id_viaje] || 0))
                      const chat = chatByViaje.get(v.id_viaje)
                      const myTicket = myTicketByViaje.get(v.id_viaje)
                      return (
                        <div key={v.id_viaje} className={`rounded-2xl border p-3 space-y-2 ${theme.cardBg} ${theme.border}`}>
                          <div className="flex justify-between items-start gap-2">
                            <p className="font-black text-xs">{v.nombre_ruta}</p>
                            <span className={`text-[9px] font-black px-2 py-0.5 rounded-full shrink-0 ${libres > 0 ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'}`}>
                              {libres} libres
                            </span>
                          </div>
                          <div className={`flex items-center gap-3 text-[11px] font-bold ${theme.muted}`}>
                            <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> {formatFechaCorta(v.fecha)}</span>
                            <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {formatHoraCorta(v.hora)}</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {myTicket ? (
                              <button
                                onClick={() => setPassToPrint(myTicket)}
                                className="px-2.5 py-1.5 rounded-xl bg-emerald-600 text-white text-[10px] font-black flex items-center gap-1"
                              >
                                <Ticket className="w-3 h-3" /> Viaje Autorizado
                              </button>
                            ) : (
                              <button
                                onClick={(e) => {
                                  setReqTipo(muroFromVehiculo(v.tipo_vehiculo))
                                  setReqFecha(v.fecha)
                                  handleCreateReservation(e, v)
                                }}
                                className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black ${theme.accentBg}`}
                              >
                                Solicitar Lugar
                              </button>
                            )}
                            {chat && (
                              <button
                                onClick={() => {
                                  setActiveChat(chat)
                                  fetchChatMsgs(chat.id_chat)
                                }}
                                className={`px-2.5 py-1.5 rounded-xl border text-[10px] font-black flex items-center gap-1 ${theme.panelBg} ${theme.border}`}
                              >
                                <MessageSquare className="w-3 h-3" /> {chat.estatus === 'Abierto' ? 'Chat Temporal' : 'Ver Chat'}
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {reqStatus && (
                  <div className={`p-3 rounded-xl text-[11px] font-bold ${reqStatus.ok ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-red-500/20 text-red-300 border border-red-500/40'}`}>
                    {reqStatus.msg}
                  </div>
                )}
              </div>

              {/* Feed de Publicaciones del Muro */}
              <div className="lg:col-span-2 space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider px-1">
                  Avisos y Listas — {muroActivo === 'Autobús' ? 'Camiones' : muroActivo === 'Avioneta' ? 'Avionetas' : 'Camionetas'}
                </h3>
                {wallPosts.length === 0 ? (
                  <div className={`rounded-3xl border border-dashed p-12 text-center text-xs font-bold ${theme.border} ${theme.muted}`}>
                    El administrador aún no publica avisos en este muro. Revisa las próximas salidas a la izquierda o pregúntale a Bacita.
                  </div>
                ) : (
                  wallPosts.map((p) => {
                    const v = p.id_viaje ? viajeById.get(p.id_viaje) : null
                    const chat = p.id_viaje ? chatByViaje.get(p.id_viaje) : null
                    return (
                      <article
                        key={p.id_post}
                        className={`rounded-3xl border p-4 sm:p-5 space-y-2.5 shadow-md ${theme.panelBg} ${
                          p.fijado ? 'border-amber-400/70' : theme.border
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-red-600/20 text-red-400">
                              {p.tipo_post === 'lista_pasajeros' ? 'Lista de Pasajeros' : p.tipo_post === 'viaje' ? 'Viaje' : 'Aviso'}
                            </span>
                            {p.fijado && (
                              <span className="text-[10px] font-black text-amber-400 flex items-center gap-1">
                                <Pin className="w-3 h-3" /> Fijado
                              </span>
                            )}
                          </div>
                          <span className={`text-[10px] ${theme.muted}`}>
                            {new Date(p.creado_el).toLocaleDateString('es-MX')}
                          </span>
                        </div>
                        {p.titulo && <h4 className="font-black text-base">{p.titulo}</h4>}
                        <p className="text-xs whitespace-pre-wrap leading-relaxed opacity-90">{p.contenido}</p>
                        {(v || chat) && (
                          <div className={`flex flex-wrap items-center justify-between gap-2 pt-2 border-t ${theme.border}`}>
                            {v && (
                              <span className={`text-[11px] font-bold ${theme.accentText}`}>
                                {v.nombre_ruta} • {formatFechaCorta(v.fecha)} {formatHoraCorta(v.hora)}
                              </span>
                            )}
                            {chat && (
                              <button
                                onClick={() => {
                                  setActiveChat(chat)
                                  fetchChatMsgs(chat.id_chat)
                                }}
                                className={`px-3 py-1.5 rounded-xl text-[11px] font-black flex items-center gap-1.5 ${theme.accentBg}`}
                              >
                                <MessageSquare className="w-3.5 h-3.5" /> Entrar al Chat Temporal
                              </button>
                            )}
                          </div>
                        )}
                      </article>
                    )
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* ========== TAB 2: RESERVAR / VIAJE POR CUENTA PROPIA ========== */}
        {mainTab === 'reservar' && (
          <div className={`max-w-xl mx-auto rounded-3xl border p-6 space-y-5 shadow-xl ${theme.panelBg} ${theme.border}`}>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setReserveSubMode('solicitud')
                  setReqStatus(null)
                }}
                className={`py-2.5 rounded-xl text-xs font-black border ${
                  reserveSubMode === 'solicitud' ? theme.accentBg + ' border-transparent' : theme.cardBg + ' ' + theme.border
                }`}
              >
                Solicitar Asiento
              </button>
              <button
                type="button"
                onClick={() => {
                  setReserveSubMode('cuenta_propia')
                  setReqStatus(null)
                }}
                className={`py-2.5 rounded-xl text-xs font-black border ${
                  reserveSubMode === 'cuenta_propia' ? 'bg-emerald-600 text-white border-transparent' : theme.cardBg + ' ' + theme.border
                }`}
              >
                Viajaré por mi cuenta
              </button>
            </div>

            <form onSubmit={handleCreateReservation} className="space-y-4">
              <div className={`rounded-2xl border p-3 text-xs space-y-0.5 ${theme.cardBg} ${theme.border}`}>
                <p className="font-black">{user.nombre_completo}</p>
                <p className={theme.muted}>{user.departamento} • {user.telefono}</p>
              </div>

              {reserveSubMode === 'solicitud' && (
                <div>
                  <label className={`text-[10px] font-black uppercase ${theme.muted}`}>Unidad</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-1">
                    {allowedWalls.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setReqTipo(m)}
                        className={`py-2.5 px-2 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 ${
                          reqTipo === m ? theme.accentBg + ' border-transparent' : theme.cardBg + ' ' + theme.border
                        }`}
                      >
                        {m === 'Avioneta' ? <Plane className="w-3.5 h-3.5" /> : m === 'Camioneta' ? <Car className="w-3.5 h-3.5" /> : <Bus className="w-3.5 h-3.5" />}
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className={`text-[10px] font-black uppercase ${theme.muted}`}>Fecha de Viaje</label>
                <input
                  type="date"
                  required
                  value={reqFecha}
                  onChange={(e) => setReqFecha(e.target.value)}
                  className={`w-full mt-1 p-3 rounded-xl border text-xs font-bold ${theme.inputBg} ${theme.border}`}
                />
              </div>

              <div>
                <label className={`text-[10px] font-black uppercase ${theme.muted}`}>Notas / Observaciones (opcional)</label>
                <textarea
                  rows={2}
                  value={reqNota}
                  onChange={(e) => setReqNota(e.target.value)}
                  placeholder="Ej. Llevo herramienta, regreso el viernes..."
                  className={`w-full mt-1 p-3 rounded-xl border text-xs ${theme.inputBg} ${theme.border}`}
                />
              </div>

              {reqStatus && (
                <div className={`p-3 rounded-xl text-xs font-bold ${reqStatus.ok ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-red-500/20 text-red-300 border border-red-500/40'}`}>
                  {reqStatus.msg}
                </div>
              )}

              <button type="submit" disabled={reqSaving} className={`w-full py-3.5 rounded-xl font-black text-xs ${theme.accentBg}`}>
                {reqSaving ? 'GUARDANDO...' : reserveSubMode === 'cuenta_propia' ? 'REGISTRAR AVISO DE VIAJE PROPIO' : 'ENVIAR SOLICITUD DE VIAJE'}
              </button>
            </form>
          </div>
        )}

        {/* ========== TAB 3: MIS BOLETOS ========== */}
        {mainTab === 'boletos' && (
          <div className="space-y-4">
            <h2 className="text-sm font-black uppercase tracking-wider flex items-center gap-2">
              <Ticket className="w-4 h-4 text-red-500" /> Mis Reservaciones y Boletos
            </h2>
            {misSolicitudes.length === 0 ? (
              <div className={`rounded-3xl border border-dashed p-10 text-center text-xs font-bold ${theme.border} ${theme.muted}`}>
                Todavía no tienes reservaciones registradas con tu número.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {misSolicitudes.map((sol) => {
                  const v = sol.viajes
                  const isAssigned = sol.estatus === 'Asignado' && v
                  return (
                    <div key={sol.id_solicitud} className={`rounded-3xl border p-4 space-y-3 shadow-md ${theme.panelBg} ${theme.border}`}>
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <span
                            className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                              isAssigned
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : sol.estatus === 'Cancelado'
                                ? 'bg-rose-500/20 text-rose-400'
                                : 'bg-amber-500/20 text-amber-400'
                            }`}
                          >
                            {sol.estatus}
                          </span>
                          <h3 className="font-black text-sm mt-1">{v?.nombre_ruta || sol.tipo_vehiculo}</h3>
                          <p className={`text-[11px] ${theme.muted}`}>
                            {formatFechaCorta(v?.fecha || sol.fecha_sugerida)} {v?.hora ? `• ${formatHoraCorta(v.hora)}` : ''}
                          </p>
                        </div>
                        {isAssigned && (
                          <div className={`px-3 py-1.5 rounded-2xl text-center border ${theme.cardBg} ${theme.border}`}>
                            <span className={`text-[9px] block ${theme.muted}`}>Estatus</span>
                            <span className="text-xs font-black text-emerald-400">AUTORIZADO</span>
                          </div>
                        )}
                      </div>
                      {isAssigned && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => setPassToPrint(sol)}
                            className={`flex-1 py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 ${theme.accentBg}`}
                          >
                            <Printer className="w-3.5 h-3.5" /> Ver / Imprimir Boleto
                          </button>
                          <button
                            onClick={() => handleCancelBooking(sol)}
                            className="px-3 py-2 rounded-xl border border-rose-500/40 text-rose-400 text-xs font-bold"
                          >
                            Cancelar
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ========== TAB 4: INVITACIONES PRIVADAS (AVIONETA) ========== */}
        {mainTab === 'privados' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="space-y-3">
              <h2 className="text-sm font-black uppercase tracking-wider flex items-center gap-2">
                <Bell className="w-4 h-4 text-sky-400" /> Mis Invitaciones Privadas
              </h2>
              {invitaciones.length === 0 ? (
                <div className={`rounded-3xl border border-dashed p-10 text-center text-xs font-bold ${theme.border} ${theme.muted}`}>
                  No tienes invitaciones privadas por el momento.
                </div>
              ) : (
                invitaciones.map((inv) => {
                  const v = viajeById.get(inv.id_viaje)
                  return (
                    <div
                      key={inv.id_invitacion}
                      onClick={() => {
                        setActiveInvite(inv)
                        fetchInviteMsgs(inv.id_invitacion)
                      }}
                      className={`cursor-pointer rounded-3xl border p-4 space-y-3 ${theme.panelBg} ${
                        activeInvite?.id_invitacion === inv.id_invitacion ? 'border-sky-400' : theme.border
                      }`}
                    >
                      <div className="flex justify-between items-center">
                        <span className="text-[10px] font-black text-sky-400 uppercase flex items-center gap-1">
                          <Plane className="w-3.5 h-3.5" /> Invitación Especial
                        </span>
                        <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                          inv.estatus === 'Aceptada' ? 'bg-emerald-500/20 text-emerald-400' : inv.estatus === 'Rechazada' ? 'bg-rose-500/20 text-rose-400' : 'bg-amber-500/20 text-amber-400'
                        }`}>
                          {inv.estatus}
                        </span>
                      </div>
                      {v && (
                        <p className="font-black text-sm">
                          {v.nombre_ruta} — {formatFechaCorta(v.fecha)} {formatHoraCorta(v.hora)}
                        </p>
                      )}
                      <p className="text-xs opacity-90">{inv.mensaje}</p>
                      {inv.estatus === 'Pendiente' && (
                        <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => handleRespondInvite(inv, 'Aceptada')}
                            className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Sí tomo el lugar
                          </button>
                          <button
                            onClick={() => handleRespondInvite(inv, 'Rechazada')}
                            className="flex-1 py-2 rounded-xl bg-rose-600/80 hover:bg-rose-600 text-white text-xs font-black flex items-center justify-center gap-1"
                          >
                            <XCircle className="w-3.5 h-3.5" /> No puedo
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>

            <div className={`rounded-3xl border flex flex-col h-[380px] overflow-hidden ${theme.panelBg} ${theme.border}`}>
              <div className={`px-4 py-3 border-b text-xs font-black ${theme.headerBg} ${theme.border}`}>
                {activeInvite ? 'Chat Privado con Transporte' : 'Selecciona una invitación para abrir chat privado'}
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-2">
                {inviteMsgs.map((m) => (
                  <div key={m.id_msg} className={`flex ${m.es_admin ? 'justify-start' : 'justify-end'}`}>
                    <div className={`max-w-[82%] px-3 py-2 rounded-2xl text-xs ${m.es_admin ? theme.bubbleAdmin : theme.bubbleOwn}`}>
                      <p className="text-[9px] font-black opacity-75">{m.autor_nombre}</p>
                      <p>{m.mensaje}</p>
                    </div>
                  </div>
                ))}
              </div>
              {activeInvite && (
                <form onSubmit={handleSendInviteChatMsg} className={`p-3 border-t flex gap-2 ${theme.border}`}>
                  <input
                    type="text"
                    value={newInviteMsg}
                    onChange={(e) => setNewInviteMsg(e.target.value)}
                    placeholder="Escribe una duda o comentario..."
                    className={`flex-1 px-3 py-2 rounded-xl border text-xs ${theme.inputBg} ${theme.border}`}
                  />
                  <button type="submit" className={`px-3.5 py-2 rounded-xl text-xs font-black ${theme.accentBg}`}>
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </main>

      {/* ====================== TEMPORARY TRIP CHAT MODAL ====================== */}
      {activeChat && (
        <div className="fixed inset-0 bg-black/65 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-6">
          <div className={`w-full max-w-2xl h-[82vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${theme.panelBg} ${theme.border}`}>
            {/* Chat Header + Pinned Ticket */}
            <div className={`px-4 py-3 border-b space-y-2 ${theme.headerBg} ${theme.border}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-red-600/20 text-red-400">
                    Chat Temporal • {activeChat.estatus}
                  </span>
                  <h3 className="font-black text-sm mt-1">{activeChat.titulo}</h3>
                  {activeChat.descripcion && <p className={`text-[11px] ${theme.muted}`}>{activeChat.descripcion}</p>}
                </div>
                <button onClick={() => setActiveChat(null)} className={`p-1.5 rounded-xl hover:bg-black/15 ${theme.muted}`}>
                  <X className="w-5 h-5" />
                </button>
              </div>
              {myTicketByViaje.get(activeChat.id_viaje) && (
                <div className="bg-emerald-600/20 border border-emerald-500/40 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-emerald-300 flex items-center gap-1.5">
                    <Armchair className="w-4 h-4" /> Tu viaje está AUTORIZADO ✅
                  </span>
                  <button
                    onClick={() => setPassToPrint(myTicketByViaje.get(activeChat.id_viaje))}
                    className="px-3 py-1 rounded-lg bg-emerald-500 text-black text-[10px] font-black"
                  >
                    Abrir Pase
                  </button>
                </div>
              )}
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {chatMsgs.length === 0 ? (
                <p className={`text-center text-xs py-12 ${theme.muted}`}>Sé el primero en comentar en este viaje.</p>
              ) : (
                chatMsgs.map((m) => {
                  const isMine = m.autor_id === user.id_usuario
                  return (
                    <div key={m.id_mensaje} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[80%] px-3.5 py-2 rounded-2xl text-xs shadow-xs ${m.es_admin ? theme.bubbleAdmin : isMine ? theme.bubbleOwn : theme.bubbleOther}`}>
                        <p className="text-[9px] font-black opacity-80 mb-0.5">{m.autor_nombre}</p>
                        <p className="whitespace-pre-wrap">{m.mensaje}</p>
                      </div>
                    </div>
                  )
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Input */}
            {activeChat.estatus === 'Abierto' ? (
              <form onSubmit={handleSendChatMessage} className={`p-3 border-t flex gap-2 ${theme.headerBg} ${theme.border}`}>
                <input
                  type="text"
                  value={newChatMsg}
                  onChange={(e) => setNewChatMsg(e.target.value)}
                  placeholder="Escribe un comentario en el chat del viaje..."
                  className={`flex-1 px-3.5 py-2.5 rounded-xl border text-xs ${theme.inputBg} ${theme.border}`}
                />
                <button type="submit" className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 ${theme.accentBg}`}>
                  <Send className="w-3.5 h-3.5" /> Enviar
                </button>
              </form>
            ) : (
              <div className={`p-3 text-center text-xs font-bold border-t ${theme.muted} ${theme.border}`}>
                Este chat temporal fue archivado por el administrador.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating Compact Gemini AI Assistant: BACITA */}
      <BacitaNpcWidget
        user={user}
        theme={theme}
        pendingInvitesCount={pendingInvitesCount}
        upcomingTripsCount={viajes.filter((v) => muroFromVehiculo(v.tipo_vehiculo) !== 'Avioneta' || canSeeAvionetaWall || specialFlightIds.has(v.id_viaje)).length}
        onQuickNavigate={(tab) => setMainTab(tab)}
      />
    </div>
  )
}
