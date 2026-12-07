'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { supabase } from '@/utils/supabase/client'
import { 
  Users, Shield, Plus, X, Building, Mail, Lock, User as UserIcon, 
  Edit2, Trash2, Bus, Truck, Stethoscope, RefreshCw, Eye, EyeOff, CheckCircle2, Phone, Search, Save, Network
} from 'lucide-react'

async function safeParseResponse(res: Response) {
    const raw = await res.text()
    if (!raw || !raw.trim()) {
        return { ok: res.ok, status: res.status, data: null as any, rawText: '' }
    }
    try {
        return { ok: res.ok, status: res.status, data: JSON.parse(raw), rawText: raw }
    } catch {
        return { ok: res.ok, status: res.status, data: null as any, rawText: raw.slice(0, 220) }
    }
}

export default function UsuariosPage() {
    const [usuarios, setUsuarios] = useState<any[]>([])
    const [departamentos, setDepartamentos] = useState<any[]>([])
    const [empresasContratistas, setEmpresasContratistas] = useState<any[]>([])
    const [loading, setLoading] = useState(true)
    const [isCreating, setIsCreating] = useState(false)
    const [isEditing, setIsEditing] = useState(false)
    const [editingUserId, setEditingUserId] = useState('')
    const [originalEmail, setOriginalEmail] = useState('')
    const [showModalPassword, setShowModalPassword] = useState(false)
    const [seedingLoading, setSeedingLoading] = useState(false)
    const [seedingDeptsLoading, setSeedingDeptsLoading] = useState(false)
    const [seedingAuthLoading, setSeedingAuthLoading] = useState(false)
    const [seededDeptAccounts, setSeededDeptAccounts] = useState<any[] | null>(null)
    const [seededModalTitle, setSeededModalTitle] = useState('Accesos por Departamento Sincronizados')

    // Organización visual por grupo, departamento y búsqueda
    const [searchQuery, setSearchQuery] = useState('')
    const [categoryFilter, setCategoryFilter] = useState<
        'TODOS' | 'DIRECCION_RH' | 'MEDICOS' | 'DEPARTAMENTOS' | 'CHOFERES' | 'OPERACION_SOPORTE' | 'CONTRATISTAS' | 'CON_WHATSAPP'
    >('TODOS')
    const [deptFilter, setDeptFilter] = useState('TODOS')

    // Edición rápida de celular WhatsApp directo en fila (sin tocar credenciales auth)
    const [quickPhoneUserId, setQuickPhoneUserId] = useState<string | null>(null)
    const [quickPhoneValue, setQuickPhoneValue] = useState('')
    const [savingQuickPhone, setSavingQuickPhone] = useState(false)

    // Form state
    const [formData, setFormData] = useState({
        email: '',
        password: '',
        nombre_completo: '',
        telefono_consultorio: '',
        rol: 'Chofer', // 'Administrador', 'Recursos Humanos', 'Médico', 'Superintendente', 'Jefe de Departamento', 'Supervisor', 'Chofer', 'Contratista', 'Seguridad'
        id_departamento: '',
        departamentos_autorizados: [] as string[],
        id_empresa_contratista: ''
    })
    
    const [saving, setSaving] = useState(false)
    const [errorMsg, setErrorMsg] = useState('')
    const [successMsg, setSuccessMsg] = useState('')

    useEffect(() => {
        fetchData()
    }, [])

    async function fetchData() {
        setLoading(true)
        try {
            let usersData: any[] = []
            const usersRes = await supabase.from('perfiles').select('*, cat_departamentos(departamento)').order('nombre_completo')
            
            if (usersRes.error) {
                console.warn('Perfiles join error, fallback to simple select:', usersRes.error.message)
                const baseRes = await supabase.from('perfiles').select('*').order('nombre_completo')
                if (baseRes.data) usersData = baseRes.data
            } else if (usersRes.data) {
                usersData = usersRes.data
            }
            setUsuarios(usersData)

            const deptsRes = await supabase.from('cat_departamentos').select('*').eq('activo', true).order('departamento')
            if (deptsRes.data) setDepartamentos(deptsRes.data)

            const empRes = await supabase.from('contratistas_empresas').select('id_empresa, razon_social, rfc').order('razon_social')
            if (empRes.data) setEmpresasContratistas(empRes.data)
        } catch (err) {
            console.error('Error fetching usuarios:', err)
        } finally {
            setLoading(false)
        }
    }

    async function handleSeedChoferes() {
        if (!confirm('¿Deseas sincronizar/crear las 6 cuentas oficiales de choferes con rol "Chofer" y contraseña "Bacis2026!"?')) return
        setSeedingLoading(true)
        try {
            const res = await fetch('/api/seed-choferes', { method: 'POST' })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'Error al sincronizar choferes')
            alert('✅ ¡Cuentas de Choferes sincronizadas exitosamente con rol Chofer!')
            fetchData()
        } catch (e: any) {
            alert('Error: ' + e.message)
        } finally {
            setSeedingLoading(false)
        }
    }

    async function handleSeedDepartamentos() {
        if (!confirm('¿Generar o sincronizar automáticamente un usuario de acceso para cada Departamento (con contraseña "Bacis2026!") para que cada área revise sus contratistas y trabajadores en pase médico/acompañantes?')) return
        setSeedingDeptsLoading(true)
        try {
            const res = await fetch('/api/seed-departamentos', { method: 'POST' })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'Error al sincronizar accesos por departamento')
            setSeededModalTitle('Accesos por Departamento Sincronizados')
            setSeededDeptAccounts(data.accounts || [])
            fetchData()
        } catch (e: any) {
            alert('Error: ' + e.message)
        } finally {
            setSeedingDeptsLoading(false)
        }
    }

    async function handleSeedAutorizadores() {
        if (!confirm('¿Crear y vincular automáticamente las cuentas oficiales de Jefe de RH Unidad, Superintendente de RH Corporativo y Sindicato (con contraseña "Bacis2026!") en la Matriz de Reglas?')) return
        setSeedingAuthLoading(true)
        try {
            const res = await fetch('/api/seed-autorizadores-rh', { method: 'POST' })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'Error al sincronizar autorizadores RH y Sindicato')
            setSeededModalTitle('Autorizadores Oficiales (RH Unidad, RH Corp. y Sindicato)')
            setSeededDeptAccounts(data.accounts || [])
            fetchData()
        } catch (e: any) {
            alert('Error: ' + e.message)
        } finally {
            setSeedingAuthLoading(false)
        }
    }

    async function handleSaveQuickPhone(userId: string) {
        setSavingQuickPhone(true)
        try {
            const cleanDigits = quickPhoneValue.replace(/\D/g, '')
            const { error } = await supabase
                .from('perfiles')
                .update({ telefono_consultorio: cleanDigits || null })
                .eq('id', userId)
            if (error) throw error
            setUsuarios(prev => prev.map(u => u.id === userId ? { ...u, telefono_consultorio: cleanDigits || null } : u))
            setQuickPhoneUserId(null)
            setQuickPhoneValue('')
        } catch (err: any) {
            alert('Error guardando celular WhatsApp: ' + err.message)
        } finally {
            setSavingQuickPhone(false)
        }
    }

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault()
        setSaving(true)
        setErrorMsg('')
        setSuccessMsg('')

        if (!isEditing && formData.password.length < 6) {
            setErrorMsg('La contraseña debe tener al menos 6 caracteres')
            setSaving(false)
            return
        }

        try {
            if (isEditing) {
                const emailTrim = (formData.email || '').trim()
                const emailChanged = Boolean(emailTrim && emailTrim.toLowerCase() !== (originalEmail || '').trim().toLowerCase())
                const wantsPassword = Boolean((formData.password || '').trim())
                const cleanPhone = (formData.telefono_consultorio || '').replace(/\D/g, '') || null

                // Edit user flow con lectura segura de respuesta y respaldo directo en perfiles
                const res = await fetch('/api/edit-user', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        userId: editingUserId,
                        email: emailChanged ? emailTrim : '',
                        emailChanged,
                        nombre_completo: formData.nombre_completo,
                        telefono_consultorio: cleanPhone,
                        rol: formData.rol,
                        id_departamento: formData.id_departamento,
                        departamentos_autorizados: formData.departamentos_autorizados,
                        id_empresa_contratista: formData.rol === 'Contratista' ? (formData.id_empresa_contratista || null) : null,
                        password: formData.password
                    })
                })
                const parsed = await safeParseResponse(res)

                if (!parsed.ok || !parsed.data?.success) {
                    // Respaldo directo en Supabase si el servidor respondió vacío o sin JSON y no se pedía cambio de contraseña
                    if (!wantsPassword && !emailChanged) {
                        const isChofer = formData.rol === 'Chofer' || formData.rol.toLowerCase().includes('chofer')
                        const directPayload: any = {
                            nombre_completo: formData.nombre_completo,
                            rol: isChofer ? 'Chofer' : formData.rol,
                            telefono_consultorio: cleanPhone,
                            id_departamento: formData.id_departamento || null,
                            departamentos_autorizados: formData.departamentos_autorizados || []
                        }
                        let { error: directErr } = await supabase
                            .from('perfiles')
                            .update(directPayload)
                            .eq('id', editingUserId)

                        if (directErr && (directErr.message.includes('perfiles_rol_check') || directErr.code === '23514')) {
                            const fallbackRol = formData.rol.toLowerCase().includes('médic') ? 'Médico' : 'Jefe'
                            const retry = await supabase
                                .from('perfiles')
                                .update({ ...directPayload, rol: fallbackRol })
                                .eq('id', editingUserId)
                            directErr = retry.error
                        }
                        if (directErr) throw new Error(directErr.message)
                    } else {
                        throw new Error(parsed.data?.error || `Error del servidor (HTTP ${parsed.status}): ${parsed.rawText || 'Respuesta vacía'}`)
                    }
                }

                setSuccessMsg('Usuario y celular WhatsApp actualizados exitosamente.')
                setTimeout(() => {
                    setIsEditing(false)
                    fetchData()
                    setSuccessMsg('')
                    resetForm()
                }, 900)
            } else {
                // Create user flow
                let loginEmail = formData.email.trim()
                if (!loginEmail.includes('@')) {
                    loginEmail = `${loginEmail}@bacis.com`
                }

                const res = await fetch('/api/create-user', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        ...formData,
                        telefono_consultorio: (formData.telefono_consultorio || '').replace(/\D/g, '') || null,
                        email: loginEmail
                    })
                })
                const parsed = await safeParseResponse(res)
                if (!parsed.ok) throw new Error(parsed.data?.error || `Error al crear usuario (HTTP ${parsed.status})`)

                setSuccessMsg('Usuario creado exitosamente.')
                setTimeout(() => {
                    setIsCreating(false)
                    fetchData()
                    setSuccessMsg('')
                    resetForm()
                }, 900)
            }
        } catch (error: any) {
            setErrorMsg(error.message)
        } finally {
            setSaving(false)
        }
    }

    const resetForm = () => {
        setFormData({
            email: '',
            password: '',
            nombre_completo: '',
            telefono_consultorio: '',
            rol: 'Chofer',
            id_departamento: '',
            departamentos_autorizados: [],
            id_empresa_contratista: ''
        })
        setEditingUserId('')
        setOriginalEmail('')
        setShowModalPassword(false)
    }

    const handleStartEdit = (user: any) => {
        const realEmail = user.email || ''
        setOriginalEmail(realEmail)
        setFormData({
            email: realEmail,
            password: '', // Dejar en blanco para no cambiar
            nombre_completo: user.nombre_completo || '',
            telefono_consultorio: user.telefono_consultorio || '',
            rol: user.rol || 'Chofer',
            id_departamento: user.id_departamento || '',
            departamentos_autorizados: user.departamentos_autorizados || [],
            id_empresa_contratista: user.id_empresa_contratista || ''
        })
        setEditingUserId(user.id)
        setShowModalPassword(false)
        setIsEditing(true)
    }

    const handleDeleteUser = async (userId: string, nombre: string) => {
        if (!confirm(`¿Está seguro de que desea eliminar permanentemente al usuario "${nombre}"?\nEsta acción no se puede deshacer y borrará su cuenta y perfil.`)) return
        
        setLoading(true)
        try {
            const res = await fetch('/api/delete-user', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId })
            })
            const parsed = await safeParseResponse(res)
            if (!parsed.ok) throw new Error(parsed.data?.error || `Error al eliminar usuario (HTTP ${parsed.status})`)
            
            alert('Usuario eliminado correctamente.')
            fetchData()
        } catch (error: any) {
            alert('Error: ' + error.message)
        } finally {
            setLoading(false)
        }
    }

    // Clasificador automático para organizar usuarios por grupo y departamento (Choferes con Choferes, Médicos con Médicos, Mina con Mina, etc.)
    const deptNameById = useMemo(() => {
        const m = new Map<string, string>()
        departamentos.forEach(d => m.set(String(d.id_departamento), d.departamento))
        return m
    }, [departamentos])

    const classifyUserGroup = (u: any) => {
        const rolUp = String(u.rol || '').toUpperCase()
        const nameUp = String(u.nombre_completo || '').toUpperCase()
        const deptName = String(
            u.cat_departamentos?.departamento ||
            (u.id_departamento ? deptNameById.get(String(u.id_departamento)) : '') ||
            ''
        ).trim()

        if (rolUp.includes('CHOFER') || nameUp.includes('(CHOFER)')) {
            return { cat: 'CHOFERES' as const, groupTitle: '🚌 Choferes y Movilidad', subDept: 'MOVILIDAD / TRANSPORTE', order: 4 }
        }
        if (rolUp.includes('MÉDICO') || rolUp.includes('MEDICO') || nameUp.includes('JEFE MÉDICO') || nameUp.includes('MEDICO')) {
            return { cat: 'MEDICOS' as const, groupTitle: '🩺 Clínica y Personal Médico', subDept: 'CLÍNICA MÉDICA', order: 2 }
        }
        if (rolUp.includes('CONTRATISTA') || nameUp.includes('(CONTRATISTA)')) {
            return { cat: 'CONTRATISTAS' as const, groupTitle: '👷 Contratistas Externos', subDept: 'CONTRATISTAS', order: 6 }
        }
        if (
            rolUp.includes('CASETA') ||
            rolUp.includes('SEGURIDAD') ||
            rolUp.includes('CAMPAMENTO') ||
            rolUp.includes('COMEDOR') ||
            nameUp.includes('(CASETA)') ||
            nameUp.includes('(SEGURIDAD)') ||
            nameUp.includes('(CAMPAMENTO')
        ) {
            return { cat: 'OPERACION_SOPORTE' as const, groupTitle: '🦺 Seguridad, Caseta, Campamento y Comedor', subDept: 'SOPORTE UNIDAD', order: 5 }
        }
        if (
            rolUp.includes('ADMIN') ||
            rolUp.includes('RECURSOS HUMANOS') ||
            rolUp.includes('RH') ||
            rolUp.includes('SINDICATO') ||
            nameUp.includes('(RH ') ||
            nameUp.includes('(JEFE RH') ||
            nameUp.includes('(SINDICATO)')
        ) {
            return { cat: 'DIRECCION_RH' as const, groupTitle: '👑 Dirección, Administradores, RH y Sindicato', subDept: 'DIRECCIÓN / RH', order: 1 }
        }

        // Jefes de Departamento, Superintendentes, Supervisores -> agrupados por su departamento exacto (Mina con Mina, Planta con Planta, etc.)
        const cleanDept = deptName
            ? deptName.toUpperCase()
            : nameUp.includes('MINA')
            ? 'MINA'
            : nameUp.includes('PLANTA')
            ? 'PLANTA DE BENEFICIO'
            : nameUp.includes('TALLER') || nameUp.includes('MANTENIMIENTO')
            ? 'MANTENIMIENTO Y TALLERES'
            : nameUp.includes('RESTAURANT') || nameUp.includes('HOTEL')
            ? 'SERVICIOS DE RESTAURANT Y HOTEL'
            : 'OTRAS JEFATURAS / DEPARTAMENTOS'

        return {
            cat: 'DEPARTAMENTOS' as const,
            groupTitle: `🏢 Departamento: ${cleanDept}`,
            subDept: cleanDept,
            order: 3,
        }
    }

    const categoryCounts = useMemo(() => {
        const counts = {
            TODOS: usuarios.length,
            DIRECCION_RH: 0,
            MEDICOS: 0,
            DEPARTAMENTOS: 0,
            CHOFERES: 0,
            OPERACION_SOPORTE: 0,
            CONTRATISTAS: 0,
            CON_WHATSAPP: 0,
        }
        usuarios.forEach(u => {
            const g = classifyUserGroup(u)
            counts[g.cat]++
            if (u.telefono_consultorio) counts.CON_WHATSAPP++
        })
        return counts
    }, [usuarios, deptNameById])

    const availableDeptGroups = useMemo(() => {
        const set = new Set<string>()
        usuarios.forEach(u => {
            const g = classifyUserGroup(u)
            if (g.cat === 'DEPARTAMENTOS') set.add(g.subDept)
        })
        return Array.from(set).sort((a, b) => a.localeCompare(b))
    }, [usuarios, deptNameById])

    const organizedSections = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        const filtered = usuarios.filter(u => {
            const g = classifyUserGroup(u)
            if (categoryFilter === 'CON_WHATSAPP') {
                if (!u.telefono_consultorio) return false
            } else if (categoryFilter !== 'TODOS' && g.cat !== categoryFilter) {
                return false
            }

            if (deptFilter !== 'TODOS' && g.subDept !== deptFilter) {
                return false
            }

            if (!q) return true
            const hay = `${u.nombre_completo || ''} ${u.email || ''} ${u.rol || ''} ${u.telefono_consultorio || ''} ${g.subDept}`.toLowerCase()
            return hay.includes(q)
        })

        const map = new Map<string, { key: string; title: string; order: number; subDept: string; items: any[] }>()
        filtered.forEach(u => {
            const g = classifyUserGroup(u)
            const key = `${g.order}_${g.groupTitle}`
            if (!map.has(key)) {
                map.set(key, { key, title: g.groupTitle, order: g.order, subDept: g.subDept, items: [] })
            }
            map.get(key)!.items.push(u)
        })

        return Array.from(map.values())
            .sort((a, b) => (a.order !== b.order ? a.order - b.order : a.title.localeCompare(b.title)))
            .map(sec => ({
                ...sec,
                items: sec.items.sort((a, b) => String(a.nombre_completo || '').localeCompare(String(b.nombre_completo || ''))),
            }))
    }, [usuarios, searchQuery, categoryFilter, deptFilter, deptNameById])

    return (
        <div className="space-y-6 animate-in fade-in duration-500 max-w-7xl mx-auto">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h2 className="text-2xl font-black text-zinc-900 uppercase tracking-wide">Gestión de Usuarios y Accesos</h2>
                    <p className="text-xs text-zinc-500 mt-0.5">Control de cuentas, roles (Choferes, RH, Médicos, Administradores) y permisos del sistema.</p>
                </div>
                
                <div className="flex flex-wrap items-center gap-2">
                    <Link
                        href="/jerarquias"
                        className="inline-flex items-center bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl font-black text-xs transition-all shadow-sm gap-1.5"
                    >
                        <Network className="w-4 h-4" />
                        <span>🏛️ Mapa de Jerarquías y Permisos</span>
                    </Link>

                    <button
                        type="button"
                        onClick={handleSeedAutorizadores}
                        disabled={seedingAuthLoading}
                        className="inline-flex items-center bg-zinc-900 hover:bg-black text-amber-400 border border-amber-500/40 px-4 py-2 rounded-xl font-black text-xs transition-all shadow-sm gap-1.5"
                    >
                        <Shield className={`w-4 h-4 ${seedingAuthLoading ? 'animate-spin' : ''}`} />
                        <span>{seedingAuthLoading ? 'Sincronizando...' : '👑 Sincronizar Autorizadores (RH Unidad, RH Corp. y Sindicato)'}</span>
                    </button>

                    <button
                        type="button"
                        onClick={handleSeedDepartamentos}
                        disabled={seedingDeptsLoading}
                        className="inline-flex items-center bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl font-black text-xs transition-all shadow-sm gap-1.5"
                    >
                        <Building className={`w-4 h-4 ${seedingDeptsLoading ? 'animate-spin' : ''}`} />
                        <span>{seedingDeptsLoading ? 'Generando...' : '🏢 Generar Accesos por Departamento'}</span>
                    </button>

                    <button
                        type="button"
                        onClick={handleSeedChoferes}
                        disabled={seedingLoading}
                        className="inline-flex items-center bg-amber-500 hover:bg-amber-600 text-black px-4 py-2 rounded-xl font-black text-xs transition-all shadow-sm gap-1.5"
                    >
                        <Bus className={`w-4 h-4 ${seedingLoading ? 'animate-spin' : ''}`} />
                        <span>{seedingLoading ? 'Sincronizando...' : '🚌 Sincronizar Cuentas Choferes'}</span>
                    </button>

                    <button
                        onClick={() => {
                            resetForm()
                            setIsCreating(true)
                        }}
                        className="inline-flex items-center bg-black hover:bg-zinc-800 text-white px-4 py-2 rounded-xl font-black text-xs transition-all shadow-sm gap-1.5"
                    >
                        <Plus className="w-4 h-4" />
                        <span>Nuevo Usuario</span>
                    </button>
                </div>
            </div>

            {/* BARRA DE ORGANIZACIÓN: FILTROS POR GRUPO, DEPARTAMENTO Y BUSCADOR */}
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-4 space-y-3">
                <div className="flex flex-col md:flex-row gap-3">
                    <div className="relative flex-1">
                        <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-2.5" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Buscar usuario por nombre, departamento, rol o celular WhatsApp..."
                            className="w-full pl-10 pr-4 py-2 text-xs font-bold bg-zinc-50 border border-zinc-200 rounded-xl focus:bg-white focus:border-amber-500 outline-none"
                        />
                    </div>
                    <select
                        value={deptFilter}
                        onChange={(e) => setDeptFilter(e.target.value)}
                        className="px-3 py-2 text-xs font-bold bg-zinc-50 border border-zinc-200 rounded-xl text-zinc-800"
                    >
                        <option value="TODOS">🏢 Todos los Departamentos</option>
                        {availableDeptGroups.map(d => (
                            <option key={d} value={d}>🏢 {d}</option>
                        ))}
                    </select>
                </div>

                <div className="flex flex-wrap gap-1.5">
                    {[
                        { id: 'TODOS', label: `Todos (${categoryCounts.TODOS})` },
                        { id: 'DIRECCION_RH', label: `👑 Dirección / RH / Admin (${categoryCounts.DIRECCION_RH})` },
                        { id: 'MEDICOS', label: `🩺 Médicos (${categoryCounts.MEDICOS})` },
                        { id: 'DEPARTAMENTOS', label: `🏢 Departamentos (${categoryCounts.DEPARTAMENTOS})` },
                        { id: 'CHOFERES', label: `🚌 Choferes (${categoryCounts.CHOFERES})` },
                        { id: 'OPERACION_SOPORTE', label: `🦺 Seguridad / Caseta / Camp. (${categoryCounts.OPERACION_SOPORTE})` },
                        { id: 'CONTRATISTAS', label: `👷 Contratistas (${categoryCounts.CONTRATISTAS})` },
                        { id: 'CON_WHATSAPP', label: `📱 Con WhatsApp Activo (${categoryCounts.CON_WHATSAPP})` },
                    ].map(tab => (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                                setCategoryFilter(tab.id as any)
                                if (tab.id !== 'DEPARTAMENTOS' && tab.id !== 'TODOS') setDeptFilter('TODOS')
                            }}
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer border ${
                                categoryFilter === tab.id
                                    ? 'bg-zinc-900 text-amber-400 border-zinc-900 shadow-xs'
                                    : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* LISTADO ORGANIZADO EN SECCIONES (CHOFERES CON CHOFERES, MÉDICOS CON MÉDICOS, MINA CON MINA, ETC.) */}
            {loading ? (
                <div className="bg-white rounded-2xl border border-zinc-200 p-12 text-center text-sm font-bold text-zinc-400">
                    Cargando catálogo organizado de usuarios...
                </div>
            ) : organizedSections.length === 0 ? (
                <div className="bg-white rounded-2xl border border-zinc-200 p-12 text-center text-sm font-bold text-zinc-400">
                    No se encontraron usuarios con ese filtro.
                </div>
            ) : (
                <div className="space-y-5">
                    {organizedSections.map(section => (
                        <div key={section.key} className="bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-hidden">
                            <div className="px-5 py-3 bg-zinc-900 text-white flex items-center justify-between">
                                <h3 className="text-xs sm:text-sm font-black uppercase tracking-wide text-amber-400">
                                    {section.title}
                                </h3>
                                <span className="text-[11px] font-mono font-black bg-zinc-800 text-zinc-200 px-2.5 py-0.5 rounded-full">
                                    {section.items.length} usuario(s)
                                </span>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="min-w-full divide-y divide-zinc-200">
                                    <thead className="bg-zinc-50 text-zinc-500">
                                        <tr>
                                            <th className="px-5 py-2.5 text-left text-[10px] font-black uppercase tracking-wider">Usuario / Celular WhatsApp</th>
                                            <th className="px-5 py-2.5 text-left text-[10px] font-black uppercase tracking-wider">Rol de Acceso</th>
                                            <th className="px-5 py-2.5 text-left text-[10px] font-black uppercase tracking-wider">Departamento / Permisos</th>
                                            <th className="px-5 py-2.5 text-right text-[10px] font-black uppercase tracking-wider">Acciones</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-zinc-100 bg-white">
                                        {section.items.map(u => {
                                            const isChofer = u.rol === 'Chofer' || (u.rol && u.rol.toLowerCase().includes('chofer')) || (u.nombre_completo && u.nombre_completo.toLowerCase().includes('(chofer)'))
                                            const isEditingQuickPhone = quickPhoneUserId === u.id
                                            return (
                                                <tr key={u.id} className="hover:bg-zinc-50 transition-colors">
                                                    <td className="px-5 py-3.5">
                                                        <div className="flex items-start gap-3">
                                                            <div className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 font-black text-xs ${
                                                                isChofer ? 'bg-amber-100 text-amber-900 border border-amber-300' :
                                                                u.rol === 'Médico' || u.rol === 'Jefe Médico' ? 'bg-emerald-100 text-emerald-900 border border-emerald-300' :
                                                                'bg-zinc-100 text-zinc-700'
                                                            }`}>
                                                                {isChofer ? <Bus className="w-4 h-4" /> : u.rol?.toLowerCase().includes('médic') ? <Stethoscope className="w-4 h-4" /> : <UserIcon className="w-4 h-4" />}
                                                            </div>
                                                            <div className="min-w-0">
                                                                <div className="text-sm font-black text-zinc-900 leading-tight">
                                                                    {u.nombre_completo || 'Sin nombre'}
                                                                </div>
                                                                {u.email && <div className="text-[11px] font-mono text-zinc-400">{u.email}</div>}

                                                                {isEditingQuickPhone ? (
                                                                    <div className="mt-1.5 flex items-center gap-1.5">
                                                                        <input
                                                                            type="tel"
                                                                            value={quickPhoneValue}
                                                                            onChange={e => setQuickPhoneValue(e.target.value)}
                                                                            placeholder="10 dígitos (vacío = quitar)"
                                                                            className="w-44 text-[11px] font-mono font-bold px-2 py-1 border border-emerald-400 rounded-lg bg-emerald-50/40"
                                                                        />
                                                                        <button
                                                                            type="button"
                                                                            disabled={savingQuickPhone}
                                                                            onClick={() => handleSaveQuickPhone(u.id)}
                                                                            className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black inline-flex items-center gap-1 cursor-pointer"
                                                                        >
                                                                            <Save className="w-3 h-3" />
                                                                            <span>Guardar</span>
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setQuickPhoneUserId(null)}
                                                                            className="px-2 py-1 rounded-lg bg-zinc-200 text-zinc-700 text-[10px] font-bold cursor-pointer"
                                                                        >
                                                                            ✕
                                                                        </button>
                                                                    </div>
                                                                ) : (
                                                                    <div className="mt-1 flex items-center gap-1.5">
                                                                        {u.telefono_consultorio ? (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    setQuickPhoneUserId(u.id)
                                                                                    setQuickPhoneValue(u.telefono_consultorio || '')
                                                                                }}
                                                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[10px] font-mono font-bold cursor-pointer"
                                                                                title="Clic para editar o quitar celular WhatsApp"
                                                                            >
                                                                                <Phone className="w-3 h-3" />
                                                                                <span>WhatsApp: {u.telefono_consultorio}</span>
                                                                            </button>
                                                                        ) : (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    setQuickPhoneUserId(u.id)
                                                                                    setQuickPhoneValue('')
                                                                                }}
                                                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-50 hover:bg-emerald-50 border border-zinc-200 hover:border-emerald-300 text-zinc-500 hover:text-emerald-800 text-[10px] font-bold cursor-pointer"
                                                                            >
                                                                                <Phone className="w-3 h-3" />
                                                                                <span>+ Agregar celular WhatsApp</span>
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="px-5 py-3.5 whitespace-nowrap">
                                                        <span className={`inline-flex items-center px-3 py-1 rounded-lg text-xs font-black ${
                                                            isChofer ? 'bg-amber-100 text-amber-900 border border-amber-300 shadow-xs' :
                                                            u.rol === 'Superintendente' ? 'bg-purple-100 text-purple-900 border border-purple-300' :
                                                            u.rol === 'Administrativo' || u.rol === 'Administrador' ? 'bg-zinc-900 text-white shadow-xs' :
                                                            u.rol === 'Recursos Humanos' ? 'bg-blue-100 text-blue-900 border border-blue-300' :
                                                            u.rol === 'Jefe Médico' ? 'bg-emerald-100 text-emerald-900 border border-emerald-300' :
                                                            u.rol === 'Médico' ? 'bg-teal-100 text-teal-900 border border-teal-300' :
                                                            'bg-zinc-100 text-zinc-800'
                                                        }`}>
                                                            {isChofer ? <Truck className="w-3 h-3 mr-1 text-amber-700" /> : <Shield className="w-3 h-3 mr-1" />}
                                                            {isChofer ? 'Chofer' : u.rol}
                                                        </span>
                                                    </td>
                                                    <td className="px-5 py-3.5 whitespace-nowrap text-xs text-zinc-500">
                                                        {u.cat_departamentos?.departamento ? (
                                                            <span className="font-bold text-zinc-800">{u.cat_departamentos.departamento}</span>
                                                        ) : isChofer ? (
                                                            <span className="text-amber-800 font-bold text-xs bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                                                                Movilidad y Transporte
                                                            </span>
                                                        ) : u.departamentos_autorizados && u.departamentos_autorizados.length > 0 ? (
                                                            <span className="text-emerald-700 font-bold text-xs">{u.departamentos_autorizados.length} Área(s) Autorizada(s)</span>
                                                        ) : (
                                                            <span className="text-zinc-400 italic text-xs">Acceso General</span>
                                                        )}
                                                    </td>
                                                    <td className="px-5 py-3.5 whitespace-nowrap text-right text-xs font-bold">
                                                        <div className="flex gap-2 justify-end">
                                                            <button 
                                                                onClick={() => handleStartEdit(u)}
                                                                className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
                                                                title="Editar Usuario, Correo, Rol o Contraseña"
                                                            >
                                                                <Edit2 className="w-3.5 h-3.5 text-amber-600" />
                                                                <span>Editar</span>
                                                            </button>
                                                            <button 
                                                                onClick={() => handleDeleteUser(u.id, u.nombre_completo)}
                                                                className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
                                                                title="Eliminar Usuario"
                                                            >
                                                                <Trash2 className="w-3.5 h-3.5" />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* Create/Edit Modal */}
            {(isCreating || isEditing) && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-zinc-200">
                        <div className="p-5 bg-zinc-900 text-white flex justify-between items-center">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-xl bg-amber-500 text-black flex items-center justify-center font-black">
                                    {isEditing ? <Edit2 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                                </div>
                                <h3 className="text-base font-black uppercase tracking-wide">
                                    {isEditing ? 'Editar Usuario y Credenciales' : 'Crear Nuevo Usuario'}
                                </h3>
                            </div>
                            <button 
                                onClick={() => {
                                    setIsCreating(false)
                                    setIsEditing(false)
                                }} 
                                className="text-zinc-400 hover:text-white transition-colors"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        
                        <form onSubmit={handleSubmit} className="p-6 space-y-4">
                            {errorMsg && (
                                <div className="p-3 bg-rose-50 text-rose-700 text-xs font-bold rounded-xl border border-rose-200">
                                    {errorMsg}
                                </div>
                            )}
                            {successMsg && (
                                <div className="p-3 bg-emerald-50 text-emerald-700 text-xs font-bold rounded-xl border border-emerald-200 flex items-center gap-2">
                                    <CheckCircle2 className="w-4 h-4" />
                                    <span>{successMsg}</span>
                                </div>
                            )}

                            {/* Nombre Completo */}
                            <div>
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Nombre Completo</label>
                                <div className="relative">
                                    <UserIcon className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                                    <input 
                                        required 
                                        type="text" 
                                        value={formData.nombre_completo} 
                                        onChange={e => setFormData({...formData, nombre_completo: e.target.value})} 
                                        className="pl-10 w-full text-xs font-bold bg-zinc-50 border border-zinc-300 rounded-xl py-2.5 focus:bg-white focus:ring-amber-500 focus:border-amber-500" 
                                        placeholder="Ej. Adalberto Pinales"
                                    />
                                </div>
                            </div>

                            {/* Correo Electrónico */}
                            <div>
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Correo Electrónico (Login)</label>
                                <div className="relative">
                                    <Mail className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                                    <input 
                                        required={!isEditing} 
                                        type="email" 
                                        value={formData.email} 
                                        onChange={e => setFormData({...formData, email: e.target.value})} 
                                        className="pl-10 w-full text-xs font-bold bg-zinc-50 border border-zinc-300 rounded-xl py-2.5 focus:bg-white focus:ring-amber-500 focus:border-amber-500 font-mono" 
                                        placeholder="ejemplo@bacis.com" 
                                    />
                                </div>
                            </div>

                            {/* Celular WhatsApp para Bot Bacís */}
                            <div>
                                <label className="block text-xs font-bold text-emerald-800 uppercase mb-1">
                                    📱 Celular WhatsApp Autorizado (Opcional — Para Asistente Bot)
                                </label>
                                <div className="relative">
                                    <Phone className="absolute left-3 top-2.5 h-4 w-4 text-emerald-600" />
                                    <input 
                                        type="tel" 
                                        value={formData.telefono_consultorio} 
                                        onChange={e => setFormData({...formData, telefono_consultorio: e.target.value})} 
                                        className="pl-10 w-full text-xs font-bold bg-emerald-50/40 border border-emerald-300 rounded-xl py-2.5 focus:bg-white focus:ring-emerald-500 focus:border-emerald-500 font-mono" 
                                        placeholder="Ej. 6181234567 (10 dígitos — si está vacío el bot no le contesta)" 
                                    />
                                </div>
                                <p className="text-[10px] text-zinc-500 mt-1">
                                    Al guardar el número aquí, el Bot de WhatsApp reconocerá automáticamente el rol y departamento de este usuario.
                                </p>
                            </div>

                            {/* Contraseña con Toggle de Ver/Ocultar */}
                            <div>
                                <div className="flex justify-between items-center mb-1">
                                    <label className="block text-xs font-bold text-zinc-700 uppercase">
                                        {isEditing ? 'Nueva Contraseña (Opcional)' : 'Contraseña de Acceso'}
                                    </label>
                                    <button
                                        type="button"
                                        onClick={() => setShowModalPassword(!showModalPassword)}
                                        className="text-[10px] text-amber-600 hover:text-amber-700 font-bold flex items-center gap-1"
                                    >
                                        {showModalPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                        <span>{showModalPassword ? 'Ocultar' : 'Ver contraseña'}</span>
                                    </button>
                                </div>
                                <div className="relative">
                                    <Lock className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                                    <input 
                                        required={!isEditing} 
                                        type={showModalPassword ? 'text' : 'password'} 
                                        placeholder={isEditing ? "Dejar en blanco para conservar la actual..." : "Mínimo 6 caracteres (ej. Bacis2026!)"} 
                                        value={formData.password} 
                                        onChange={e => setFormData({...formData, password: e.target.value})} 
                                        className="pl-10 pr-10 w-full text-xs font-bold bg-zinc-50 border border-zinc-300 rounded-xl py-2.5 focus:bg-white focus:ring-amber-500 focus:border-amber-500 font-mono" 
                                    />
                                </div>
                            </div>

                            {/* Rol */}
                            <div>
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Rol y Permisos</label>
                                <div className="relative">
                                    <Shield className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                                    <select 
                                        required 
                                        value={formData.rol} 
                                        onChange={e => setFormData({...formData, rol: e.target.value})} 
                                        className="pl-10 w-full text-xs font-bold bg-zinc-50 border border-zinc-300 rounded-xl py-2.5 focus:bg-white focus:ring-amber-500 focus:border-amber-500 appearance-none"
                                    >
                                        <option value="Chofer">🚌 Chofer (Acceso Exclusivo a Rutas, Checklists y QR)</option>
                                        <option value="Recursos Humanos">👥 Recursos Humanos (RH)</option>
                                        <option value="Jefe de RH Unidad">🏛️ Jefe de RH Unidad (Autorizador Paso 1 Movimientos)</option>
                                        <option value="Superintendente de RH Corporativo">👑 Superintendente de RH Corporativo (Autorizador Paso 2 Movimientos)</option>
                                        <option value="Sindicato">🤝 Sindicato / Escalafón (Convocatorias y Seguimiento)</option>
                                        <option value="Administrador">👑 Administrador (Control Total)</option>
                                        <option value="Superintendente">Superintendente</option>
                                        <option value="Jefe de Departamento">Jefe de Departamento</option>
                                        <option value="Supervisor">Supervisor</option>
                                        <option value="Médico">🩺 Médico (Módulo Médico y Consultas)</option>
                                        <option value="Jefe Médico">🩺 Jefe Médico (Firma Autorización en Pases)</option>
                                        <option value="Encargado de Campamento y Comedor">🏕️ Encargado de Campamento y Comedor</option>
                                        <option value="Seguridad Industrial">🦺 Seguridad Industrial (Inducciones y Requisitos)</option>
                                        <option value="Caseta">🪪 Caseta (Solo Credenciales QR Entrada/Salida)</option>
                                        <option value="Contratista">👷 Contratista (Portal Individual de Empresa)</option>
                                    </select>
                                </div>
                            </div>

                            {formData.rol === 'Contratista' && (
                                <div className="animate-in slide-in-from-top-2">
                                    <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Empresa Contratista Vinculada</label>
                                    <select
                                        value={formData.id_empresa_contratista}
                                        onChange={e => setFormData({ ...formData, id_empresa_contratista: e.target.value })}
                                        className="w-full text-xs font-bold bg-orange-50 border border-orange-300 rounded-xl py-2.5 px-3 focus:bg-white focus:ring-orange-500 focus:border-orange-500"
                                    >
                                        <option value="">-- Seleccione Empresa Contratista (o créela en Contratistas) --</option>
                                        {empresasContratistas.map(emp => (
                                            <option key={emp.id_empresa} value={emp.id_empresa}>
                                                {emp.razon_social} ({emp.rfc})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            
                            {['Jefe de Departamento', 'Superintendente', 'Supervisor'].includes(formData.rol) && (
                                <div className="space-y-3 animate-in slide-in-from-top-2">
                                    <div>
                                        <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">
                                            Departamento Principal Asignado
                                        </label>
                                        <select
                                            value={formData.id_departamento}
                                            onChange={(e) => {
                                                const dId = e.target.value
                                                const currentAuth = formData.departamentos_autorizados || []
                                                const nextAuth = dId && !currentAuth.includes(dId) ? [...currentAuth, dId] : currentAuth
                                                setFormData({
                                                    ...formData,
                                                    id_departamento: dId,
                                                    departamentos_autorizados: nextAuth,
                                                })
                                            }}
                                            className="w-full text-xs font-bold bg-zinc-50 border border-zinc-300 rounded-xl py-2.5 px-3"
                                        >
                                            <option value="">-- Seleccione su Departamento Principal --</option>
                                            {departamentos.map((d) => (
                                                <option key={d.id_departamento} value={d.id_departamento}>
                                                    🏢 {d.departamento}
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-zinc-700 uppercase mb-2">
                                            Departamentos Autorizados a Visualizar (Pases Médicos, Acompañantes y Contratistas)
                                        </label>
                                        <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3 max-h-40 overflow-y-auto grid grid-cols-2 gap-2">
                                            {departamentos.map(d => {
                                                const isChecked = formData.departamentos_autorizados.includes(d.id_departamento) || String(formData.id_departamento) === String(d.id_departamento);
                                                return (
                                                    <label key={d.id_departamento} className="flex items-center space-x-2 cursor-pointer hover:bg-zinc-100 p-1.5 rounded-lg transition-colors">
                                                        <input 
                                                            type="checkbox"
                                                            checked={isChecked}
                                                            onChange={(e) => {
                                                                if (e.target.checked) {
                                                                    setFormData({...formData, departamentos_autorizados: [...formData.departamentos_autorizados, d.id_departamento]})
                                                                } else {
                                                                    setFormData({...formData, departamentos_autorizados: formData.departamentos_autorizados.filter(id => id !== d.id_departamento)})
                                                                }
                                                            }}
                                                            className="w-4 h-4 text-black border-zinc-300 rounded focus:ring-black"
                                                        />
                                                        <span className="text-xs text-zinc-700 font-bold truncate">{d.departamento}</span>
                                                    </label>
                                                )
                                            })}
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div className="pt-3 flex justify-end space-x-3 border-t border-zinc-100">
                                <button 
                                    type="button" 
                                    onClick={() => {
                                        setIsCreating(false)
                                        setIsEditing(false)
                                    }} 
                                    className="px-4 py-2 text-xs font-bold text-zinc-600 hover:text-black rounded-xl"
                                >
                                    Cancelar
                                </button>
                                <button 
                                    type="submit" 
                                    disabled={saving} 
                                    className="px-6 py-2.5 text-xs bg-black hover:bg-zinc-800 text-white font-black rounded-xl shadow-md disabled:opacity-50 transition-all"
                                >
                                    {saving ? 'Guardando...' : (isEditing ? 'Guardar Cambios' : 'Crear Usuario')}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal: Accesos de Departamentos Generados */}
            {seededDeptAccounts && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden border border-zinc-200 max-h-[88vh] flex flex-col">
                        <div className="p-5 bg-zinc-900 text-white flex justify-between items-center shrink-0">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-xl bg-emerald-500 text-black flex items-center justify-center font-black">
                                    <Building className="w-4 h-4" />
                                </div>
                                <div>
                                    <h3 className="text-sm font-black uppercase tracking-wide">
                                        {seededModalTitle} ({seededDeptAccounts.length})
                                    </h3>
                                    <p className="text-[11px] text-zinc-400">
                                        Cada usuario ingresa en el portal correspondiente para revisar su bandeja de autorizaciones y movimientos asignados.
                                    </p>
                                </div>
                            </div>
                            <button onClick={() => setSeededDeptAccounts(null)} className="text-zinc-400 hover:text-white">
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-5 overflow-y-auto space-y-4 text-xs">
                            <div className="border border-zinc-200 rounded-2xl overflow-hidden">
                                <table className="min-w-full divide-y divide-zinc-200">
                                    <thead className="bg-zinc-100 text-zinc-700 font-black uppercase text-[10px]">
                                        <tr>
                                            <th className="px-4 py-2.5 text-left">Departamento</th>
                                            <th className="px-4 py-2.5 text-left">Usuario / Correo</th>
                                            <th className="px-4 py-2.5 text-left">Contraseña</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-zinc-100 font-mono">
                                        {seededDeptAccounts.map((acc, idx) => (
                                            <tr key={idx} className="hover:bg-zinc-50">
                                                <td className="px-4 py-2.5 font-sans font-black text-zinc-900">{acc.departamento}</td>
                                                <td className="px-4 py-2.5 font-bold text-blue-700">{acc.email}</td>
                                                <td className="px-4 py-2.5 font-bold text-zinc-800">{acc.password}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        const text = seededDeptAccounts
                                            .map((a) => `Departamento: ${a.departamento} | Usuario: ${a.email} | Contraseña: ${a.password}`)
                                            .join('\n')
                                        navigator.clipboard.writeText(text)
                                        alert('✅ Lista de accesos de departamentos copiada al portapapeles.')
                                    }}
                                    className="px-4 py-2.5 bg-zinc-900 hover:bg-black text-amber-400 font-black rounded-xl"
                                >
                                    Copiar Lista de Accesos
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSeededDeptAccounts(null)}
                                    className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl"
                                >
                                    Entendido
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
