'use client'

import { useState, useEffect, useMemo } from 'react'
import { supabase } from '@/utils/supabase/client'
import {
  Users,
  Plane,
  Bus,
  Car,
  MessageSquare,
  CheckCircle2,
  XCircle,
  Send,
  Pin,
  Trash2,
  Mail,
  ExternalLink,
  Search,
  KeyRound,
  ShieldCheck,
  Archive,
  RotateCcw,
  Sparkles,
  Calendar,
  Clock,
  Ticket,
  Plus,
} from 'lucide-react'
import {
  MuroTipo,
  buildActivationWhatsAppMessage,
  buildAvionetaInviteWhatsAppMessage,
  buildTripChatWhatsAppMessage,
  buildWhatsAppUrl,
  formatFechaCorta,
  formatHoraCorta,
  muroFromVehiculo,
} from '@/utils/viajesPortal'

interface Props {
  viajes: any[]
  solicitudes: any[]
  adminName?: string
}

export default function MurosYUsuariosTab({ viajes, adminName = 'Administrador Transporte' }: Props) {
  const [subTab, setSubTab] = useState<'usuarios' | 'muros' | 'chats' | 'invitaciones'>('usuarios')
  const [loading, setLoading] = useState(true)
  const [dbError, setDbError] = useState('')

  // Data
  const [usuarios, setUsuarios] = useState<any[]>([])
  const [posts, setPosts] = useState<any[]>([])
  const [chats, setChats] = useState<any[]>([])
  const [accesosEspeciales, setAccesosEspeciales] = useState<any[]>([])
  const [invitaciones, setInvitaciones] = useState<any[]>([])

  // Usuarios filters
  const [userSearch, setUserSearch] = useState('')
  const [userStatusFilter, setUserStatusFilter] = useState<'TODOS' | 'Pendiente' | 'Activo' | 'Suspendido'>('TODOS')
  const [userAccessFilter, setUserAccessFilter] = useState<'TODOS' | 'Camion' | 'Camioneta' | 'Avioneta'>('TODOS')
  const [notifyingId, setNotifyingId] = useState<string | null>(null)
  const [pinModalUser, setPinModalUser] = useState<any | null>(null)
  const [newPinValue, setNewPinValue] = useState('')

  // Muros publisher
  const [muroActivo, setMuroActivo] = useState<MuroTipo>('Autobús')
  const [postTitulo, setPostTitulo] = useState('')
  const [postContenido, setPostContenido] = useState('')
  const [postTipo, setPostTipo] = useState<'aviso' | 'viaje' | 'lista_pasajeros'>('aviso')
  const [postViajeId, setPostViajeId] = useState('')
  const [postFijado, setPostFijado] = useState(false)
  const [savingPost, setSavingPost] = useState(false)

  // Chats temporales
  const [selectedChat, setSelectedChat] = useState<any | null>(null)
  const [chatMsgs, setChatMsgs] = useState<any[]>([])
  const [newChatMsg, setNewChatMsg] = useState('')
  const [chatTripToOpen, setChatTripToOpen] = useState('')
  const [chatCustomDesc, setChatCustomDesc] = useState('')

  // Invitaciones privadas de avioneta
  const [inviteViajeId, setInviteViajeId] = useState('')
  const [inviteUserIds, setInviteUserIds] = useState<string[]>([])
  const [inviteNota, setInviteNota] = useState('Se liberó un asiento en avioneta. ¿Puedes tomar este vuelo por única ocasión?')
  const [inviteSearch, setInviteSearch] = useState('')
  const [sendingInvite, setSendingInvite] = useState(false)
  const [activeInviteThread, setActiveInviteThread] = useState<any | null>(null)
  const [inviteThreadMsgs, setInviteThreadMsgs] = useState<any[]>([])
  const [inviteReplyText, setInviteReplyText] = useState('')

  const portalUrl = typeof window !== 'undefined' ? `${window.location.origin}/reservar-viaje` : '/reservar-viaje'

  const fetchAll = async () => {
    setLoading(true)
    setDbError('')
    try {
      const [uRes, pRes, cRes, aRes, iRes] = await Promise.all([
        supabase.from('viajes_usuarios').select('*').order('creado_el', { ascending: false }),
        supabase.from('viajes_muro_publicaciones').select('*').order('fijado', { ascending: false }).order('creado_el', { ascending: false }),
        supabase.from('viajes_chats_temporales').select('*').order('creado_el', { ascending: false }),
        supabase.from('viajes_accesos_especiales').select('*').order('creado_el', { ascending: false }),
        supabase.from('viajes_invitaciones_privadas').select('*').order('creado_el', { ascending: false }),
      ])

      const firstErr = uRes.error || pRes.error || cRes.error || aRes.error || iRes.error
      if (firstErr) {
        setDbError(`Ejecuta SQL_VIAJES_MUROS_BACITA.sql en Supabase para activar esta sección. (${firstErr.message})`)
      }
      if (uRes.data) setUsuarios(uRes.data)
      if (pRes.data) setPosts(pRes.data)
      if (cRes.data) setChats(cRes.data)
      if (aRes.data) setAccesosEspeciales(aRes.data)
      if (iRes.data) setInvitaciones(iRes.data)
    } catch (err: any) {
      setDbError(err.message || 'Error al cargar datos')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchAll()
    const sub = supabase
      .channel('admin-viajes-muros')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'viajes_usuarios' }, () => fetchAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'viajes_invitaciones_privadas' }, () => fetchAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'viajes_chats_temporales' }, () => fetchAll())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'viajes_chat_mensajes' }, (payload) => {
        if (selectedChat && payload.new.id_chat === selectedChat.id_chat) {
          fetchChatMessages(selectedChat.id_chat)
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'viajes_invitaciones_mensajes' }, (payload) => {
        if (activeInviteThread && payload.new.id_invitacion === activeInviteThread.id_invitacion) {
          fetchInviteMsgs(activeInviteThread.id_invitacion)
        }
      })
      .subscribe()

    return () => {
      supabase.removeChannel(sub)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedChat?.id_chat, activeInviteThread?.id_invitacion])

  const fetchChatMessages = async (idChat: string) => {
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
    setInviteThreadMsgs(data || [])
  }

  // --- USER AUTHORIZATION ---
  const handleAutorizarUsuario = async (u: any, nuevoAcceso: 'Camion' | 'Camioneta' | 'Avioneta') => {
    setNotifyingId(u.id_usuario)
    try {
      const { error } = await supabase
        .from('viajes_usuarios')
        .update({
          estatus: 'Activo',
          tipo_acceso: nuevoAcceso,
          autorizado_por: adminName,
          autorizado_el: new Date().toISOString(),
        })
        .eq('id_usuario', u.id_usuario)

      if (error) throw error

      // Send email if available
      let emailMsg = ''
      if (u.email) {
        const res = await fetch('/api/viajes-portal/notificar-usuario', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tipo_aviso: 'activacion',
            nombre_completo: u.nombre_completo,
            telefono: u.telefono,
            email: u.email,
            tipo_acceso: nuevoAcceso,
            portal_url: portalUrl,
          }),
        })
        const data = await res.json()
        emailMsg = data?.emailResult?.sent ? 'Correo de activación enviado.' : 'Sin envío SMTP automático (puedes avisar por WhatsApp).'
      } else {
        emailMsg = 'Usuario sin correo; usa el botón de WhatsApp para avisarle.'
      }

      alert(`✅ ${u.nombre_completo} quedó ACTIVO como usuario de ${nuevoAcceso}.\n${emailMsg}`)
      fetchAll()
    } catch (err: any) {
      alert('Error al autorizar: ' + err.message)
    } finally {
      setNotifyingId(null)
    }
  }

  const handleToggleAccess = async (u: any, nuevoAcceso: 'Camion' | 'Camioneta' | 'Avioneta') => {
    const { error } = await supabase
      .from('viajes_usuarios')
      .update({ tipo_acceso: nuevoAcceso })
      .eq('id_usuario', u.id_usuario)
    if (error) alert(error.message)
    else fetchAll()
  }

  const handleToggleGenero = async (u: any, genero: 'Femenino' | 'Masculino') => {
    const { error } = await supabase
      .from('viajes_usuarios')
      .update({ genero })
      .eq('id_usuario', u.id_usuario)
    if (error) alert('Ejecuta SQL_BACITA_WHATSAPP_FASE1_3.sql para guardar género: ' + error.message)
    else fetchAll()
  }

  const handleSetEstatus = async (u: any, estatus: 'Activo' | 'Suspendido') => {
    const { error } = await supabase
      .from('viajes_usuarios')
      .update({ estatus })
      .eq('id_usuario', u.id_usuario)
    if (error) alert(error.message)
    else fetchAll()
  }

  const handleResetPin = async () => {
    if (!pinModalUser || newPinValue.trim().length < 4) return alert('Mínimo 4 caracteres')
    const res = await fetch('/api/viajes-portal/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'reset_pin_admin',
        id_usuario: pinModalUser.id_usuario,
        new_pin: newPinValue.trim(),
      }),
    })
    const data = await res.json()
    if (!res.ok) alert(data.error || 'No se pudo cambiar')
    else {
      alert('Contraseña/PIN actualizado.')
      setPinModalUser(null)
      setNewPinValue('')
    }
  }

  // --- WALL POSTS ---
  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!postContenido.trim()) return
    setSavingPost(true)
    try {
      const { error } = await supabase.from('viajes_muro_publicaciones').insert([
        {
          muro: muroActivo,
          id_viaje: postViajeId || null,
          autor_nombre: adminName,
          es_admin: true,
          titulo: postTitulo.trim() || null,
          contenido: postContenido.trim(),
          tipo_post: postTipo,
          fijado: postFijado,
        },
      ])
      if (error) throw error
      setPostTitulo('')
      setPostContenido('')
      setPostViajeId('')
      setPostFijado(false)
      fetchAll()
    } catch (err: any) {
      alert('Error al publicar: ' + err.message)
    } finally {
      setSavingPost(false)
    }
  }

  const handleDeletePost = async (id: string) => {
    if (!confirm('¿Eliminar esta publicación del muro?')) return
    await supabase.from('viajes_muro_publicaciones').delete().eq('id_post', id)
    fetchAll()
  }

  const handleTogglePin = async (p: any) => {
    await supabase.from('viajes_muro_publicaciones').update({ fijado: !p.fijado }).eq('id_post', p.id_post)
    fetchAll()
  }

  // --- TEMPORARY CHATS ---
  const handleOpenChatForTrip = async () => {
    if (!chatTripToOpen) return alert('Selecciona un viaje primero')
    const viaje = viajes.find((v) => v.id_viaje === chatTripToOpen)
    if (!viaje) return
    const muro = muroFromVehiculo(viaje.tipo_vehiculo)
    const titulo = `${viaje.tipo_vehiculo}: ${viaje.nombre_ruta} (${formatFechaCorta(viaje.fecha)} ${formatHoraCorta(viaje.hora)})`

    const existing = chats.find((c) => c.id_viaje === viaje.id_viaje)
    if (existing) {
      await supabase.from('viajes_chats_temporales').update({ estatus: 'Abierto' }).eq('id_chat', existing.id_chat)
      setSelectedChat({ ...existing, estatus: 'Abierto' })
      fetchChatMessages(existing.id_chat)
      fetchAll()
      return
    }

    const { data, error } = await supabase
      .from('viajes_chats_temporales')
      .insert([
        {
          id_viaje: viaje.id_viaje,
          muro,
          titulo,
          descripcion: chatCustomDesc.trim() || `Chat temporal del viaje ${viaje.nombre_ruta}. Aquí puedes coordinar y consultar tu boleto.`,
          estatus: 'Abierto',
          creado_por_nombre: adminName,
        },
      ])
      .select()
      .single()

    if (error) {
      alert('Error al abrir chat: ' + error.message)
      return
    }

    // Also drop a welcome card on the corresponding wall automatically
    await supabase.from('viajes_muro_publicaciones').insert([
      {
        muro,
        id_viaje: viaje.id_viaje,
        autor_nombre: adminName,
        es_admin: true,
        titulo: `Chat temporal abierto: ${viaje.nombre_ruta}`,
        contenido: `Ya está abierto el chat temporal para la salida del ${formatFechaCorta(viaje.fecha)} a las ${formatHoraCorta(viaje.hora)}. Entra para ver avisos y tu boleto digital.`,
        tipo_post: 'viaje',
        fijado: false,
      },
    ])

    setChatTripToOpen('')
    setChatCustomDesc('')
    setSelectedChat(data)
    fetchChatMessages(data.id_chat)
    fetchAll()
  }

  const handleSendAdminChatMsg = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedChat || !newChatMsg.trim()) return
    const { error } = await supabase.from('viajes_chat_mensajes').insert([
      {
        id_chat: selectedChat.id_chat,
        autor_nombre: adminName,
        es_admin: true,
        mensaje: newChatMsg.trim(),
      },
    ])
    if (error) alert(error.message)
    else {
      setNewChatMsg('')
      fetchChatMessages(selectedChat.id_chat)
    }
  }

  const handleToggleChatStatus = async (c: any) => {
    const next = c.estatus === 'Abierto' ? 'Archivado' : 'Abierto'
    await supabase
      .from('viajes_chats_temporales')
      .update({ estatus: next, cerrado_el: next === 'Archivado' ? new Date().toISOString() : null })
      .eq('id_chat', c.id_chat)
    if (selectedChat?.id_chat === c.id_chat) {
      setSelectedChat({ ...selectedChat, estatus: next })
    }
    fetchAll()
  }

  // --- PRIVATE AVIONETA INVITATIONS & 1-TRIP SPECIAL ACCESS ---
  const handleSendInvitations = async () => {
    if (!inviteViajeId) return alert('Selecciona el viaje (vuelo de avioneta) primero.')
    if (inviteUserIds.length === 0) return alert('Selecciona al menos una persona del directorio.')
    setSendingInvite(true)
    try {
      const viaje = viajes.find((v) => v.id_viaje === inviteViajeId)
      for (const uid of inviteUserIds) {
        await supabase.from('viajes_invitaciones_privadas').insert([
          {
            id_usuario: uid,
            id_viaje: inviteViajeId,
            mensaje: inviteNota.trim(),
            estatus: 'Pendiente',
            enviado_por: adminName,
          },
        ])
        // Also grant 1-trip special access right away so they can view details/chat if they accept
        await supabase.from('viajes_accesos_especiales').upsert(
          [
            {
              id_usuario: uid,
              id_viaje: inviteViajeId,
              otorgado_por: adminName,
              nota: 'Invitación por única ocasión en avioneta',
              estatus: 'Activo',
            },
          ],
          { onConflict: 'id_usuario,id_viaje' }
        )

        const u = usuarios.find((x) => x.id_usuario === uid)
        if (u?.email && viaje) {
          fetch('/api/viajes-portal/notificar-usuario', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tipo_aviso: 'invitacion_avioneta',
              nombre_completo: u.nombre_completo,
              telefono: u.telefono,
              email: u.email,
              ruta: viaje.nombre_ruta,
              fecha: formatFechaCorta(viaje.fecha),
              hora: formatHoraCorta(viaje.hora),
              nota: inviteNota.trim(),
              portal_url: portalUrl,
            }),
          }).catch(() => {})
        }
      }
      alert(`✅ Invitación privada y acceso temporal enviados a ${inviteUserIds.length} persona(s).`)
      setInviteUserIds([])
      fetchAll()
    } catch (err: any) {
      alert('Error al enviar invitaciones: ' + err.message)
    } finally {
      setSendingInvite(false)
    }
  }

  const handleRevokeSpecialAccess = async (acc: any) => {
    if (!confirm('¿Revocar este permiso temporal de 1 viaje?')) return
    await supabase.from('viajes_accesos_especiales').update({ estatus: 'Revocado' }).eq('id_acceso', acc.id_acceso)
    fetchAll()
  }

  const handleSendInviteReply = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeInviteThread || !inviteReplyText.trim()) return
    await supabase.from('viajes_invitaciones_mensajes').insert([
      {
        id_invitacion: activeInviteThread.id_invitacion,
        autor_nombre: adminName,
        es_admin: true,
        mensaje: inviteReplyText.trim(),
      },
    ])
    setInviteReplyText('')
    fetchInviteMsgs(activeInviteThread.id_invitacion)
  }

  const filteredUsers = useMemo(() => {
    return usuarios.filter((u) => {
      const q = userSearch.trim().toLowerCase()
      const matchQ =
        !q ||
        u.nombre_completo?.toLowerCase().includes(q) ||
        u.departamento?.toLowerCase().includes(q) ||
        u.telefono?.includes(q)
      const matchSt = userStatusFilter === 'TODOS' || u.estatus === userStatusFilter
      const matchAcc = userAccessFilter === 'TODOS' || u.tipo_acceso === userAccessFilter
      return matchQ && matchSt && matchAcc
    })
  }, [usuarios, userSearch, userStatusFilter, userAccessFilter])

  const pendingCount = usuarios.filter((u) => u.estatus === 'Pendiente').length
  const avionetaViajes = viajes.filter((v) => String(v.tipo_vehiculo || '').toLowerCase().includes('avion') && v.estado !== 'Cancelado')
  const openInvitesCount = invitaciones.filter((i) => i.estatus === 'Pendiente').length

  const userMap = useMemo(() => new Map(usuarios.map((u) => [u.id_usuario, u])), [usuarios])
  const viajeMap = useMemo(() => new Map(viajes.map((v) => [v.id_viaje, v])), [viajes])

  return (
    <div className="space-y-5">
      {dbError && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl p-4 text-xs font-bold flex items-start gap-2.5">
          <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-black">Configuración inicial requerida</p>
            <p className="font-medium mt-0.5">{dbError}</p>
          </div>
        </div>
      )}

      {/* Sub Navigation */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-2 flex flex-wrap gap-2 shadow-xs">
        {[
          { id: 'usuarios', label: 'Usuarios y Permisos', icon: Users, badge: pendingCount > 0 ? `${pendingCount} pend.` : undefined, badgeColor: 'bg-amber-500 text-white' },
          { id: 'muros', label: '3 Muros de Aviso', icon: Bus },
          { id: 'chats', label: 'Chats Temporales', icon: MessageSquare, badge: `${chats.filter((c) => c.estatus === 'Abierto').length}` },
          { id: 'invitaciones', label: 'Invitaciones Avioneta', icon: Plane, badge: openInvitesCount > 0 ? `${openInvitesCount}` : undefined, badgeColor: 'bg-sky-600 text-white' },
        ].map((t) => {
          const Icon = t.icon
          const active = subTab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as any)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition-all ${
                active ? 'bg-zinc-900 text-white shadow-sm' : 'text-zinc-600 hover:bg-zinc-100'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
              {t.badge && (
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${t.badgeColor || (active ? 'bg-white/20 text-white' : 'bg-zinc-200 text-zinc-700')}`}>
                  {t.badge}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {loading ? (
        <div className="p-10 text-center text-xs font-bold text-zinc-400">Cargando centro de muros y perfiles...</div>
      ) : (
        <>
          {/* ========== 1. USUARIOS Y PERMISOS ========== */}
          {subTab === 'usuarios' && (
            <div className="space-y-4">
              <div className="bg-white border border-zinc-200 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="relative md:col-span-2">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Buscar por nombre, departamento o teléfono..."
                    className="w-full pl-9 pr-3 py-2 text-xs font-bold border border-zinc-200 rounded-xl bg-zinc-50 focus:bg-white"
                  />
                </div>
                <select
                  value={userStatusFilter}
                  onChange={(e) => setUserStatusFilter(e.target.value as any)}
                  className="py-2 px-3 text-xs font-bold border border-zinc-200 rounded-xl bg-zinc-50"
                >
                  <option value="TODOS">Todos los estatus</option>
                  <option value="Pendiente">Pendientes ({pendingCount})</option>
                  <option value="Activo">Activos</option>
                  <option value="Suspendido">Suspendidos</option>
                </select>
                <select
                  value={userAccessFilter}
                  onChange={(e) => setUserAccessFilter(e.target.value as any)}
                  className="py-2 px-3 text-xs font-bold border border-zinc-200 rounded-xl bg-zinc-50"
                >
                  <option value="TODOS">Camión, Camioneta y Avioneta</option>
                  <option value="Camion">Solo Camión</option>
                  <option value="Camioneta">Camioneta</option>
                  <option value="Avioneta">Usuario Avioneta</option>
                </select>
              </div>

              <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 uppercase text-[10px]">
                      <tr>
                        <th className="text-left p-3.5 font-black">Trabajador</th>
                        <th className="text-left p-3.5 font-black">Contacto</th>
                        <th className="text-left p-3.5 font-black">Estatus</th>
                        <th className="text-left p-3.5 font-black">Nivel de Acceso</th>
                        <th className="text-right p-3.5 font-black">Acciones y Aviso</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {filteredUsers.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-8 text-center text-zinc-400 font-bold">
                            No hay usuarios registrados con este filtro.
                          </td>
                        </tr>
                      ) : (
                        filteredUsers.map((u) => {
                          const waUrl = buildWhatsAppUrl(
                            u.telefono,
                            buildActivationWhatsAppMessage({
                              nombre: u.nombre_completo,
                              tipoAcceso: u.tipo_acceso,
                              portalUrl,
                            })
                          )
                          return (
                            <tr key={u.id_usuario} className="hover:bg-zinc-50/80">
                              <td className="p-3.5">
                                <p className="font-black text-zinc-900">{u.nombre_completo}</p>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  <span className="text-[11px] text-zinc-500">{u.departamento}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleGenero(u, u.genero === 'Femenino' ? 'Masculino' : 'Femenino')}
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-black border ${
                                      u.genero === 'Femenino'
                                        ? 'bg-pink-50 border-pink-200 text-pink-700'
                                        : u.genero === 'Masculino'
                                        ? 'bg-blue-50 border-blue-200 text-blue-700'
                                        : 'bg-zinc-50 border-zinc-200 text-zinc-400'
                                    }`}
                                    title="Clic para cambiar género (para acomodo inteligente Bacita)"
                                  >
                                    {u.genero === 'Femenino' ? '♀ Mujer' : u.genero === 'Masculino' ? '♂ Hombre' : 'Género?'}
                                  </button>
                                </div>
                              </td>
                              <td className="p-3.5 font-mono text-[11px]">
                                <p className="font-bold text-zinc-800">{u.telefono}</p>
                                {u.email && <p className="text-zinc-500 truncate max-w-[180px]">{u.email}</p>}
                              </td>
                              <td className="p-3.5">
                                <span
                                  className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                                    u.estatus === 'Activo'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : u.estatus === 'Pendiente'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-rose-100 text-rose-800'
                                  }`}
                                >
                                  {u.estatus}
                                </span>
                              </td>
                              <td className="p-3.5">
                                <div className="inline-flex rounded-xl border border-zinc-200 overflow-hidden">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleAccess(u, 'Camion')}
                                    className={`px-2 py-1 text-[10px] font-black flex items-center gap-1 ${
                                      u.tipo_acceso === 'Camion' ? 'bg-indigo-600 text-white' : 'bg-white text-zinc-500'
                                    }`}
                                  >
                                    <Bus className="w-3 h-3" /> Camión
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleAccess(u, 'Camioneta')}
                                    className={`px-2 py-1 text-[10px] font-black flex items-center gap-1 ${
                                      u.tipo_acceso === 'Camioneta' ? 'bg-amber-500 text-black' : 'bg-white text-zinc-500'
                                    }`}
                                  >
                                    <Car className="w-3 h-3" /> Camioneta
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleAccess(u, 'Avioneta')}
                                    className={`px-2 py-1 text-[10px] font-black flex items-center gap-1 ${
                                      u.tipo_acceso === 'Avioneta' ? 'bg-sky-600 text-white' : 'bg-white text-zinc-500'
                                    }`}
                                  >
                                    <Plane className="w-3 h-3" /> Avioneta
                                  </button>
                                </div>
                              </td>
                              <td className="p-3.5">
                                <div className="flex flex-wrap justify-end gap-1.5">
                                  {u.estatus === 'Pendiente' && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={notifyingId === u.id_usuario}
                                        onClick={() => handleAutorizarUsuario(u, 'Camion')}
                                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] flex items-center gap-1"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" /> Activar Camión
                                      </button>
                                      <button
                                        type="button"
                                        disabled={notifyingId === u.id_usuario}
                                        onClick={() => handleAutorizarUsuario(u, 'Avioneta')}
                                        className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-black text-[10px] flex items-center gap-1"
                                      >
                                        <Plane className="w-3.5 h-3.5" /> Activar Avioneta
                                      </button>
                                    </>
                                  )}
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-2.5 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white font-black text-[10px] flex items-center gap-1"
                                    title="Avisar por WhatsApp con mensaje listo"
                                  >
                                    <ExternalLink className="w-3 h-3" /> WhatsApp
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPinModalUser(u)
                                      setNewPinValue('')
                                    }}
                                    className="p-1.5 rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-100"
                                    title="Restablecer PIN/Contraseña"
                                  >
                                    <KeyRound className="w-3.5 h-3.5" />
                                  </button>
                                  {u.estatus === 'Activo' ? (
                                    <button
                                      type="button"
                                      onClick={() => handleSetEstatus(u, 'Suspendido')}
                                      className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                                      title="Suspender usuario"
                                    >
                                      <XCircle className="w-3.5 h-3.5" />
                                    </button>
                                  ) : u.estatus === 'Suspendido' ? (
                                    <button
                                      type="button"
                                      onClick={() => handleSetEstatus(u, 'Activo')}
                                      className="p-1.5 rounded-lg border border-emerald-200 text-emerald-600 hover:bg-emerald-50"
                                      title="Reactivar usuario"
                                    >
                                      <ShieldCheck className="w-3.5 h-3.5" />
                                    </button>
                                  ) : null}
                                </div>
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ========== 2. LOS 3 MUROS DE CONVERSACIÓN ========== */}
          {subTab === 'muros' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Publisher */}
              <form onSubmit={handlePublishPost} className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-3 h-fit shadow-xs">
                <h3 className="text-sm font-black text-zinc-900 uppercase tracking-wide flex items-center gap-2">
                  <Plus className="w-4 h-4 text-red-600" /> Publicar en Muro
                </h3>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['Autobús', 'Avioneta', 'Camioneta'] as MuroTipo[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMuroActivo(m)}
                      className={`py-2 px-2 rounded-xl text-[10px] font-black border flex flex-col items-center gap-1 ${
                        muroActivo === m
                          ? m === 'Avioneta'
                            ? 'bg-sky-600 text-white border-sky-600'
                            : m === 'Camioneta'
                            ? 'bg-amber-500 text-black border-amber-500'
                            : 'bg-zinc-900 text-white border-zinc-900'
                          : 'bg-zinc-50 text-zinc-600 border-zinc-200'
                      }`}
                    >
                      {m === 'Avioneta' ? <Plane className="w-3.5 h-3.5" /> : m === 'Camioneta' ? <Car className="w-3.5 h-3.5" /> : <Bus className="w-3.5 h-3.5" />}
                      {m === 'Autobús' ? 'Camiones' : m === 'Avioneta' ? 'Avionetas' : 'Camionetas'}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="text-[10px] font-bold uppercase text-zinc-500">Tipo de publicación</label>
                  <select
                    value={postTipo}
                    onChange={(e) => setPostTipo(e.target.value as any)}
                    className="w-full mt-1 p-2.5 text-xs font-bold border border-zinc-200 rounded-xl bg-zinc-50"
                  >
                    <option value="aviso">Aviso general</option>
                    <option value="viaje">Anuncio de próximo viaje</option>
                    <option value="lista_pasajeros">Lista de quién viaja en qué</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-bold uppercase text-zinc-500">Vincular a viaje (opcional)</label>
                  <select
                    value={postViajeId}
                    onChange={(e) => setPostViajeId(e.target.value)}
                    className="w-full mt-1 p-2.5 text-xs font-bold border border-zinc-200 rounded-xl bg-zinc-50"
                  >
                    <option value="">Sin vincular</option>
                    {viajes
                      .filter((v) => muroFromVehiculo(v.tipo_vehiculo) === muroActivo)
                      .map((v) => (
                        <option key={v.id_viaje} value={v.id_viaje}>
                          {formatFechaCorta(v.fecha)} {formatHoraCorta(v.hora)} — {v.nombre_ruta}
                        </option>
                      ))}
                  </select>
                </div>

                <input
                  type="text"
                  value={postTitulo}
                  onChange={(e) => setPostTitulo(e.target.value)}
                  placeholder="Título corto (opcional)"
                  className="w-full p-2.5 text-xs font-bold border border-zinc-200 rounded-xl bg-zinc-50"
                />
                <textarea
                  rows={4}
                  required
                  value={postContenido}
                  onChange={(e) => setPostContenido(e.target.value)}
                  placeholder="Escribe el aviso, lista de pasajeros u horario..."
                  className="w-full p-2.5 text-xs font-medium border border-zinc-200 rounded-xl bg-zinc-50 resize-none"
                />
                <label className="flex items-center gap-2 text-xs font-bold text-zinc-700">
                  <input type="checkbox" checked={postFijado} onChange={(e) => setPostFijado(e.target.checked)} />
                  Fijar hasta arriba del muro
                </label>
                <button
                  type="submit"
                  disabled={savingPost}
                  className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-black text-xs flex items-center justify-center gap-2"
                >
                  <Send className="w-3.5 h-3.5" /> {savingPost ? 'Publicando...' : `Publicar en ${muroActivo}`}
                </button>
              </form>

              {/* Feed */}
              <div className="lg:col-span-2 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-zinc-900">
                    Publicaciones en Muro de {muroActivo === 'Autobús' ? 'Camiones' : muroActivo === 'Avioneta' ? 'Avionetas' : 'Camionetas'}
                  </h3>
                  <span className="text-xs font-bold text-zinc-500">
                    {posts.filter((p) => p.muro === muroActivo).length} publicaciones
                  </span>
                </div>
                {posts.filter((p) => p.muro === muroActivo).length === 0 ? (
                  <div className="bg-white border border-dashed border-zinc-300 rounded-2xl p-10 text-center text-xs font-bold text-zinc-400">
                    Aún no hay publicaciones en este muro.
                  </div>
                ) : (
                  posts
                    .filter((p) => p.muro === muroActivo)
                    .map((p) => {
                      const v = p.id_viaje ? viajeMap.get(p.id_viaje) : null
                      return (
                        <div key={p.id_post} className={`bg-white border rounded-2xl p-4 space-y-2 shadow-xs ${p.fijado ? 'border-amber-400 ring-1 ring-amber-200' : 'border-zinc-200'}`}>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-zinc-100 text-zinc-700">{p.tipo_post}</span>
                                {p.fijado && <span className="text-[10px] font-black text-amber-600 flex items-center gap-0.5"><Pin className="w-3 h-3" /> Fijado</span>}
                              </div>
                              {p.titulo && <h4 className="font-black text-sm text-zinc-900 mt-1">{p.titulo}</h4>}
                            </div>
                            <div className="flex gap-1">
                              <button onClick={() => handleTogglePin(p)} className="p-1.5 rounded-lg hover:bg-zinc-100 text-zinc-500" title="Fijar/Desfijar"><Pin className="w-3.5 h-3.5" /></button>
                              <button onClick={() => handleDeletePost(p.id_post)} className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-500" title="Eliminar"><Trash2 className="w-3.5 h-3.5" /></button>
                            </div>
                          </div>
                          <p className="text-xs text-zinc-700 whitespace-pre-wrap leading-relaxed">{p.contenido}</p>
                          {v && (
                            <div className="bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-[11px] font-bold text-zinc-800 flex items-center gap-3">
                              <Calendar className="w-3.5 h-3.5 text-red-600" />
                              <span>{v.nombre_ruta}</span>
                              <span className="text-zinc-500">{formatFechaCorta(v.fecha)} {formatHoraCorta(v.hora)}</span>
                            </div>
                          )}
                          <p className="text-[10px] text-zinc-400">Publicado por {p.autor_nombre} • {new Date(p.creado_el).toLocaleString('es-MX')}</p>
                        </div>
                      )
                    })
                )}
              </div>
            </div>
          )}

          {/* ========== 3. CHATS TEMPORALES POR VIAJE ========== */}
          {subTab === 'chats' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="space-y-4">
                <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-2.5 shadow-xs">
                  <h3 className="text-xs font-black uppercase text-zinc-900">Abrir Chat Temporal de un Viaje</h3>
                  <select
                    value={chatTripToOpen}
                    onChange={(e) => setChatTripToOpen(e.target.value)}
                    className="w-full p-2.5 text-xs font-bold border border-zinc-200 rounded-xl bg-zinc-50"
                  >
                    <option value="">Selecciona un viaje programado...</option>
                    {viajes
                      .filter((v) => v.estado !== 'Cancelado')
                      .map((v) => (
                        <option key={v.id_viaje} value={v.id_viaje}>
                          [{v.tipo_vehiculo}] {v.nombre_ruta} ({formatFechaCorta(v.fecha)} {formatHoraCorta(v.hora)})
                        </option>
                      ))}
                  </select>
                  <input
                    type="text"
                    value={chatCustomDesc}
                    onChange={(e) => setChatCustomDesc(e.target.value)}
                    placeholder="Indicaciones iniciales (punto de reunión, etc.)"
                    className="w-full p-2.5 text-xs border border-zinc-200 rounded-xl bg-zinc-50"
                  />
                  <button
                    type="button"
                    onClick={handleOpenChatForTrip}
                    className="w-full py-2 rounded-xl bg-zinc-900 hover:bg-black text-white font-black text-xs"
                  >
                    Abrir Chat y Avisar en Muro
                  </button>
                </div>

                <div className="space-y-2 max-h-[420px] overflow-y-auto">
                  {chats.map((c) => {
                    const v = viajeMap.get(c.id_viaje)
                    const active = selectedChat?.id_chat === c.id_chat
                    return (
                      <div
                        key={c.id_chat}
                        onClick={() => {
                          setSelectedChat(c)
                          fetchChatMessages(c.id_chat)
                        }}
                        className={`p-3 rounded-2xl border cursor-pointer transition-all ${
                          active ? 'bg-zinc-900 text-white border-zinc-900' : 'bg-white text-zinc-900 border-zinc-200 hover:border-zinc-400'
                        }`}
                      >
                        <div className="flex justify-between items-center gap-2">
                          <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${c.estatus === 'Abierto' ? 'bg-emerald-500/20 text-emerald-600' : 'bg-zinc-300 text-zinc-700'}`}>
                            {c.estatus}
                          </span>
                          <span className="text-[10px] opacity-70">{c.muro}</span>
                        </div>
                        <p className="font-black text-xs mt-1">{c.titulo}</p>
                        {v && (
                          <div className="flex gap-2 mt-2" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => handleToggleChatStatus(c)}
                              className={`text-[10px] font-bold px-2 py-1 rounded-lg flex items-center gap-1 ${active ? 'bg-white/15 text-white' : 'bg-zinc-100 text-zinc-700'}`}
                            >
                              {c.estatus === 'Abierto' ? <Archive className="w-3 h-3" /> : <RotateCcw className="w-3 h-3" />}
                              {c.estatus === 'Abierto' ? 'Archivar' : 'Reabrir'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const msg = buildTripChatWhatsAppMessage({
                                  ruta: v.nombre_ruta,
                                  tipoVehiculo: v.tipo_vehiculo,
                                  fecha: v.fecha,
                                  hora: v.hora,
                                  portalUrl,
                                })
                                navigator.clipboard.writeText(msg)
                                alert('Aviso copiado para pegar en tu grupo de WhatsApp.')
                              }}
                              className="text-[10px] font-bold px-2 py-1 rounded-lg bg-[#25D366] text-white"
                            >
                              Copiar WhatsApp
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="lg:col-span-2 bg-white border border-zinc-200 rounded-2xl flex flex-col min-h-[460px] max-h-[560px] shadow-xs overflow-hidden">
                {selectedChat ? (
                  <>
                    <div className="p-4 border-b border-zinc-200 bg-zinc-50">
                      <h4 className="font-black text-sm text-zinc-900">{selectedChat.titulo}</h4>
                      <p className="text-[11px] text-zinc-500">{selectedChat.descripcion}</p>
                    </div>
                    <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-zinc-50/40">
                      {chatMsgs.length === 0 ? (
                        <p className="text-center text-xs text-zinc-400 py-10">Aún no hay mensajes en este chat.</p>
                      ) : (
                        chatMsgs.map((m) => (
                          <div key={m.id_mensaje} className={`flex ${m.es_admin ? 'justify-end' : 'justify-start'}`}>
                            <div className={`max-w-[78%] px-3.5 py-2 rounded-2xl text-xs ${m.es_admin ? 'bg-red-600 text-white' : 'bg-white border border-zinc-200 text-zinc-900'}`}>
                              <p className={`text-[10px] font-black mb-0.5 ${m.es_admin ? 'text-red-100' : 'text-zinc-500'}`}>{m.autor_nombre}</p>
                              <p className="whitespace-pre-wrap">{m.mensaje}</p>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                    <form onSubmit={handleSendAdminChatMsg} className="p-3 border-t border-zinc-200 flex gap-2 bg-white">
                      <input
                        type="text"
                        value={newChatMsg}
                        onChange={(e) => setNewChatMsg(e.target.value)}
                        placeholder="Escribe un aviso o respuesta al grupo del viaje..."
                        className="flex-1 p-2.5 text-xs border border-zinc-200 rounded-xl bg-zinc-50"
                      />
                      <button type="submit" className="px-4 py-2 rounded-xl bg-zinc-900 text-white font-black text-xs flex items-center gap-1.5">
                        <Send className="w-3.5 h-3.5" /> Enviar
                      </button>
                    </form>
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-zinc-400 text-xs font-bold p-8">
                    <MessageSquare className="w-8 h-8 mb-2 opacity-40" />
                    Selecciona un chat temporal a la izquierda para leer o responder.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========== 4. INVITACIONES PRIVADAS DE AVIONETA (PASE 1 VIAJE) ========== */}
          {subTab === 'invitaciones' && (
            <div className="space-y-5">
              <div className="bg-white border border-sky-200 rounded-2xl p-5 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-sky-950 flex items-center gap-2">
                      <Plane className="w-4 h-4 text-sky-600" /> Ofrecer Asiento Libre en Avioneta (Pase Temporal de 1 Viaje)
                    </h3>
                    <p className="text-xs text-zinc-500">Elige personas del directorio para invitarlas por chat privado. Si son usuarios de camión, SOLO verán ese vuelo, su chat temporal y su boleto.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-3">
                    <div>
                      <label className="text-[10px] font-black uppercase text-zinc-500">1. Selecciona el vuelo de Avioneta</label>
                      <select
                        value={inviteViajeId}
                        onChange={(e) => setInviteViajeId(e.target.value)}
                        className="w-full mt-1 p-2.5 text-xs font-bold border border-zinc-200 rounded-xl bg-zinc-50"
                      >
                        <option value="">Selecciona un vuelo...</option>
                        {avionetaViajes.map((v) => (
                          <option key={v.id_viaje} value={v.id_viaje}>
                            ✈️ {v.nombre_ruta} — {formatFechaCorta(v.fecha)} {formatHoraCorta(v.hora)} ({v.capacidad_total} lug.)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-black uppercase text-zinc-500">2. Mensaje de invitación privada</label>
                      <textarea
                        rows={3}
                        value={inviteNota}
                        onChange={(e) => setInviteNota(e.target.value)}
                        className="w-full mt-1 p-2.5 text-xs border border-zinc-200 rounded-xl bg-zinc-50 resize-none"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={sendingInvite || inviteUserIds.length === 0 || !inviteViajeId}
                      onClick={handleSendInvitations}
                      className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white font-black text-xs flex items-center justify-center gap-2"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {sendingInvite ? 'Enviando...' : `Enviar Invitación y Pase Temporal (${inviteUserIds.length})`}
                    </button>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-zinc-500">3. Elige personas del directorio</label>
                    <input
                      type="text"
                      value={inviteSearch}
                      onChange={(e) => setInviteSearch(e.target.value)}
                      placeholder="Filtrar por nombre o departamento..."
                      className="w-full p-2 text-xs border border-zinc-200 rounded-xl bg-zinc-50"
                    />
                    <div className="max-h-48 overflow-y-auto border border-zinc-200 rounded-xl divide-y divide-zinc-100">
                      {usuarios
                        .filter((u) => u.estatus === 'Activo')
                        .filter((u) => {
                          const q = inviteSearch.toLowerCase()
                          return !q || u.nombre_completo.toLowerCase().includes(q) || u.departamento.toLowerCase().includes(q)
                        })
                        .map((u) => {
                          const checked = inviteUserIds.includes(u.id_usuario)
                          return (
                            <label key={u.id_usuario} className="flex items-center justify-between px-3 py-2 text-xs cursor-pointer hover:bg-zinc-50">
                              <div className="flex items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setInviteUserIds((prev) =>
                                      prev.includes(u.id_usuario) ? prev.filter((id) => id !== u.id_usuario) : [...prev, u.id_usuario]
                                    )
                                  }
                                />
                                <div>
                                  <p className="font-bold text-zinc-900">{u.nombre_completo}</p>
                                  <p className="text-[10px] text-zinc-500">{u.departamento} • {u.telefono}</p>
                                </div>
                              </div>
                              <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${u.tipo_acceso === 'Avioneta' ? 'bg-sky-100 text-sky-800' : 'bg-zinc-100 text-zinc-600'}`}>
                                {u.tipo_acceso}
                              </span>
                            </label>
                          )
                        })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Invitations list + private chat thread */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-2.5 shadow-xs">
                  <h4 className="text-xs font-black uppercase text-zinc-800">Seguimiento de Invitaciones ({invitaciones.length})</h4>
                  <div className="space-y-2 max-h-[380px] overflow-y-auto">
                    {invitaciones.map((inv) => {
                      const u = userMap.get(inv.id_usuario)
                      const v = viajeMap.get(inv.id_viaje)
                      const waUrl =
                        u && v
                          ? buildWhatsAppUrl(
                              u.telefono,
                              buildAvionetaInviteWhatsAppMessage({
                                nombre: u.nombre_completo,
                                ruta: v.nombre_ruta,
                                fecha: v.fecha,
                                hora: v.hora,
                                nota: inv.mensaje,
                                portalUrl,
                              })
                            )
                          : ''
                      return (
                        <div
                          key={inv.id_invitacion}
                          onClick={() => {
                            setActiveInviteThread(inv)
                            fetchInviteMsgs(inv.id_invitacion)
                          }}
                          className={`p-3 rounded-xl border cursor-pointer space-y-1.5 ${
                            activeInviteThread?.id_invitacion === inv.id_invitacion ? 'border-sky-500 bg-sky-50/50' : 'border-zinc-200 hover:bg-zinc-50'
                          }`}
                        >
                          <div className="flex justify-between items-center gap-2">
                            <p className="font-black text-xs text-zinc-900">{u?.nombre_completo || 'Usuario'}</p>
                            <span
                              className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                                inv.estatus === 'Aceptada'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : inv.estatus === 'Rechazada'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {inv.estatus}
                            </span>
                          </div>
                          {v && <p className="text-[11px] font-bold text-sky-700">✈️ {v.nombre_ruta} • {formatFechaCorta(v.fecha)} {formatHoraCorta(v.hora)}</p>}
                          <div className="flex gap-2 pt-1" onClick={(e) => e.stopPropagation()}>
                            {waUrl && (
                              <a href={waUrl} target="_blank" rel="noreferrer" className="px-2.5 py-1 rounded-lg bg-[#25D366] text-white text-[10px] font-black flex items-center gap-1">
                                <ExternalLink className="w-3 h-3" /> Enviar por WhatsApp
                              </a>
                            )}
                            {u?.email && (
                              <span className="px-2 py-1 rounded-lg bg-zinc-100 text-zinc-600 text-[10px] font-bold flex items-center gap-1">
                                <Mail className="w-3 h-3" /> Correo enviado
                              </span>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Private thread + active 1-trip passes */}
                <div className="space-y-4">
                  <div className="bg-white border border-zinc-200 rounded-2xl flex flex-col h-[280px] overflow-hidden shadow-xs">
                    <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-200 text-xs font-black text-zinc-800">
                      {activeInviteThread
                        ? `Chat Privado: ${userMap.get(activeInviteThread.id_usuario)?.nombre_completo || ''}`
                        : 'Selecciona una invitación para chatear'}
                    </div>
                    <div className="flex-1 overflow-y-auto p-3 space-y-2">
                      {inviteThreadMsgs.map((m) => (
                        <div key={m.id_msg} className={`flex ${m.es_admin ? 'justify-end' : 'justify-start'}`}>
                          <div className={`max-w-[82%] px-3 py-1.5 rounded-2xl text-xs ${m.es_admin ? 'bg-sky-600 text-white' : 'bg-zinc-100 text-zinc-900'}`}>
                            <p className="text-[9px] font-black opacity-75">{m.autor_nombre}</p>
                            <p>{m.mensaje}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                    {activeInviteThread && (
                      <form onSubmit={handleSendInviteReply} className="p-2.5 border-t border-zinc-200 flex gap-2">
                        <input
                          type="text"
                          value={inviteReplyText}
                          onChange={(e) => setInviteReplyText(e.target.value)}
                          placeholder="Mensaje privado..."
                          className="flex-1 p-2 text-xs border border-zinc-200 rounded-xl bg-zinc-50"
                        />
                        <button type="submit" className="px-3 py-2 rounded-xl bg-sky-600 text-white text-xs font-black">Enviar</button>
                      </form>
                    )}
                  </div>

                  <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-2 shadow-xs">
                    <h4 className="text-xs font-black uppercase text-zinc-800 flex items-center gap-1.5">
                      <Ticket className="w-3.5 h-3.5 text-amber-500" /> Pases Temporales Activos (1 solo vuelo)
                    </h4>
                    <div className="max-h-36 overflow-y-auto space-y-1.5">
                      {accesosEspeciales.filter((a) => a.estatus === 'Activo').map((a) => {
                        const u = userMap.get(a.id_usuario)
                        const v = viajeMap.get(a.id_viaje)
                        return (
                          <div key={a.id_acceso} className="flex items-center justify-between text-[11px] bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5">
                            <div>
                              <span className="font-black text-zinc-900">{u?.nombre_completo || 'Usuario'}</span>
                              <span className="text-zinc-600"> → {v?.nombre_ruta || 'Vuelo'} ({formatFechaCorta(v?.fecha)})</span>
                            </div>
                            <button onClick={() => handleRevokeSpecialAccess(a)} className="text-rose-600 font-black hover:underline text-[10px]">
                              Revocar
                            </button>
                          </div>
                        )
                      })}
                      {accesosEspeciales.filter((a) => a.estatus === 'Activo').length === 0 && (
                        <p className="text-[11px] text-zinc-400">Sin pases temporales activos.</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal Reset PIN */}
      {pinModalUser && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3 shadow-2xl">
            <h4 className="font-black text-sm text-zinc-900">Restablecer PIN / Contraseña</h4>
            <p className="text-xs text-zinc-500">Para: <strong>{pinModalUser.nombre_completo}</strong></p>
            <input
              type="text"
              value={newPinValue}
              onChange={(e) => setNewPinValue(e.target.value)}
              placeholder="Nuevo PIN (mínimo 4 caracteres)"
              className="w-full p-2.5 text-xs border border-zinc-300 rounded-xl"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setPinModalUser(null)} className="px-3 py-2 text-xs font-bold text-zinc-500">Cancelar</button>
              <button onClick={handleResetPin} className="px-4 py-2 text-xs font-black bg-zinc-900 text-white rounded-xl">Guardar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
