'use client'

import { useState, useEffect, useMemo } from 'react'
import { supabase } from '@/utils/supabase/client'
import { startOfMonth, endOfMonth, eachDayOfInterval, format, addMonths, subMonths } from 'date-fns'
import { es } from 'date-fns/locale'
import { calculateDailyStatus, computeRosterProjection, parseRolPattern, ActiveEsquema } from '@/utils/rosterLogic'
import { canonicalizeDepartment, getEmployeeRegimenClassification, isMergedGhostEmployee } from '@/utils/dataNormalization'
import * as XLSX from 'xlsx'
import { Download, ChevronLeft, ChevronRight, Loader2, Filter, Search, CalendarClock, X, Save } from 'lucide-react'

function isEmployeeQuincenalOrStaff(emp: any, resolvedPuesto: string, resolvedDept: string, regimenCode: string): boolean {
    if (regimenCode === 'QUINCENAL_CONFIANZA') return true
    if (String(emp?.tipo_nomina || '').toUpperCase().includes('QUINCENAL')) return true
    const combined = `${resolvedPuesto} ${resolvedDept}`.toUpperCase()
    const staffKeywords = [
        'SUPERINTENDENTE', 'GERENTE', 'DIRECTOR', 'SUBDIRECTOR', 'JEFE',
        'INGENIERO', 'COORDINADOR', 'SUPERVISOR', 'CONTADOR', 'MEDICO',
        'MÉDICO', 'ENCARGADO', 'AUXILIAR R.H.', 'ANALISTA', 'SISTEMAS', 'ADMINISTRADOR'
    ]
    return staffKeywords.some(k => combined.includes(k))
}

export default function CalendarPage() {
    const [currentDate, setCurrentDate] = useState(new Date())
    const [employees, setEmployees] = useState<any[]>([])
    const [rolesCatalog, setRolesCatalog] = useState<any[]>([])
    const [loading, setLoading] = useState(true)

    const [regimenView, setRegimenView] = useState<'QUINCENAL' | 'CON_ROL' | 'TODOS' | 'SEMANAL'>('QUINCENAL')
    const [statusTodayFilter, setStatusTodayFilter] = useState<'TODOS' | 'LABORANDO' | 'DESCANSO' | 'INCIDENCIA' | 'SIN_ROL'>('TODOS')
    const [selectedDept, setSelectedDept] = useState<string>('TODOS')
    const [searchQuery, setSearchQuery] = useState('')

    const [editingEmp, setEditingEmp] = useState<any | null>(null)
    const [rolForm, setRolForm] = useState({
        tipo_rol_patron: '20x10',
        fecha_inicio: new Date().toISOString().split('T')[0],
        marcarQuincenal: true,
    })
    const [savingRol, setSavingRol] = useState(false)

    useEffect(() => {
        fetchData()
    }, [currentDate])

    async function fetchData() {
        setLoading(true)
        const [empsRes, rolesRes] = await Promise.all([
            supabase
                .from('empleados')
                .select(`
                    *,
                    empleado_roles(
                        fecha_inicio,
                        cat_tipos_rol(id_tipo_rol, tipo_rol, dias_trabajo, dias_descanso)
                    ),
                    empleado_turnos(
                        fecha_inicio,
                        turnos(nombre)
                    ),
                    empleado_incidencias(
                        id_incidencia,
                        fecha_inicio, fecha_fin,
                        cat_tipos_incidencia(tipo_incidencia)
                    ),
                    empleado_adscripciones(
                        id_departamento,
                        cat_departamentos(departamento),
                        cat_puestos(puesto),
                        fecha_inicio
                    )
                `)
                .eq('estado_empleado', 'Activo')
                .order('apellido_paterno'),
            supabase.from('cat_tipos_rol').select('*').eq('activo', true).order('tipo_rol'),
        ])

        setRolesCatalog(rolesRes.data || [])

        if (empsRes.error) {
            console.error('Error fetching employees for calendar:', empsRes.error)
            setLoading(false)
            return
        }

        const todayRef = new Date()

        const processed = (empsRes.data || [])
            .filter((e: any) => !isMergedGhostEmployee(e))
            .map((emp: any) => {
                const roles = [...(emp.empleado_roles || [])].sort(
                    (a: any, b: any) => new Date(b.fecha_inicio).getTime() - new Date(a.fecha_inicio).getTime()
                )
                const activeRole = roles[0]

                const turnos = [...(emp.empleado_turnos || [])].sort(
                    (a: any, b: any) => new Date(b.fecha_inicio).getTime() - new Date(a.fecha_inicio).getTime()
                )
                const activeTurno = turnos[0]

                let activeEsquema: ActiveEsquema | null = null
                if (activeRole && activeTurno) {
                    activeEsquema =
                        new Date(activeRole.fecha_inicio) >= new Date(activeTurno.fecha_inicio)
                            ? { tipo: 'rol', data: activeRole }
                            : { tipo: 'turno', data: activeTurno }
                } else if (activeRole) {
                    activeEsquema = { tipo: 'rol', data: activeRole }
                } else if (activeTurno) {
                    activeEsquema = { tipo: 'turno', data: activeTurno }
                } else if (emp.rol_tipo && emp.fecha_inicio_rol) {
                    const parsed = parseRolPattern(emp.rol_tipo)
                    if (parsed) {
                        activeEsquema = {
                            tipo: 'rol',
                            data: {
                                fecha_inicio: emp.fecha_inicio_rol,
                                cat_tipos_rol: parsed,
                            },
                        }
                    }
                }

                const adscripciones = [...(emp.empleado_adscripciones || [])].sort(
                    (a: any, b: any) => new Date(b.fecha_inicio || 0).getTime() - new Date(a.fecha_inicio || 0).getTime()
                )
                const currentAdscription = adscripciones[0]
                const rawDept = emp.departamento || currentAdscription?.cat_departamentos?.departamento || ''
                const resolvedDept = canonicalizeDepartment(rawDept).officialName
                const resolvedPuesto = emp.puesto || currentAdscription?.cat_puestos?.puesto || 'General'
                const regimen = getEmployeeRegimenClassification({
                    ...emp,
                    puesto: resolvedPuesto,
                    departamento: resolvedDept,
                })
                const isQuincenal = isEmployeeQuincenalOrStaff(emp, resolvedPuesto, resolvedDept, regimen.code)
                const incidents = emp.empleado_incidencias || []
                const projection = computeRosterProjection(activeEsquema, incidents, todayRef)

                return {
                    ...emp,
                    activeEsquema,
                    departmentName: resolvedDept,
                    resolvedPuesto,
                    regimen,
                    isQuincenal,
                    incidents,
                    projection,
                }
            })

        setEmployees(processed)
        setLoading(false)
    }

    const availableDepartments = useMemo(() => {
        const set = new Set<string>()
        employees.forEach(e => {
            if (e.departmentName && e.departmentName !== 'Sin Asignar') set.add(e.departmentName)
        })
        return Array.from(set).sort((a, b) => a.localeCompare(b))
    }, [employees])

    const counts = useMemo(() => {
        const base = employees.filter(emp => {
            if (regimenView === 'QUINCENAL') return emp.isQuincenal
            if (regimenView === 'CON_ROL') return Boolean(emp.activeEsquema)
            if (regimenView === 'SEMANAL') return !emp.isQuincenal
            return true
        })
        return {
            totalQuincenal: employees.filter(e => e.isQuincenal).length,
            totalConRol: employees.filter(e => Boolean(e.activeEsquema)).length,
            totalSemanal: employees.filter(e => !e.isQuincenal).length,
            totalAll: employees.length,
            laborando: base.filter(e => e.projection.todayStatus.status === 'Laborando').length,
            descanso: base.filter(e => e.projection.todayStatus.status === 'Descanso').length,
            incidencia: base.filter(e => e.projection.todayStatus.status === 'Incidencia').length,
            sinRol: base.filter(e => e.projection.todayStatus.status === 'Sin Rol').length,
        }
    }, [employees, regimenView])

    const filteredEmployees = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return employees.filter(emp => {
            if (regimenView === 'QUINCENAL' && !emp.isQuincenal) return false
            if (regimenView === 'CON_ROL' && !emp.activeEsquema) return false
            if (regimenView === 'SEMANAL' && emp.isQuincenal) return false
            if (selectedDept !== 'TODOS' && emp.departmentName !== selectedDept) return false

            const st = emp.projection.todayStatus.status
            if (statusTodayFilter === 'LABORANDO' && st !== 'Laborando') return false
            if (statusTodayFilter === 'DESCANSO' && st !== 'Descanso') return false
            if (statusTodayFilter === 'INCIDENCIA' && st !== 'Incidencia') return false
            if (statusTodayFilter === 'SIN_ROL' && st !== 'Sin Rol') return false

            if (!q) return true
            const hay = `${emp.nombre || ''} ${emp.apellido_paterno || ''} ${emp.apellido_materno || ''} ${emp.numero_empleado || ''} ${emp.departmentName || ''} ${emp.resolvedPuesto || ''}`.toLowerCase()
            return hay.includes(q)
        })
    }, [employees, regimenView, selectedDept, statusTodayFilter, searchQuery])

    const handleOpenQuickAssign = (emp: any) => {
        const currentPattern =
            emp.activeEsquema?.tipo === 'rol' && emp.activeEsquema?.data?.cat_tipos_rol
                ? `${emp.activeEsquema.data.cat_tipos_rol.dias_trabajo}x${emp.activeEsquema.data.cat_tipos_rol.dias_descanso}`
                : emp.rol_tipo || '20x10'
        const currentStart =
            emp.activeEsquema?.data?.fecha_inicio ||
            emp.fecha_inicio_rol ||
            new Date().toISOString().split('T')[0]

        setRolForm({
            tipo_rol_patron: currentPattern,
            fecha_inicio: String(currentStart).split('T')[0],
            marcarQuincenal: Boolean(emp.isQuincenal),
        })
        setEditingEmp(emp)
    }

    const handleSaveQuickRol = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!editingEmp) return
        const parsed = parseRolPattern(rolForm.tipo_rol_patron)
        if (!parsed) {
            alert('Formato de rol inválido. Usa un formato como 20x10, 14x7, 15x15 o 6x1.')
            return
        }

        setSavingRol(true)
        try {
            let rolRow = rolesCatalog.find(
                r => Number(r.dias_trabajo) === parsed.dias_trabajo && Number(r.dias_descanso) === parsed.dias_descanso
            )
            if (!rolRow) {
                const { data: created, error: createErr } = await supabase
                    .from('cat_tipos_rol')
                    .insert([{
                        tipo_rol: parsed.tipo_rol,
                        dias_trabajo: parsed.dias_trabajo,
                        dias_descanso: parsed.dias_descanso,
                        descripcion: `Rol ${parsed.tipo_rol} (${parsed.dias_trabajo} días trabajo x ${parsed.dias_descanso} descanso)`,
                        activo: true,
                    }])
                    .select()
                    .single()
                if (createErr) throw createErr
                rolRow = created
            }

            const { error: rolErr } = await supabase
                .from('empleado_roles')
                .upsert({
                    id_empleado: editingEmp.id_empleado,
                    fecha_inicio: rolForm.fecha_inicio,
                    id_tipo_rol: rolRow.id_tipo_rol,
                    fecha_fin: null,
                })
            if (rolErr) throw rolErr

            await supabase
                .from('empleados')
                .update({
                    rol_tipo: parsed.tipo_rol,
                    fecha_inicio_rol: rolForm.fecha_inicio,
                })
                .eq('id_empleado', editingEmp.id_empleado)

            if (rolForm.marcarQuincenal) {
                await supabase
                    .from('empleados')
                    .update({ tipo_nomina: 'QUINCENAL' })
                    .eq('id_empleado', editingEmp.id_empleado)
            }

            setEditingEmp(null)
            await fetchData()
        } catch (err: any) {
            alert('Error guardando rol del empleado: ' + err.message)
        } finally {
            setSavingRol(false)
        }
    }

    const daysInMonth = eachDayOfInterval({
        start: startOfMonth(currentDate),
        end: endOfMonth(currentDate),
    })

    const handlePrevMonth = () => setCurrentDate(subMonths(currentDate, 1))
    const handleNextMonth = () => setCurrentDate(addMonths(currentDate, 1))

    const exportToExcel = () => {
        const data = filteredEmployees.map(emp => {
            const row: any = {
                'No.': emp.numero_empleado,
                'Nombre': `${emp.nombre} ${emp.apellido_paterno} ${emp.apellido_materno || ''}`.trim(),
                'Régimen': emp.isQuincenal ? 'Quincenal / Staff' : emp.regimen.label,
                'Departamento': emp.departmentName || 'N/A',
                'Puesto': emp.resolvedPuesto || 'General',
                'Esquema': emp.projection.esquemaLabel,
                'Estatus Hoy': emp.projection.todayStatus.status,
                'Próximo Cambio': emp.projection.nextTransitionLabel,
            }

            daysInMonth.forEach(day => {
                const status = calculateDailyStatus(day, emp.activeEsquema, emp.incidents)
                const dateKey = format(day, 'yyyy-MM-dd')
                row[dateKey] = status.label
            })
            return row
        })

        const ws = XLSX.utils.json_to_sheet(data)
        const wb = XLSX.utils.book_new()
        XLSX.utils.book_append_sheet(wb, ws, 'Calendario_Personal')
        XLSX.writeFile(wb, `Calendario_${regimenView}_${format(currentDate, 'MMMM_yyyy', { locale: es })}.xlsx`)
    }

    return (
        <div className="p-4 sm:p-6 max-w-[1650px] mx-auto space-y-5 pb-20">
            {/* HEADER */}
            <div className="bg-zinc-950 text-white rounded-3xl p-5 sm:p-6 border border-zinc-800 shadow-lg flex flex-col lg:flex-row justify-between lg:items-center gap-4">
                <div>
                    <span className="text-[10px] font-mono font-black uppercase tracking-widest text-amber-400">
                        Calendario Operativo Conectado al Bot de WhatsApp • Control de Roles y Regresos
                    </span>
                    <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight">
                        Calendario de Roles — Personal Quincenal y Operativo
                    </h1>
                    <p className="text-xs text-zinc-400 mt-1">
                        Visualiza quién está <strong>Trabajando hoy</strong>, quién está en <strong>Descanso</strong>, cuándo salen y cuándo regresan a la unidad. Cualquier rol que asignes aquí lo responde en vivo el <strong>Bot de WhatsApp</strong>.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-2 bg-zinc-900 p-1.5 rounded-xl border border-zinc-800">
                        <button onClick={handlePrevMonth} className="p-1.5 hover:bg-zinc-800 rounded-lg cursor-pointer">
                            <ChevronLeft className="w-4 h-4 text-amber-400" />
                        </button>
                        <span className="font-black text-xs text-white min-w-[130px] text-center capitalize">
                            {format(currentDate, 'MMMM yyyy', { locale: es })}
                        </span>
                        <button onClick={handleNextMonth} className="p-1.5 hover:bg-zinc-800 rounded-lg cursor-pointer">
                            <ChevronRight className="w-4 h-4 text-amber-400" />
                        </button>
                    </div>

                    <button
                        onClick={exportToExcel}
                        className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 rounded-xl font-black text-xs transition-colors shadow-sm cursor-pointer"
                    >
                        <Download className="w-4 h-4" />
                        <span>Exportar Excel</span>
                    </button>
                </div>
            </div>

            {/* TARJETAS KPI CLICABLES */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <button
                    type="button"
                    onClick={() => setStatusTodayFilter('TODOS')}
                    className={`p-3.5 rounded-2xl border-2 text-left cursor-pointer transition-all ${
                        statusTodayFilter === 'TODOS' ? 'bg-zinc-900 text-white border-amber-500' : 'bg-white text-zinc-900 border-zinc-200 hover:border-zinc-300'
                    }`}
                >
                    <span className="text-[10px] font-black uppercase text-amber-500 block">Total en Vista</span>
                    <div className="text-2xl font-black mt-0.5">{counts.laborando + counts.descanso + counts.incidencia + counts.sinRol}</div>
                    <span className="text-[11px] opacity-75">Personal seleccionado</span>
                </button>

                <button
                    type="button"
                    onClick={() => setStatusTodayFilter('LABORANDO')}
                    className={`p-3.5 rounded-2xl border-2 text-left cursor-pointer transition-all ${
                        statusTodayFilter === 'LABORANDO' ? 'bg-emerald-950 text-white border-emerald-500' : 'bg-white text-zinc-900 border-zinc-200 hover:border-emerald-300'
                    }`}
                >
                    <span className="text-[10px] font-black uppercase text-emerald-600 block">🟢 Trabajando Hoy</span>
                    <div className="text-2xl font-black mt-0.5">{counts.laborando}</div>
                    <span className="text-[11px] opacity-75">En guardia activa</span>
                </button>

                <button
                    type="button"
                    onClick={() => setStatusTodayFilter('DESCANSO')}
                    className={`p-3.5 rounded-2xl border-2 text-left cursor-pointer transition-all ${
                        statusTodayFilter === 'DESCANSO' ? 'bg-zinc-800 text-white border-zinc-500' : 'bg-white text-zinc-900 border-zinc-200 hover:border-zinc-400'
                    }`}
                >
                    <span className="text-[10px] font-black uppercase text-zinc-500 block">🏖️ En Descanso Hoy</span>
                    <div className="text-2xl font-black mt-0.5">{counts.descanso}</div>
                    <span className="text-[11px] opacity-75">Con fecha de regreso</span>
                </button>

                <button
                    type="button"
                    onClick={() => setStatusTodayFilter('INCIDENCIA')}
                    className={`p-3.5 rounded-2xl border-2 text-left cursor-pointer transition-all ${
                        statusTodayFilter === 'INCIDENCIA' ? 'bg-blue-950 text-white border-blue-500' : 'bg-white text-zinc-900 border-zinc-200 hover:border-blue-300'
                    }`}
                >
                    <span className="text-[10px] font-black uppercase text-blue-600 block">📋 Vacaciones / Incid.</span>
                    <div className="text-2xl font-black mt-0.5">{counts.incidencia}</div>
                    <span className="text-[11px] opacity-75">Ausencia registrada</span>
                </button>

                <button
                    type="button"
                    onClick={() => setStatusTodayFilter('SIN_ROL')}
                    className={`p-3.5 rounded-2xl border-2 text-left cursor-pointer transition-all ${
                        statusTodayFilter === 'SIN_ROL' ? 'bg-amber-950 text-white border-amber-500' : 'bg-white text-zinc-900 border-zinc-200 hover:border-amber-300'
                    }`}
                >
                    <span className="text-[10px] font-black uppercase text-amber-600 block">⚙️ Sin Fecha de Rol</span>
                    <div className="text-2xl font-black mt-0.5">{counts.sinRol}</div>
                    <span className="text-[11px] opacity-75">Falta asignar inicio</span>
                </button>
            </div>

            {/* BARRA DE FILTROS */}
            <div className="bg-white rounded-2xl border border-zinc-200 p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setRegimenView('QUINCENAL')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer border transition-all ${
                            regimenView === 'QUINCENAL'
                                ? 'bg-indigo-700 text-white border-indigo-700 shadow'
                                : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                        }`}
                    >
                        📆 Quincenales / Staff ({counts.totalQuincenal})
                    </button>
                    <button
                        type="button"
                        onClick={() => setRegimenView('CON_ROL')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer border transition-all ${
                            regimenView === 'CON_ROL'
                                ? 'bg-emerald-700 text-white border-emerald-700 shadow'
                                : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                        }`}
                    >
                        🗓️ Con Rol Asignado ({counts.totalConRol})
                    </button>
                    <button
                        type="button"
                        onClick={() => setRegimenView('TODOS')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer border transition-all ${
                            regimenView === 'TODOS'
                                ? 'bg-zinc-900 text-amber-400 border-zinc-900 shadow'
                                : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                        }`}
                    >
                        👥 Todo el Padrón ({counts.totalAll})
                    </button>
                    <button
                        type="button"
                        onClick={() => setRegimenView('SEMANAL')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer border transition-all ${
                            regimenView === 'SEMANAL'
                                ? 'bg-amber-500 text-zinc-950 border-amber-500 shadow'
                                : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                        }`}
                    >
                        🗓️ Semanales ({counts.totalSemanal})
                    </button>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 lg:max-w-xl">
                    <div className="relative flex-1">
                        <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            placeholder="Buscar persona, puesto o ficha..."
                            className="w-full pl-9 pr-3 py-2 text-xs font-bold bg-zinc-50 border border-zinc-200 rounded-xl"
                        />
                    </div>
                    <div className="relative">
                        <select
                            className="pl-8 pr-4 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs font-bold text-zinc-700 appearance-none min-w-[190px]"
                            value={selectedDept}
                            onChange={e => setSelectedDept(e.target.value)}
                        >
                            <option value="TODOS">Todos los departamentos</option>
                            {availableDepartments.map(d => (
                                <option key={d} value={d}>{d}</option>
                            ))}
                        </select>
                        <Filter className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-zinc-400 pointer-events-none" />
                    </div>
                </div>
            </div>

            {/* TABLA DEL CALENDARIO */}
            {loading ? (
                <div className="flex justify-center p-12 bg-white rounded-2xl border border-zinc-200">
                    <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
                </div>
            ) : (
                <div className="bg-white border border-zinc-200 rounded-2xl shadow-sm overflow-x-auto">
                    <table className="w-full border-collapse">
                        <thead>
                            <tr className="bg-zinc-900 text-white border-b border-zinc-800">
                                <th className="p-3 text-left text-[11px] font-black uppercase sticky left-0 bg-zinc-900 z-10 min-w-[300px] border-r border-zinc-800">
                                    Empleado / Estatus Hoy / Regreso
                                </th>
                                {daysInMonth.map(day => (
                                    <th key={day.toString()} className="p-1.5 text-center min-w-[34px] border-r border-zinc-800 last:border-r-0">
                                        <div className="flex flex-col items-center">
                                            <span className="text-[9px] text-zinc-400 font-bold uppercase">{format(day, 'EEEEE', { locale: es })}</span>
                                            <span className={`text-xs font-black ${[0, 6].includes(day.getDay()) ? 'text-amber-400' : 'text-white'}`}>
                                                {format(day, 'd')}
                                            </span>
                                        </div>
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100">
                            {filteredEmployees.length === 0 ? (
                                <tr>
                                    <td colSpan={daysInMonth.length + 1} className="p-10 text-center text-zinc-400 text-sm font-bold">
                                        No se encontraron empleados con esos filtros.
                                    </td>
                                </tr>
                            ) : filteredEmployees.map(emp => {
                                const proj = emp.projection
                                const st = proj.todayStatus.status
                                return (
                                    <tr key={emp.id_empleado} className="hover:bg-zinc-50/70 transition-colors">
                                        <td className="p-3 sticky left-0 bg-white z-10 border-r border-zinc-200 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">
                                            <div className="flex flex-col gap-1">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div>
                                                        <div className="text-xs font-black text-zinc-900 uppercase leading-tight">
                                                            {emp.nombre} {emp.apellido_paterno} {emp.apellido_materno || ''}
                                                        </div>
                                                        <div className="text-[10px] text-zinc-500 font-semibold">
                                                            <span className="text-amber-700 font-bold">{emp.departmentName}</span> • {emp.resolvedPuesto}
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOpenQuickAssign(emp)}
                                                        className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-amber-500 text-amber-400 hover:text-zinc-950 text-[10px] font-black shrink-0 inline-flex items-center gap-1 cursor-pointer transition-colors"
                                                        title="Asignar o cambiar rol (20x10, 14x7, 15x15) y fecha de inicio"
                                                    >
                                                        <CalendarClock className="w-3 h-3" />
                                                        <span>Rol</span>
                                                    </button>
                                                </div>

                                                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                                    <span className={`px-2 py-0.5 rounded-md font-black ${
                                                        st === 'Laborando'
                                                            ? 'bg-emerald-100 text-emerald-900'
                                                            : st === 'Descanso'
                                                            ? 'bg-zinc-200 text-zinc-800'
                                                            : st === 'Incidencia'
                                                            ? 'bg-blue-100 text-blue-900'
                                                            : 'bg-amber-100 text-amber-900'
                                                    }`}>
                                                        {st === 'Laborando'
                                                            ? `🟢 Trabajando${proj.dayInPhase ? ` (${proj.dayInPhase}/${proj.phaseTotal})` : ''}`
                                                            : st === 'Descanso'
                                                            ? `🏖️ Descanso${proj.dayInPhase ? ` (${proj.dayInPhase}/${proj.phaseTotal})` : ''}`
                                                            : st === 'Incidencia'
                                                            ? `📋 ${proj.todayStatus.label}`
                                                            : '⚙️ Sin fecha de rol'}
                                                    </span>
                                                    <span className="text-zinc-600 font-bold">
                                                        {proj.nextTransitionLabel}
                                                    </span>
                                                </div>
                                            </div>
                                        </td>

                                        {daysInMonth.map(day => {
                                            const status = calculateDailyStatus(day, emp.activeEsquema, emp.incidents)
                                            return (
                                                <td key={day.toString()} className="p-0 border-r border-zinc-100 last:border-r-0 relative group h-[64px]">
                                                    <div
                                                        className={`w-full h-full flex items-center justify-center text-[10px] font-black text-white ${status.color}`}
                                                    >
                                                        {status.status === 'Incidencia' ? status.label.substring(0, 2).toUpperCase() : status.label}
                                                    </div>

                                                    <div className="absolute opacity-0 group-hover:opacity-100 bottom-full left-1/2 -translate-x-1/2 mb-2 w-48 bg-zinc-900 text-white text-xs p-2 rounded-lg z-20 pointer-events-none shadow-xl transition-opacity">
                                                        <div className="font-black text-amber-400 mb-0.5">{format(day, 'dd MMM yyyy', { locale: es })}</div>
                                                        <div className="font-bold">{emp.nombre} {emp.apellido_paterno}</div>
                                                        <div>Estado: {status.status}</div>
                                                        {status.details && <div className="text-zinc-400 text-[11px]">{status.details}</div>}
                                                    </div>
                                                </td>
                                            )
                                        })}
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {/* MODAL RÁPIDO PARA ASIGNAR ROL Y FECHA DE INICIO */}
            {editingEmp && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
                    <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-zinc-200">
                        <div className="p-5 bg-zinc-950 text-white flex items-center justify-between">
                            <div>
                                <span className="text-[10px] font-mono font-black uppercase text-amber-400">
                                    Configurar Rol de Guardia / Quincenal
                                </span>
                                <h3 className="text-sm font-black uppercase">
                                    {editingEmp.nombre} {editingEmp.apellido_paterno}
                                </h3>
                            </div>
                            <button onClick={() => setEditingEmp(null)} className="text-zinc-400 hover:text-white cursor-pointer">
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleSaveQuickRol} className="p-6 space-y-4 text-xs">
                            <div>
                                <label className="block font-black uppercase text-zinc-700 mb-1">
                                    Esquema de Rol (Días Trabajo x Días Descanso)
                                </label>
                                <div className="grid grid-cols-4 gap-1.5 mb-2">
                                    {['20x10', '14x7', '15x15', '6x1'].map(pat => (
                                        <button
                                            key={pat}
                                            type="button"
                                            onClick={() => setRolForm(prev => ({ ...prev, tipo_rol_patron: pat }))}
                                            className={`py-2 rounded-xl font-black border cursor-pointer ${
                                                rolForm.tipo_rol_patron === pat
                                                    ? 'bg-amber-500 text-zinc-950 border-amber-500'
                                                    : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                                            }`}
                                        >
                                            {pat}
                                        </button>
                                    ))}
                                </div>
                                <input
                                    required
                                    value={rolForm.tipo_rol_patron}
                                    onChange={e => setRolForm(prev => ({ ...prev, tipo_rol_patron: e.target.value }))}
                                    placeholder="Ej. 20x10, 14x7, 10x4..."
                                    className="w-full px-3 py-2 rounded-xl border border-zinc-300 font-mono font-bold"
                                />
                            </div>

                            <div>
                                <label className="block font-black uppercase text-zinc-700 mb-1">
                                    Primer Día de su Guardia Actual (Fecha de Inicio del Ciclo)
                                </label>
                                <input
                                    type="date"
                                    required
                                    value={rolForm.fecha_inicio}
                                    onChange={e => setRolForm(prev => ({ ...prev, fecha_inicio: e.target.value }))}
                                    className="w-full px-3 py-2 rounded-xl border border-zinc-300 font-mono font-bold"
                                />
                                <p className="text-[11px] text-zinc-500 mt-1">
                                    Con esta fecha, tanto el Calendario como el <strong>Bot de WhatsApp</strong> calcularán automáticamente qué días trabaja, cuándo sale a descanso y cuándo regresa.
                                </p>
                            </div>

                            <label className="flex items-center gap-2 font-bold text-zinc-800 bg-zinc-50 p-2.5 rounded-xl border border-zinc-200 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={rolForm.marcarQuincenal}
                                    onChange={e => setRolForm(prev => ({ ...prev, marcarQuincenal: e.target.checked }))}
                                    className="w-4 h-4 rounded border-zinc-300 text-indigo-600"
                                />
                                <span>Clasificar como Personal Quincenal / Staff</span>
                            </label>

                            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100">
                                <button type="button" onClick={() => setEditingEmp(null)} className="px-4 py-2 font-bold text-zinc-500 cursor-pointer">
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={savingRol}
                                    className="px-5 py-2.5 rounded-xl bg-zinc-900 hover:bg-black text-amber-400 font-black inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                    <Save className="w-4 h-4" />
                                    <span>{savingRol ? 'Guardando...' : 'Guardar Rol y Sincronizar Bot'}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    )
}
