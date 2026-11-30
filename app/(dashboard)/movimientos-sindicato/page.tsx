'use client'

import { useState, useEffect, useMemo } from 'react'
import { supabase } from '@/utils/supabase/client'
import { useAuth } from '@/components/AuthProvider'
import {
  HardHat,
  Users,
  Plus,
  FileText,
  CheckCircle2,
  XCircle,
  Clock,
  Mail,
  Send,
  Calendar,
  Award,
  AlertTriangle,
  RefreshCw,
  Download,
  ShieldCheck,
  ArrowRight,
  Lock,
  Unlock,
  Star,
  Building2,
  Phone,
  Sparkles,
  CheckSquare,
  Bell,
  X,
  Layers,
  RotateCcw,
  Settings,
  UserCheck,
  KeyRound,
  Copy,
  Inbox,
  Check,
  Sliders,
} from 'lucide-react'
import { formatShortDate, diffDaysInclusive, isSchemaMissingError } from '@/utils/contratistasConfig'
import { generateConvocatoriaSindicatoPDF } from '@/utils/convocatoriaSindicatoPdf'
import Link from 'next/link'
import {
  getEmployeeRegimenClassification,
  isTitularPatient,
  isMergedGhostEmployee,
  normalizeNameTokens,
  getEmployeeFullName,
  canonicalizeDepartment,
} from '@/utils/dataNormalization'
import {
  generateSimulacionReglasPDF,
  type SimulacionReglasReportData,
  type SimulacionRuleItem,
} from '@/utils/simulacionReglasPdf'

const DEFAULT_RULES = {
  id_regla: null as string | null,
  nombre_regla: 'Matriz Oficial Sindicato - RH Unidad - RH Corporativo - Departamentos',
  regla_vacante_libre_obligatoria: true,
  regla_orden_secuencial: true,
  regla_bloqueo_por_usuario: true,
  regla_requiere_jefe_rh_unidad: true,
  regla_requiere_supt_rh_corporativo: true,
  regla_requiere_liberacion_origen: true,
  regla_permitir_efecto_domino: true,
  regla_notificar_correo_automatico: true,
  regla_dias_convocatoria: 10,
  jefe_rh_unidad_id: null as string | null,
  jefe_rh_unidad_nombre: 'Jefe de RH Unidad El Herrero',
  jefe_rh_unidad_correo: 'jefe.rh.unidad@bacis.com',
  supt_rh_corporativo_id: null as string | null,
  supt_rh_corporativo_nombre: 'Superintendente de RH Corporativo',
  supt_rh_corporativo_correo: 'supt.rh.corporativo@bacis.com',
  sindicato_id: null as string | null,
  sindicato_nombre: 'Representación Sindical Sección Minera',
  sindicato_correo: 'sindicato@bacis.com',
}

const DEFAULT_ENCARGADOS = [
  {
    id_encargado: 'enc-mina',
    nombre_encargado: 'Superintendente / Jefe de Mina',
    correo_encargado: 'jefe.mina@bacis.com',
    cargo: 'Encargado General Mina y Sub-áreas',
    departamento_principal: 'Mina',
    sub_departamentos: ['Mina', 'Perforación y Voladura', 'Acarreo Interior Mina', 'Rezaga y Ademe', 'Ventilación y Servicios Mina'],
  },
  {
    id_encargado: 'enc-planta',
    nombre_encargado: 'Encargado Planta de Beneficio y Procesos',
    correo_encargado: 'jefe.planta.de@bacis.com',
    cargo: 'Jefe de Planta y Sub-departamentos',
    departamento_principal: 'Planta de Beneficio',
    sub_departamentos: ['Planta de Beneficio', 'Trituración', 'Molienda', 'Flotación', 'Filtros y Espesadores', 'Presa de Jales'],
  },
  {
    id_encargado: 'enc-mant',
    nombre_encargado: 'Jefe de Mantenimiento y Talleres',
    correo_encargado: 'jefe.mantenimiento@bacis.com',
    cargo: 'Encargado Mantenimiento Mecánico y Eléctrico',
    departamento_principal: 'Mantenimiento',
    sub_departamentos: ['Mantenimiento', 'Mantenimiento Mecánico Mina', 'Mantenimiento Planta', 'Taller Equipo Pesado / Scooptram', 'Eléctrico e Instrumentación'],
  },
  {
    id_encargado: 'enc-geo',
    nombre_encargado: 'Encargado Geología, Laboratorio y Servicios',
    correo_encargado: 'jefe.geologia.y@bacis.com',
    cargo: 'Jefe de Áreas Técnicas',
    departamento_principal: 'Geología y Exploración',
    sub_departamentos: ['Geología y Exploración', 'Muestreo y Topografía', 'Laboratorio Químico', 'Logística y Almacén', 'Superficie y Patio'],
  },
]

export default function MovimientosSindicatoPage() {
  const { user, profile, isTestModeActive } = useAuth()
  const [loading, setLoading] = useState(true)
  const [schemaMissing, setSchemaMissing] = useState(false)
  const [activeTab, setActiveTab] = useState<
    'convocatorias' | 'inscripciones' | 'autorizaciones' | 'ajedrez' | 'reglas' | 'simulador' | 'historial'
  >('ajedrez')

  const [vacantes, setVacantes] = useState<any[]>([])
  const [postulantes, setPostulantes] = useState<any[]>([])
  const [historial, setHistorial] = useState<any[]>([])
  const [encargados, setEncargados] = useState<any[]>(DEFAULT_ENCARGADOS)
  const [notificaciones, setNotificaciones] = useState<any[]>([])
  const [empleadosCatalog, setEmpleadosCatalog] = useState<any[]>([])
  const [pacientesCatalog, setPacientesCatalog] = useState<any[]>([])
  const [reglas, setReglas] = useState<any>(DEFAULT_RULES)
  const [bandejaAlertas, setBandejaAlertas] = useState<any[]>([])
  const [perfilesCatalog, setPerfilesCatalog] = useState<any[]>([])

  // Estados para Drag & Drop de Personas hacia Lugares Vacíos (Vacantes Escalafón C.C.T.)
  const [draggedWorker, setDraggedWorker] = useState<any>(null)
  const [hoveredSlotKey, setHoveredSlotKey] = useState<string | null>(null)
  const [dropValidationModal, setDropValidationModal] = useState<{
    vac: any
    slotIndex: number
    post?: any
    emp?: any
    rules: any
    isDirectFromRoster: boolean
  } | null>(null)
  const [rosterFilterMode, setRosterFilterMode] = useState<
    'POSTULANTES' | 'SEMANAL_SINDICATO' | 'SEMANAL_CONFIANZA' | 'QUINCENAL_CONFIANZA' | 'CON_BENEFICIARIOS'
  >('POSTULANTES')
  const [rosterSearch, setRosterSearch] = useState('')
  const [executingDropMove, setExecutingDropMove] = useState(false)

  const [selectedVacanteId, setSelectedVacanteId] = useState<string>('')
  const [savingReglas, setSavingReglas] = useState(false)
  const [seedingAuth, setSeedingAuth] = useState(false)
  const [seededAuthModal, setSeededAuthModal] = useState<any[] | null>(null)
  const [actorSubmittingId, setActorSubmittingId] = useState<string | null>(null)

  const [simState, setSimState] = useState({
    escenarioNombre: 'Escenario Estándar: Ayudante de Planta -> Ayudante de Perforista (Mina)',
    candidatoNombre: 'Juan Carlos Pérez López',
    departamentoOrigen: 'Planta de Beneficio',
    subDepartamentoOrigen: 'Trituración',
    puestoActual: 'Ayudante General de Planta',
    departamentoDestino: 'Mina',
    subDepartamentoDestino: 'Perforación y Voladura',
    puestoVacante: 'Ayudante de Perforista',
    plazasLibres: 1,
    rhUnidadAprobo: true,
    rhCorpAprobo: true,
    destinoPlanYFecha: true,
    origenRespuesta: 'Autorizado (Sí)' as 'Pendiente de Respuesta' | 'Autorizado (Sí)' | 'No / Reprogramar Fecha',
    usuarioPrueba: 'jefe.rh.unidad@bacis.com',
    etapaAProbar: 'RH_UNIDAD' as 'RH_UNIDAD' | 'RH_CORPORATIVO' | 'PLAN_DESTINO' | 'LIBERACION_ORIGEN' | 'MOVER_AJEDREZ',
  })

  // Modal 1: Abrir Nueva Vacante + Convocatoria 10 Días
  const [showVacanteModal, setShowVacanteModal] = useState(false)
  const [vacanteForm, setVacanteForm] = useState({
    puesto_vacante: 'Ayudante de Perforista',
    departamento_destino: 'Mina',
    sub_departamento_destino: 'Perforación y Voladura',
    plazas_totales: 2,
    categoria_tabulador: 'Sindicalizado / Escalafón',
    requisitos: 'Personal activo, examen médico apto, disponibilidad de rol y compromiso con Seguridad Industrial.',
    fecha_apertura: new Date().toISOString().split('T')[0],
    dias_convocatoria: 10,
    plan_avance_departamento: 'Evaluación práctica en nivel + 15 días de adiestramiento con perforista titular.',
    crear_efecto_domino: true,
  })
  const [savingVacante, setSavingVacante] = useState(false)

  // Modal 2: Inscribir Trabajador a la Convocatoria
  const [showInscribirModal, setShowInscribirModal] = useState(false)
  const [inscribirForm, setInscribirForm] = useState({
    id_vacante: '',
    id_empleado: '',
    nombre_completo: '',
    numero_empleado: '',
    fecha_inscripcion: new Date().toISOString().split('T')[0],
    departamento_actual: 'Planta de Beneficio',
    sub_departamento_actual: 'Trituración',
    puesto_actual: 'Ayudante General de Planta',
    puesto_postulado: 'Ayudante de Perforista',
    celular: '',
    anos_antiguedad: 3.5,
    tiene_anos_experiencia: true,
    anos_experiencia_detalle: '3 años en operación minera',
    tiene_experiencia_puesto: false,
    requiere_capacitacion_previa: true,
  })
  const [savingInscripcion, setSavingInscripcion] = useState(false)

  // Modal 3: Calificar Estancia / Desempeño por el Departamento Asignado
  const [evaluatingItem, setEvaluatingItem] = useState<any>(null)
  const [evalForm, setEvalForm] = useState({
    calificacion: 9.0,
    dictamen: 'Aprobado Definitivo en el Puesto',
    comentarios_desempeno: '',
    fecha_fin: '',
  })

  // Modal 4: Reprogramar Nueva Fecha cuando Depto Origen dijo que NO
  const [reprogramTarget, setReprogramTarget] = useState<any>(null)
  const [reprogramDate, setReprogramDate] = useState('')
  const [reprogramNote, setReprogramNote] = useState('')

  // Modal 5: Configurar Encargado Multi-Subdepartamento
  const [showEncargadoModal, setShowEncargadoModal] = useState(false)
  const [encargadoForm, setEncargadoForm] = useState({
    nombre_encargado: '',
    correo_encargado: '',
    cargo: 'Jefe / Encargado de Áreas',
    departamento_principal: '',
    sub_departamentos_csv: '',
  })

  const [sendingEmails, setSendingEmails] = useState(false)

  useEffect(() => {
    fetchAllData()
  }, [])

  // Encuentra el Encargado único responsable de cualquier departamento o sub-departamento
  const resolveEncargadoForDept = (deptoName: string, subDeptoName?: string) => {
    const dClean = (deptoName || '').toLowerCase().trim()
    const sClean = (subDeptoName || '').toLowerCase().trim()

    for (const enc of encargados) {
      const mainClean = (enc.departamento_principal || '').toLowerCase().trim()
      const subs: string[] = Array.isArray(enc.sub_departamentos) ? enc.sub_departamentos : []
      const matchSub = subs.some((s) => {
        const sc = s.toLowerCase().trim()
        return (sClean && (sc.includes(sClean) || sClean.includes(sc))) || (dClean && (sc.includes(dClean) || dClean.includes(sc)))
      })
      if (matchSub || (mainClean && (mainClean.includes(dClean) || dClean.includes(mainClean)))) {
        return enc
      }
    }
    return encargados[0] || DEFAULT_ENCARGADOS[0]
  }

  const fetchAllData = async () => {
    setLoading(true)
    try {
      const [empRes, pacRes] = await Promise.all([
        supabase
          .from('empleados')
          .select(`
            *,
            empleado_adscripciones (
              cat_departamentos (id_departamento, departamento),
              cat_puestos (puesto)
            )
          `)
          .order('nombre'),
        supabase.from('pacientes').select('id_paciente, id_empleado, nombre_completo, parentesco').order('nombre_completo'),
      ])
      if (empRes.data) setEmpleadosCatalog(empRes.data.filter((e: any) => !isMergedGhostEmployee(e)))
      if (pacRes.data) setPacientesCatalog(pacRes.data)

      const { data: vacData, error: vacErr } = await supabase
        .from('movimientos_vacantes')
        .select('*')
        .order('creado_el', { ascending: false })

      if (vacErr) {
        if (isSchemaMissingError(vacErr)) {
          setSchemaMissing(true)
        }
        setLoading(false)
        return
      }

      const [postRes, histRes, encRes, notRes, ruleRes, bandejaRes, perfilesRes] = await Promise.all([
        supabase.from('movimientos_postulantes').select('*').order('anos_antiguedad', { ascending: false }),
        supabase.from('movimientos_historial_estancia').select('*').order('creado_el', { ascending: false }),
        supabase.from('movimientos_encargados_subdeptos').select('*').order('departamento_principal'),
        supabase.from('movimientos_notificaciones_log').select('*').order('creado_el', { ascending: false }).limit(60),
        supabase.from('movimientos_reglas_autorizacion').select('*').limit(1).maybeSingle(),
        supabase.from('movimientos_bandeja_notificaciones').select('*').order('creado_el', { ascending: false }).limit(120),
        supabase.from('perfiles').select('id, nombre_completo, rol, email').order('nombre_completo'),
      ])

      const loadedVacantes = vacData || []
      setVacantes(loadedVacantes)
      if (!selectedVacanteId && loadedVacantes.length > 0) {
        setSelectedVacanteId(loadedVacantes[0].id_vacante)
      }
      setPostulantes(postRes.data || [])
      setHistorial(histRes.data || [])
      if (encRes.data && encRes.data.length > 0) {
        setEncargados(encRes.data)
      }
      setNotificaciones(notRes.data || [])
      if (ruleRes?.data) {
        setReglas({ ...DEFAULT_RULES, ...ruleRes.data })
      }
      setBandejaAlertas(bandejaRes?.data || [])
      setPerfilesCatalog(perfilesRes?.data || [])
    } catch (e) {
      console.error('Error cargando movimientos sindicales:', e)
    } finally {
      setLoading(false)
    }
  }

  const currentVacante = useMemo(
    () => vacantes.find((v) => v.id_vacante === selectedVacanteId) || vacantes[0] || null,
    [vacantes, selectedVacanteId]
  )

  // Calcula la antigüedad real en años desde fecha_ingreso del padrón o días acumulados en historial
  const computeEmployeeRealSeniorityYears = (emp?: any, fallbackYears = 2.0): number => {
    if (emp?.fecha_ingreso) {
      const ts = new Date(emp.fecha_ingreso).getTime()
      if (!isNaN(ts) && ts > 0) {
        const yrs = (Date.now() - ts) / (1000 * 60 * 60 * 24 * 365.25)
        if (yrs >= 0 && yrs < 70) return Number(yrs.toFixed(1))
      }
    }
    if (emp?.id_empleado) {
      const histDays = historial
        .filter((h) => String(h.id_empleado) === String(emp.id_empleado))
        .reduce((acc, h) => acc + Number(h.dias_acumulados || 0), 0)
      if (histDays > 0) return Number(Math.max(0.5, histDays / 365).toFixed(1))
    }
    return Number(fallbackYears || 2.0)
  }

  // Motor Oficial de Prelación de Escalafón (Art. 116 C.C.T. Secc. 45 y Arts. 154-159 LFT)
  const evaluateCctPrelacion = (
    item: {
      id_empleado?: string | null
      departamento_actual?: string | null
      puesto_actual?: string | null
      anos_antiguedad?: number | null
      tiene_experiencia_puesto?: boolean
      tiene_anos_experiencia?: boolean
      requiere_capacitacion_previa?: boolean
      emp?: any
    },
    vac?: any
  ) => {
    const empMatch =
      item.emp ||
      (item.id_empleado ? empleadosCatalog.find((e) => String(e.id_empleado) === String(item.id_empleado)) : null)
    const anos = Number(
      item.anos_antiguedad && Number(item.anos_antiguedad) > 0
        ? Number(item.anos_antiguedad).toFixed(1)
        : computeEmployeeRealSeniorityYears(empMatch, 2.0)
    )
    const deptoOrig = (item.departamento_actual || '').trim()
    const deptoDest = (vac?.departamento_destino || '').trim()
    const esMismoDepto =
      Boolean(deptoOrig && deptoDest) &&
      (deptoOrig.toLowerCase() === deptoDest.toLowerCase() ||
        deptoOrig.toLowerCase().includes(deptoDest.toLowerCase()) ||
        deptoDest.toLowerCase().includes(deptoOrig.toLowerCase()))

    const regimen = getEmployeeRegimenClassification({
      ...empMatch,
      puesto: item.puesto_actual || empMatch?.puesto,
      departamento: deptoOrig || empMatch?.departamento,
    })
    const esSindicalizado = regimen.code === 'SEMANAL_SINDICATO'
    const expPuesto = Boolean(item.tiene_experiencia_puesto)
    const expMina = item.tiene_anos_experiencia !== undefined ? Boolean(item.tiene_anos_experiencia) : anos >= 1
    const listoDirecto = item.requiere_capacitacion_previa === false
    const famCount = item.id_empleado
      ? pacientesCatalog.filter((pac) => String(pac.id_empleado) === String(item.id_empleado) && !isTitularPatient(pac)).length
      : 0

    // Puntaje ponderado conforme al Art. 116 C.C.T. y Art. 159 LFT:
    // 1° Sindicalizado Secc. 45 + Mismo Departamento (Derecho de Rama) + Mayor Antigüedad + Competencia + Familia
    const score =
      (esSindicalizado ? 20 : 5) +
      (esMismoDepto ? 22 : 10) +
      Math.min(40, anos * 4.2) +
      (expPuesto ? 10 : 0) +
      (expMina ? 4 : 0) +
      (listoDirecto ? 2 : 0) +
      Math.min(4, famCount * 1)

    const razones: string[] = [`${anos} años antigüedad`]
    if (esMismoDepto) razones.push('Preferencia Mismo Depto (Art. 116 C.C.T.)')
    if (esSindicalizado) razones.push('Sindicalizado Secc. 45')
    if (expPuesto) razones.push('Exp. directa en puesto')
    if (famCount > 0) razones.push(`${famCount} dep. fam. (Art. 159 LFT)`)

    return {
      anos,
      esMismoDepto,
      esSindicalizado,
      expPuesto,
      expMina,
      listoDirecto,
      famCount,
      cctScore: Number(Math.min(100, score).toFixed(1)),
      fundamentoCct: razones.join(' • '),
    }
  }

  const currentPostulantes = useMemo(() => {
    const list = !currentVacante
      ? [...postulantes]
      : postulantes.filter((p) => p.id_vacante === currentVacante.id_vacante)

    return list.sort((a, b) => {
      const pa = evaluateCctPrelacion(a, currentVacante)
      const pb = evaluateCctPrelacion(b, currentVacante)
      if (pb.esSindicalizado !== pa.esSindicalizado) return pb.esSindicalizado ? 1 : -1
      if (pb.esMismoDepto !== pa.esMismoDepto) return pb.esMismoDepto ? 1 : -1
      if (pb.anos !== pa.anos) return pb.anos - pa.anos
      return pb.cctScore - pa.cctScore
    })
  }, [postulantes, currentVacante, empleadosCatalog, pacientesCatalog, historial])

  // Identidad activa del usuario para candados por usuario y bandeja personal
  const actorId = user?.id || profile?.id || null
  const actorEmail = (user?.email || (profile as any)?.email || '').toLowerCase().trim()
  const actorRolLower = (profile?.rol || '').toLowerCase()
  const actorName = profile?.nombre_completo || user?.email || 'Usuario'

  const canActAsRhUnidad = useMemo(() => {
    if (!reglas.regla_bloqueo_por_usuario) return true
    const isId = Boolean(reglas.jefe_rh_unidad_id && actorId && reglas.jefe_rh_unidad_id === actorId)
    const isEmail = Boolean(reglas.jefe_rh_unidad_correo && actorEmail && reglas.jefe_rh_unidad_correo.toLowerCase().trim() === actorEmail)
    const isRole = actorRolLower.includes('rh unidad') || actorRolLower === 'jefe de rh unidad'
    return isId || isEmail || isRole
  }, [reglas, actorId, actorEmail, actorRolLower])

  const canActAsRhCorporativo = useMemo(() => {
    if (!reglas.regla_bloqueo_por_usuario) return true
    const isId = Boolean(reglas.supt_rh_corporativo_id && actorId && reglas.supt_rh_corporativo_id === actorId)
    const isEmail = Boolean(reglas.supt_rh_corporativo_correo && actorEmail && reglas.supt_rh_corporativo_correo.toLowerCase().trim() === actorEmail)
    const isRole = actorRolLower.includes('corporativo')
    return isId || isEmail || isRole
  }, [reglas, actorId, actorEmail, actorRolLower])

  const canActForDept = (deptoName: string, subDeptoName?: string, fallbackEmail?: string) => {
    const enc = resolveEncargadoForDept(deptoName, subDeptoName)
    if (!reglas.regla_bloqueo_por_usuario) return { allowed: true, enc }
    const expectedEmail = (fallbackEmail || enc?.correo_encargado || '').toLowerCase().trim()
    const isAssignedId = Boolean(enc?.id_usuario_encargado && actorId && enc.id_usuario_encargado === actorId)
    const isAssignedEmail = Boolean(expectedEmail && actorEmail && expectedEmail === actorEmail)
    const isNotRHOrUnion = !actorRolLower.includes('rh unidad') && !actorRolLower.includes('corporativo') && !actorRolLower.includes('sindicato')
    const isDeptRole = (actorRolLower.includes('jefe de departamento') || actorRolLower === 'jefe' || actorRolLower === 'supervisor') && isNotRHOrUnion
    const hasSpecificTitular = Boolean(enc?.id_usuario_encargado || expectedEmail)
    return {
      allowed: isAssignedId || isAssignedEmail || (!hasSpecificTitular && isDeptRole),
      enc,
    }
  }

  const myPendingAlerts = useMemo(() => {
    return bandejaAlertas.filter((a) => {
      if (a.atendida) return false
      const matchesUserId = Boolean(a.id_usuario_destino && actorId && a.id_usuario_destino === actorId)
      const matchesEmail = Boolean(a.correo_destino && actorEmail && a.correo_destino.toLowerCase().trim() === actorEmail)
      if (matchesUserId || matchesEmail) return true
      if (a.etapa === 'PASO_1_RH_UNIDAD' && canActAsRhUnidad) return true
      if (a.etapa === 'PASO_2_RH_CORPORATIVO' && canActAsRhCorporativo) return true
      if (a.etapa === 'PASO_3_PLAN_DESTINO' && canActForDept(a.departamento_destino || 'Mina').allowed) return true
      if (a.etapa === 'PASO_4_LIBERACION_ORIGEN' && canActForDept(a.departamento_destino || '', undefined, a.correo_destino).allowed) return true
      return false
    })
  }, [bandejaAlertas, actorId, actorEmail, canActAsRhUnidad, canActAsRhCorporativo, encargados, reglas, actorRolLower])

  // Calcula cuántos días quedan de los 10 días de convocatoria
  const getConvocatoriaCountdown = (fechaCierre?: string) => {
    if (!fechaCierre) return { daysLeft: 10, isOpen: true }
    const today = new Date().toISOString().split('T')[0]
    const diff = Math.ceil((new Date(fechaCierre).getTime() - new Date(today).getTime()) / 86400000)
    return {
      daysLeft: diff,
      isOpen: diff >= 0,
    }
  }

  // 1. CREAR NUEVA VACANTE + CONVOCATORIA DE 10 DÍAS
  const handleCreateVacante = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingVacante(true)
    try {
      const aperturaDate = new Date(vacanteForm.fecha_apertura)
      const cierreDate = new Date(aperturaDate.getTime() + Number(vacanteForm.dias_convocatoria || 10) * 86400000)
      const fechaCierreStr = cierreDate.toISOString().split('T')[0]
      const folio = `CONV-BACIS-${new Date().getFullYear().toString().slice(-2)}-${Math.floor(100 + Math.random() * 900)}`

      const payload = {
        folio_convocatoria: folio,
        puesto_vacante: vacanteForm.puesto_vacante.trim(),
        departamento_destino: vacanteForm.departamento_destino.trim(),
        sub_departamento_destino: vacanteForm.sub_departamento_destino.trim(),
        plazas_totales: Number(vacanteForm.plazas_totales || 1),
        plazas_ocupadas: 0,
        origen_vacante: 'Vacante Libre Autorizada',
        categoria_tabulador: vacanteForm.categoria_tabulador,
        requisitos: vacanteForm.requisitos,
        fecha_apertura: vacanteForm.fecha_apertura,
        fecha_cierre_inscripcion: fechaCierreStr,
        dias_convocatoria: Number(vacanteForm.dias_convocatoria || 10),
        plan_avance_departamento: vacanteForm.plan_avance_departamento,
        estatus_vacante: 'Convocatoria Abierta (10 Días)',
      }

      const { data: created, error } = await supabase.from('movimientos_vacantes').insert([payload]).select().single()
      if (error) throw error

      // Avisar de inmediato a Dirección de RH (Corporativo y Unidad), Sindicato Secc. 45 y todos los Departamentos
      try {
        await fetch('/api/movimientos/autorizar-etapa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id_vacante: created.id_vacante,
            etapa: 'PUBLICAR_VACANTE',
            user_id: actorId,
            user_email: actorEmail,
            user_name: actorName,
            user_rol: profile?.rol || '',
            modo_prueba: isTestModeActive,
            baseUrl: typeof window !== 'undefined' ? window.location.origin : '',
          }),
        })
      } catch (pubErr) {
        console.warn('Error notificando apertura de vacante:', pubErr)
      }

      setShowVacanteModal(false)
      setSelectedVacanteId(created.id_vacante)
      await fetchAllData()
      alert(
        `📢 ¡Vacante "${payload.puesto_vacante}" (${folio}) abierta y publicada por ${payload.dias_convocatoria} días (Art. 116 C.C.T.)!\n\nSe notificó automáticamente a:\n• Dirección de RH (Supt. RH Corporativo y Jefe RH Unidad)\n• Sindicato Secc. 45\n• Jefatura de ${payload.departamento_destino} y todos los Departamentos para inscripción de personal.`
      )
    } catch (err: any) {
      alert('Error abriendo convocatoria: ' + err.message)
    } finally {
      setSavingVacante(false)
    }
  }

  // Botón para difundir / re-avisar una vacante abierta a Dirección de RH, Sindicato y todos los Departamentos
  const handleBroadcastVacanteToDepartments = async (vacTarget?: any) => {
    const v = vacTarget || currentVacante
    if (!v) return
    setSendingEmails(true)
    try {
      const res = await fetch('/api/movimientos/autorizar-etapa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_vacante: v.id_vacante,
          etapa: 'PUBLICAR_VACANTE',
          user_id: actorId,
          user_email: actorEmail,
          user_name: actorName,
          user_rol: profile?.rol || '',
          modo_prueba: isTestModeActive,
          baseUrl: typeof window !== 'undefined' ? window.location.origin : '',
        }),
      })
      const json = await res.json()
      await fetchAllData()
      alert(json.message || `📢 Aviso de vacante ${v.folio_convocatoria} enviado a Dirección de RH, Sindicato y Departamentos.`)
    } catch (e: any) {
      alert('Error enviando aviso de vacante: ' + e.message)
    } finally {
      setSendingEmails(false)
    }
  }

  // Inscribir con 1 clic al Top 3 de trabajadores del padrón con mayor antigüedad / derecho C.C.T.
  const handleAutoEnrollTopSeniorityWorkers = async () => {
    if (!currentVacante) {
      alert('Selecciona primero una vacante activa.')
      return
    }
    const alreadyIds = new Set(currentPostulantes.map((p) => String(p.id_empleado || '')).filter(Boolean))
    const alreadyNames = new Set(currentPostulantes.map((p) => (p.nombre_completo || '').trim().toUpperCase()))

    const rankedCandidates = empleadosCatalog
      .filter((emp) => {
        if ((emp.estado_empleado || 'Activo') !== 'Activo') return false
        const fullName = `${emp.nombre || ''} ${emp.apellido_paterno || ''} ${emp.apellido_materno || ''}`.trim().toUpperCase()
        if (alreadyIds.has(String(emp.id_empleado)) || alreadyNames.has(fullName)) return false
        return true
      })
      .map((emp) => {
        const fullName = `${emp.nombre || ''} ${emp.apellido_paterno || ''} ${emp.apellido_materno || ''}`.trim()
        const depto =
          emp.empleado_adscripciones?.[0]?.cat_departamentos?.departamento ||
          emp.departamento ||
          'Planta de Beneficio'
        const puesto = emp.empleado_adscripciones?.[0]?.cat_puestos?.puesto || emp.puesto || 'Ayudante General'
        const anos = computeEmployeeRealSeniorityYears(emp, 2.5)
        const cct = evaluateCctPrelacion(
          {
            id_empleado: emp.id_empleado,
            departamento_actual: depto,
            puesto_actual: puesto,
            anos_antiguedad: anos,
            emp,
          },
          currentVacante
        )
        return { emp, fullName, depto, puesto, anos, cct }
      })
      .sort((a, b) => {
        if (b.cct.esSindicalizado !== a.cct.esSindicalizado) return b.cct.esSindicalizado ? 1 : -1
        if (b.cct.esMismoDepto !== a.cct.esMismoDepto) return b.cct.esMismoDepto ? 1 : -1
        if (b.anos !== a.anos) return b.anos - a.anos
        return b.cct.cctScore - a.cct.cctScore
      })
      .slice(0, 3)

    if (rankedCandidates.length === 0) {
      alert('No se encontraron más trabajadores activos sin inscribir en el padrón.')
      return
    }

    const confirmList = rankedCandidates
      .map((c, i) => `${i + 1}° ${c.fullName} — ${c.anos} años (${c.puesto} en ${c.depto})`)
      .join('\n')
    const ok = confirm(
      `⚖️ SUGERENCIA AUTOMÁTICA POR ANTIGÜEDAD Y ESCALAFÓN (ART. 116 C.C.T.):\n\n¿Deseas inscribir en la vacante "${currentVacante.puesto_vacante}" (${currentVacante.departamento_destino}) a los ${rankedCandidates.length} trabajadores con mayor derecho de escalafón y notificar a Dirección de RH y sus Departamentos?\n\n${confirmList}`
    )
    if (!ok) return

    setSavingInscripcion(true)
    try {
      const todayStr = new Date().toISOString().split('T')[0]
      for (const cand of rankedCandidates) {
        const encOrig = resolveEncargadoForDept(cand.depto, cand.depto)
        const { data: insPost, error } = await supabase
          .from('movimientos_postulantes')
          .insert([
            {
              id_vacante: currentVacante.id_vacante,
              id_empleado: cand.emp.id_empleado,
              nombre_completo: cand.fullName,
              numero_empleado: String(cand.emp.numero_empleado || ''),
              fecha_inscripcion: todayStr,
              departamento_actual: cand.depto,
              sub_departamento_actual: cand.depto,
              puesto_actual: cand.puesto,
              puesto_postulado: currentVacante.puesto_vacante,
              celular: cand.emp.telefono || '',
              anos_antiguedad: cand.anos,
              tiene_anos_experiencia: true,
              anos_experiencia_detalle: `${cand.anos} años de antigüedad en padrón (Art. 116 C.C.T.)`,
              tiene_experiencia_puesto: cand.cct.esMismoDepto,
              requiere_capacitacion_previa: true,
              encargado_origen_nombre: encOrig.nombre_encargado,
              encargado_origen_correo: encOrig.correo_encargado,
              estatus_movimiento: 'Inscrito en Convocatoria',
            },
          ])
          .select()
          .single()
        if (!error && insPost) {
          await fetch('/api/movimientos/autorizar-etapa', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id_postulacion: insPost.id_postulacion,
              etapa: 'NOTIFICAR_INSCRIPCION',
              user_id: actorId,
              user_email: actorEmail,
              user_name: actorName,
              user_rol: profile?.rol || '',
              modo_prueba: isTestModeActive,
              baseUrl: typeof window !== 'undefined' ? window.location.origin : '',
            }),
          }).catch(() => {})
        }
      }
      await fetchAllData()
      alert(`✅ Se inscribieron los ${rankedCandidates.length} trabajadores con mayor antigüedad C.C.T. y se notificó a Jefe RH Unidad, Dirección de RH y Jefes de Departamento.`)
    } catch (err: any) {
      alert('Error inscribiendo por escalafón: ' + err.message)
    } finally {
      setSavingInscripcion(false)
    }
  }

  // Autocompletar datos del trabajador al seleccionarlo del catálogo de empleados
  const handleSelectEmpleadoForInscripcion = (empId: string) => {
    const emp = empleadosCatalog.find((e) => e.id_empleado === empId)
    if (!emp) {
      setInscribirForm({ ...inscribirForm, id_empleado: '' })
      return
    }
    const fullName = `${emp.nombre || ''} ${emp.apellido_paterno || ''} ${emp.apellido_materno || ''}`.trim()
    const depto = emp.empleado_adscripciones?.[0]?.cat_departamentos?.departamento || emp.departamento || 'Planta de Beneficio'
    const puesto = emp.empleado_adscripciones?.[0]?.cat_puestos?.puesto || emp.puesto || 'Ayudante General'
    let antiguedad = 2.0
    if (emp.fecha_ingreso) {
      const diffYears = (Date.now() - new Date(emp.fecha_ingreso).getTime()) / (1000 * 60 * 60 * 24 * 365.25)
      if (!isNaN(diffYears) && diffYears >= 0) {
        antiguedad = Number(diffYears.toFixed(1))
      }
    }

    setInscribirForm({
      ...inscribirForm,
      id_empleado: emp.id_empleado,
      nombre_completo: fullName,
      numero_empleado: String(emp.numero_empleado || ''),
      departamento_actual: depto,
      sub_departamento_actual: depto,
      puesto_actual: puesto,
      celular: emp.telefono || '',
      anos_antiguedad: antiguedad,
    })
  }

  // 2. INSCRIBIR POSTULANTE EN LA CONVOCATORIA
  const handleInscribirPostulante = async (e: React.FormEvent) => {
    e.preventDefault()
    const targetVacId = inscribirForm.id_vacante || currentVacante?.id_vacante
    if (!targetVacId) {
      alert('Primero selecciona o abre una vacante.')
      return
    }
    setSavingInscripcion(true)
    try {
      const vacObj = vacantes.find((v) => v.id_vacante === targetVacId) || currentVacante
      const encargadoOrigen = resolveEncargadoForDept(
        inscribirForm.departamento_actual,
        inscribirForm.sub_departamento_actual
      )

      const payload = {
        id_vacante: targetVacId,
        id_empleado: inscribirForm.id_empleado || null,
        nombre_completo: inscribirForm.nombre_completo.trim(),
        numero_empleado: inscribirForm.numero_empleado.trim(),
        fecha_inscripcion: inscribirForm.fecha_inscripcion,
        departamento_actual: inscribirForm.departamento_actual.trim(),
        sub_departamento_actual: inscribirForm.sub_departamento_actual.trim(),
        puesto_actual: inscribirForm.puesto_actual.trim(),
        puesto_postulado: vacObj?.puesto_vacante || inscribirForm.puesto_postulado.trim(),
        celular: inscribirForm.celular.trim(),
        anos_antiguedad: Number(inscribirForm.anos_antiguedad || 0),
        tiene_anos_experiencia: Boolean(inscribirForm.tiene_anos_experiencia),
        anos_experiencia_detalle: inscribirForm.anos_experiencia_detalle.trim(),
        tiene_experiencia_puesto: Boolean(inscribirForm.tiene_experiencia_puesto),
        requiere_capacitacion_previa: Boolean(inscribirForm.requiere_capacitacion_previa),
        encargado_origen_nombre: encargadoOrigen.nombre_encargado,
        encargado_origen_correo: encargadoOrigen.correo_encargado,
        estatus_movimiento: 'Inscrito en Convocatoria',
      }

      const { data: insertedPost, error } = await supabase.from('movimientos_postulantes').insert([payload]).select().single()
      if (error) throw error

      // Disparar notificación automática Paso 1 hacia el Jefe de RH Unidad titular
      try {
        await fetch('/api/movimientos/autorizar-etapa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id_postulacion: insertedPost.id_postulacion,
            etapa: 'NOTIFICAR_INSCRIPCION',
            user_id: actorId,
            user_email: actorEmail,
            user_name: actorName,
            user_rol: profile?.rol || '',
            modo_prueba: isTestModeActive,
            baseUrl: typeof window !== 'undefined' ? window.location.origin : '',
          }),
        })
      } catch (notifyErr) {
        console.warn('No se pudo enviar alerta inicial al Jefe de RH Unidad:', notifyErr)
      }

      setShowInscribirModal(false)
      setSelectedVacanteId(targetVacId)
      await fetchAllData()
      setActiveTab('inscripciones')
    } catch (err: any) {
      alert('Error inscribiendo trabajador: ' + err.message)
    } finally {
      setSavingInscripcion(false)
    }
  }

  // 3. MOTOR DE AUTORIZACIÓN POR USUARIO Y CASCADA DE NOTIFICACIONES
  const handleAutorizarEtapa = async (
    post: any,
    etapa: 'RH_UNIDAD' | 'RH_CORPORATIVO' | 'PLAN_DESTINO' | 'LIBERACION_ORIGEN',
    extras?: {
      decision?: 'APROBAR' | 'RECHAZAR' | 'SI' | 'NO'
      fecha_presentacion?: string
      plan_avance?: string
      comentario?: string
      nueva_fecha?: string
    }
  ) => {
    setActorSubmittingId(post.id_postulacion)
    try {
      const baseUrl = typeof window !== 'undefined' ? window.location.origin : ''
      const res = await fetch('/api/movimientos/autorizar-etapa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_postulacion: post.id_postulacion,
          etapa,
          user_id: actorId,
          user_email: actorEmail,
          user_name: actorName,
          user_rol: profile?.rol || '',
          modo_prueba: isTestModeActive,
          baseUrl,
          ...(extras || {}),
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        alert(json.error || 'No se pudo autorizar esta etapa.')
        return false
      }

      if (etapa === 'LIBERACION_ORIGEN') {
        setReprogramTarget(null)
      }
      await fetchAllData()
      if (json.message) {
        alert(json.message)
      }
      return true
    } catch (err: any) {
      alert('Error procesando autorización: ' + err.message)
      return false
    } finally {
      setActorSubmittingId(null)
    }
  }

  // Autorizar en bloque para el rol actual (RH Unidad o RH Corporativo)
  const handleAuthorizeAllRHStage = async (stage: 'RH_UNIDAD' | 'RH_CORPORATIVO') => {
    if (!currentVacante) return
    const list =
      stage === 'RH_UNIDAD'
        ? currentPostulantes.filter((p) => !p.autorizado_rh_local)
        : currentPostulantes.filter((p) => !p.autorizado_rh_corporativo)

    if (list.length === 0) {
      alert('No hay postulantes pendientes para esta firma en la convocatoria seleccionada.')
      return
    }

    let okCount = 0
    for (const p of list) {
      const ok = await handleAutorizarEtapa(p, stage, { decision: 'APROBAR' })
      if (!ok) break
      okCount++
    }
    if (okCount > 0) {
      await fetchAllData()
    }
  }

  // 4. SELECCIÓN POR EL DEPARTAMENTO DE LA VACANTE (MINA) + PLAN DE AVANCE + FECHA Y ENVÍO AUTOMÁTICO DE CORREOS A DEPTOS DE ORIGEN
  const handleSelectCandidateByDestination = async (post: any, selected: boolean, fecha?: string, plan?: string) => {
    const defaultDate =
      fecha ||
      post.fecha_presentacion ||
      currentVacante?.fecha_cita_propuesta ||
      new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0]
    const defaultPlan =
      plan ||
      post.plan_avance_asignado ||
      currentVacante?.plan_avance_departamento ||
      'Presentación en área, evaluación técnica y plan de capacitación.'

    if (selected) {
      // Validación de Prelación Art. 116 C.C.T.: revisar si hay otro candidato inscrito con mayor antigüedad sin colocar
      const masAntiguo = currentPostulantes.find(
        (other) =>
          other.id_postulacion !== post.id_postulacion &&
          other.estatus_movimiento !== 'Movimiento Ejecutado (En Puesto)' &&
          !String(other.estatus_movimiento || '').includes('Rechazado') &&
          !other.seleccionado_por_destino &&
          Number(other.anos_antiguedad || 0) > Number(post.anos_antiguedad || 0)
      )
      if (masAntiguo) {
        const proceedSkip = confirm(
          `⚖️ AVISO DE PRELACIÓN DE ESCALAFÓN (ART. 116 C.C.T. SECC. 45):\n\nEl trabajador "${masAntiguo.nombre_completo}" cuenta con MAYOR ANTIGÜEDAD (${masAntiguo.anos_antiguedad} años) que "${post.nombre_completo}" (${post.anos_antiguedad} años).\n\nConforme al Artículo 116 del C.C.T., tiene preferencia el trabajador con más tiempo salvo dictamen de competencia técnica o declinación.\n\n¿Confirmas seleccionar a "${post.nombre_completo}" dejando constancia para Dirección de RH y Sindicato?`
        )
        if (!proceedSkip) return
      }

      await handleAutorizarEtapa(post, 'PLAN_DESTINO', {
        fecha_presentacion: defaultDate,
        plan_avance: defaultPlan,
      })
      return
    }

    const checkDest = canActForDept(currentVacante?.departamento_destino || 'Mina', currentVacante?.sub_departamento_destino)
    if (!checkDest.allowed) {
      alert(
        `🔒 Bloqueado por Matriz de Reglas: Solo el encargado de ${currentVacante?.departamento_destino || 'Mina'} (${
          checkDest.enc?.correo_encargado
        }) puede modificar esta selección.`
      )
      return
    }

    const { error } = await supabase
      .from('movimientos_postulantes')
      .update({
        seleccionado_por_destino: false,
        estatus_movimiento: 'Autorizado por RH y Corporativo',
      })
      .eq('id_postulacion', post.id_postulacion)

    if (error) {
      alert('Error quitando selección: ' + error.message)
      return
    }
    await fetchAllData()
  }

  const handleDispatchEmailsToOriginDepartments = async () => {
    if (!currentVacante) return
    const selectedCandidates = currentPostulantes.filter((p) => p.seleccionado_por_destino)
    if (selectedCandidates.length === 0) {
      alert('Selecciona primero al menos a un candidato aceptado por el departamento de la vacante.')
      return
    }

    setSendingEmails(true)
    try {
      const baseUrl = typeof window !== 'undefined' ? window.location.origin : ''
      const res = await fetch('/api/movimientos/notificar-departamentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vacante: currentVacante,
          candidatos: selectedCandidates,
          baseUrl,
          modo_prueba: isTestModeActive,
        }),
      })
      const json = await res.json()

      for (const c of selectedCandidates) {
        await supabase
          .from('movimientos_postulantes')
          .update({
            correo_enviado_origen: true,
            fecha_correo_origen: new Date().toISOString(),
            estatus_movimiento:
              c.respuesta_depto_origen === 'Autorizado (Sí)'
                ? 'Confirmado para Mover (SÍ)'
                : 'Esperando Respuesta Depto Origen',
          })
          .eq('id_postulacion', c.id_postulacion)
      }

      await supabase
        .from('movimientos_vacantes')
        .update({ estatus_vacante: 'Esperando Liberación de Departamentos' })
        .eq('id_vacante', currentVacante.id_vacante)

      await fetchAllData()

      const sentSummary = (json.results || [])
        .map((r: any) => {
          const statusTxt = r.sent
            ? '✉️ Correo enviado'
            : r.reason === 'TEST_MODE'
            ? '🧪 Simulado (Modo Prueba)'
            : r.reason === 'PLACEHOLDER_DOMAIN'
            ? 'ℹ️ Omitido (@bacis.com sin buzón real)'
            : '⚠️ Aviso en bandeja interna'
          return `• ${r.encargado} (${r.departamentos}): ${r.trabajadores} trabajador(es) — ${statusTxt}`
        })
        .join('\n')

      alert(
        `📧 Notificaciones procesadas para los Encargados de Origen:\n\n${sentSummary}\n\nCada encargado puede responder "✅ SÍ AUTORIZO" o "⏳ NO / REPROGRAMAR" desde su portal.`
      )
    } catch (err: any) {
      alert('Error enviando avisos a departamentos: ' + err.message)
    } finally {
      setSendingEmails(false)
    }
  }

  // 5. RESPUESTA DEL DEPARTAMENTO DE ORIGEN (SÍ AUTORIZO / NO - REPROGRAMAR FECHA)
  const handleOriginDepartmentResponse = async (post: any, decision: 'SI' | 'NO', comentario?: string, nuevaFecha?: string) => {
    await handleAutorizarEtapa(post, 'LIBERACION_ORIGEN', {
      decision,
      comentario:
        comentario ||
        (decision === 'SI'
          ? `Liberación autorizada por ${actorName}`
          : `No se puede liberar en esa fecha por operación en ${post.departamento_actual}`),
      nueva_fecha: nuevaFecha,
    })
  }

  // 5B. GUARDAR MATRIZ DE REGLAS Y TITULARES + SEEDER OFICIAL DE AUTORIZADORES
  const handleSaveReglas = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    setSavingReglas(true)
    try {
      const payload = {
        nombre_regla: reglas.nombre_regla || DEFAULT_RULES.nombre_regla,
        regla_vacante_libre_obligatoria: Boolean(reglas.regla_vacante_libre_obligatoria),
        regla_orden_secuencial: Boolean(reglas.regla_orden_secuencial),
        regla_bloqueo_por_usuario: Boolean(reglas.regla_bloqueo_por_usuario),
        regla_requiere_jefe_rh_unidad: Boolean(reglas.regla_requiere_jefe_rh_unidad),
        regla_requiere_supt_rh_corporativo: Boolean(reglas.regla_requiere_supt_rh_corporativo),
        regla_requiere_liberacion_origen: Boolean(reglas.regla_requiere_liberacion_origen),
        regla_permitir_efecto_domino: Boolean(reglas.regla_permitir_efecto_domino),
        regla_notificar_correo_automatico: Boolean(reglas.regla_notificar_correo_automatico),
        regla_dias_convocatoria: Number(reglas.regla_dias_convocatoria || 10),
        jefe_rh_unidad_id: reglas.jefe_rh_unidad_id || null,
        jefe_rh_unidad_nombre: reglas.jefe_rh_unidad_nombre || '',
        jefe_rh_unidad_correo: (reglas.jefe_rh_unidad_correo || '').trim().toLowerCase(),
        supt_rh_corporativo_id: reglas.supt_rh_corporativo_id || null,
        supt_rh_corporativo_nombre: reglas.supt_rh_corporativo_nombre || '',
        supt_rh_corporativo_correo: (reglas.supt_rh_corporativo_correo || '').trim().toLowerCase(),
        sindicato_id: reglas.sindicato_id || null,
        sindicato_nombre: reglas.sindicato_nombre || '',
        sindicato_correo: (reglas.sindicato_correo || '').trim().toLowerCase(),
        actualizado_el: new Date().toISOString(),
      }

      if (reglas.id_regla) {
        const { error } = await supabase
          .from('movimientos_reglas_autorizacion')
          .update(payload)
          .eq('id_regla', reglas.id_regla)
        if (error) throw error
      } else {
        const { data: existing } = await supabase.from('movimientos_reglas_autorizacion').select('id_regla').limit(1).maybeSingle()
        if (existing?.id_regla) {
          const { error } = await supabase
            .from('movimientos_reglas_autorizacion')
            .update(payload)
            .eq('id_regla', existing.id_regla)
          if (error) throw error
        } else {
          const { error } = await supabase.from('movimientos_reglas_autorizacion').insert([payload])
          if (error) throw error
        }
      }

      await fetchAllData()
      alert('✅ Matriz de Reglas y Titulares Oficiales guardada correctamente.')
    } catch (err: any) {
      alert('Error guardando reglas (asegúrate de haber ejecutado la actualización del script SQL): ' + err.message)
    } finally {
      setSavingReglas(false)
    }
  }

  const handleSeedAutorizadores = async () => {
    setSeedingAuth(true)
    try {
      const res = await fetch('/api/seed-autorizadores-rh', { method: 'POST' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Error sincronizando autorizadores')
      setSeededAuthModal(json.accounts || [])
      await fetchAllData()
    } catch (err: any) {
      alert('Error creando/sincronizando autorizadores: ' + err.message)
    } finally {
      setSeedingAuth(false)
    }
  }

  const handleUpdateEncargadoUser = async (enc: any, userIdSelected: string) => {
    const matched = perfilesCatalog.find((u) => u.id === userIdSelected)
    if (!matched) return
    const { error } = await supabase
      .from('movimientos_encargados_subdeptos')
      .update({
        id_usuario_encargado: matched.id,
        nombre_encargado: matched.nombre_completo || enc.nombre_encargado,
        correo_encargado: (matched.email || enc.correo_encargado || '').trim().toLowerCase(),
      })
      .eq('id_encargado', enc.id_encargado)

    if (error) {
      alert('Error vinculando usuario encargado: ' + error.message)
      return
    }
    await fetchAllData()
  }

  // 6. VALIDACIÓN DINÁMICA CONECTADA A LA MATRIZ DE REGLAS
  const evaluateChessRules = (post: any, vac: any) => {
    const plazasLibres = Math.max(0, (vac?.plazas_totales || 1) - (vac?.plazas_ocupadas || 0))
    const rule1VacanteLibre = !reglas.regla_vacante_libre_obligatoria || plazasLibres > 0
    const rule2LocalOk = !reglas.regla_requiere_jefe_rh_unidad || Boolean(post.autorizado_rh_local)
    const rule2CorpOk = !reglas.regla_requiere_supt_rh_corporativo || Boolean(post.autorizado_rh_corporativo)
    const rule2RHApproved = rule2LocalOk && rule2CorpOk
    const rule3DestinoPlan = Boolean(post.seleccionado_por_destino && post.fecha_presentacion)
    const rule4OrigenLiberado = !reglas.regla_requiere_liberacion_origen || post.respuesta_depto_origen === 'Autorizado (Sí)'

    const blockers: string[] = []
    if (!rule1VacanteLibre) blockers.push('No hay vacante libre (Plazas llenas — libera primero una plaza)')
    if (!rule2LocalOk) blockers.push(`Falta autorización del Jefe de RH Unidad (${reglas.jefe_rh_unidad_nombre})`)
    if (!rule2CorpOk) blockers.push(`Falta autorización del Supt. de RH Corporativo (${reglas.supt_rh_corporativo_nombre})`)
    if (!rule3DestinoPlan) blockers.push(`El departamento ${vac?.departamento_destino || 'destino'} no ha asignado fecha y plan de avance`)
    if (!rule4OrigenLiberado) {
      if (post.respuesta_depto_origen === 'No / Reprogramar Fecha') {
        blockers.push('El departamento de origen contestó que NO puede en esa fecha (Reprogramar fecha)')
      } else {
        blockers.push(`Falta que el Encargado de ${post.departamento_actual} autorice su salida (SÍ)`)
      }
    }

    return {
      rule1VacanteLibre,
      rule2RHApproved,
      rule3DestinoPlan,
      rule4OrigenLiberado,
      canMove: rule1VacanteLibre && rule2RHApproved && rule3DestinoPlan && rule4OrigenLiberado,
      blockers,
      plazasLibres,
    }
  }

  // MOTOR DEL SIMULADOR DE REGLAS EN VIVO (DRY-RUN SIN AFECTAR BD)
  const simEvaluation = useMemo(() => {
    const encDestinoSim = resolveEncargadoForDept(simState.departamentoDestino, simState.subDepartamentoDestino)
    const encOrigenSim = resolveEncargadoForDept(simState.departamentoOrigen, simState.subDepartamentoOrigen)
    const testMailLower = simState.usuarioPrueba.toLowerCase().trim()

    const r1Ok = !reglas.regla_vacante_libre_obligatoria || simState.plazasLibres > 0
    const r2Ok = !reglas.regla_requiere_jefe_rh_unidad || simState.rhUnidadAprobo
    const r3Ok = !reglas.regla_requiere_supt_rh_corporativo || simState.rhCorpAprobo
    const r4Ok = simState.destinoPlanYFecha
    const r5Ok = !reglas.regla_requiere_liberacion_origen || simState.origenRespuesta === 'Autorizado (Sí)'

    // Identidad esperada según etapa seleccionada en simulador
    let expectedOwnerLabel = ''
    let expectedOwnerEmail = ''
    if (simState.etapaAProbar === 'RH_UNIDAD') {
      expectedOwnerLabel = reglas.jefe_rh_unidad_nombre
      expectedOwnerEmail = reglas.jefe_rh_unidad_correo
    } else if (simState.etapaAProbar === 'RH_CORPORATIVO') {
      expectedOwnerLabel = reglas.supt_rh_corporativo_nombre
      expectedOwnerEmail = reglas.supt_rh_corporativo_correo
    } else if (simState.etapaAProbar === 'PLAN_DESTINO') {
      expectedOwnerLabel = encDestinoSim?.nombre_encargado || `Jefe de ${simState.departamentoDestino}`
      expectedOwnerEmail = encDestinoSim?.correo_encargado || ''
    } else if (simState.etapaAProbar === 'LIBERACION_ORIGEN') {
      expectedOwnerLabel = encOrigenSim?.nombre_encargado || `Jefe de ${simState.departamentoOrigen}`
      expectedOwnerEmail = encOrigenSim?.correo_encargado || ''
    } else {
      expectedOwnerLabel = `${reglas.jefe_rh_unidad_nombre} / ${reglas.sindicato_nombre}`
      expectedOwnerEmail = reglas.jefe_rh_unidad_correo
    }

    const identityPasses =
      !reglas.regla_bloqueo_por_usuario ||
      !expectedOwnerEmail ||
      testMailLower === expectedOwnerEmail.toLowerCase().trim() ||
      (simState.etapaAProbar === 'MOVER_AJEDREZ' &&
        [reglas.jefe_rh_unidad_correo, reglas.supt_rh_corporativo_correo, reglas.sindicato_correo]
          .filter(Boolean)
          .some((m) => m.toLowerCase().trim() === testMailLower))

    // Validación secuencial en la etapa probada
    let sequentialBlocker = ''
    if (reglas.regla_orden_secuencial) {
      if (simState.etapaAProbar === 'RH_CORPORATIVO' && !r2Ok) {
        sequentialBlocker = 'Falta firma previa del Jefe de RH Unidad'
      } else if (simState.etapaAProbar === 'PLAN_DESTINO' && (!r2Ok || !r3Ok)) {
        sequentialBlocker = 'Faltan autorizaciones previas de RH Unidad y/o RH Corporativo'
      } else if (simState.etapaAProbar === 'LIBERACION_ORIGEN' && (!r2Ok || !r3Ok || !r4Ok)) {
        sequentialBlocker = 'Aún no concluyen RH o la definición de Plan/Fecha en Destino'
      }
    }

    const items: SimulacionRuleItem[] = [
      {
        regla: '1. Candado de Vacante / Plaza Libre',
        responsable: `Vacante ${simState.puestoVacante} (${simState.departamentoDestino})`,
        estado: !reglas.regla_vacante_libre_obligatoria ? 'NO_APLICA' : r1Ok ? 'CUMPLE' : 'BLOQUEA',
        detalle: r1Ok
          ? `Hay ${simState.plazasLibres} plaza(s) disponible(s). Pieza desbloqueada para competir.`
          : 'Sin plazas libres (0). Movimiento rechazado hasta liberar plaza.',
      },
      {
        regla: '2. Identidad por Usuario Titular (Candado)',
        responsable: `${expectedOwnerLabel} (${expectedOwnerEmail || 'sin correo'})`,
        estado: !reglas.regla_bloqueo_por_usuario ? 'NO_APLICA' : identityPasses ? 'CUMPLE' : 'BLOQUEA',
        detalle: !reglas.regla_bloqueo_por_usuario
          ? 'Candado estricto desactivado (permite operar desde usuario actual).'
          : identityPasses
          ? `El usuario simulado (${simState.usuarioPrueba}) SÍ coincide con el titular autorizado para ${simState.etapaAProbar}.`
          : `ACCESO BLOQUEADO: El usuario "${simState.usuarioPrueba}" NO es el titular (${expectedOwnerEmail}).`,
      },
      {
        regla: '3. Orden Secuencial Estricto',
        responsable: 'RH Unidad -> RH Corp -> Depto Destino -> Depto Origen',
        estado: !reglas.regla_orden_secuencial ? 'NO_APLICA' : sequentialBlocker ? 'BLOQUEA' : 'CUMPLE',
        detalle: !reglas.regla_orden_secuencial
          ? 'Orden secuencial relajado; etapas pueden firmarse en paralelo.'
          : sequentialBlocker || 'Secuencia respetada correctamente hasta la etapa evaluada.',
      },
      {
        regla: '4. Autorización Jefe de RH Unidad',
        responsable: `${reglas.jefe_rh_unidad_nombre} (${reglas.jefe_rh_unidad_correo})`,
        estado: !reglas.regla_requiere_jefe_rh_unidad ? 'NO_APLICA' : r2Ok ? 'CUMPLE' : 'BLOQUEA',
        detalle: r2Ok ? 'Firma local de RH Unidad aprobada.' : 'Bloqueado: requiere Vo.Bo. del Jefe de RH Unidad.',
      },
      {
        regla: '5. Autorización Supt. RH Corporativo',
        responsable: `${reglas.supt_rh_corporativo_nombre} (${reglas.supt_rh_corporativo_correo})`,
        estado: !reglas.regla_requiere_supt_rh_corporativo ? 'NO_APLICA' : r3Ok ? 'CUMPLE' : 'BLOQUEA',
        detalle: r3Ok ? 'Firma de RH Corporativo aprobada.' : 'Bloqueado: requiere Vo.Bo. del Supt. de RH Corporativo.',
      },
      {
        regla: '6. Plan de Avance y Cita en Destino',
        responsable: `${encDestinoSim?.nombre_encargado} (${encDestinoSim?.correo_encargado})`,
        estado: r4Ok ? 'CUMPLE' : 'BLOQUEA',
        detalle: r4Ok
          ? `Área ${simState.departamentoDestino} definió plan de avance y fecha.`
          : `Falta selección, plan de capacitación y fecha por ${simState.departamentoDestino}.`,
      },
      {
        regla: '7. Liberación Depto/Sub-depto Origen (SÍ/NO)',
        responsable: `${encOrigenSim?.nombre_encargado} (${encOrigenSim?.correo_encargado})`,
        estado: !reglas.regla_requiere_liberacion_origen ? 'NO_APLICA' : r5Ok ? 'CUMPLE' : 'BLOQUEA',
        detalle: r5Ok
          ? `Encargado de ${simState.departamentoOrigen} respondió SÍ autorizo salida.`
          : `Estado "${simState.origenRespuesta}": ${simState.departamentoOrigen} detiene o reprograma la salida.`,
      },
    ]

    const allOk = items.every((i) => i.estado !== 'BLOQUEA')
    const cadenaNotificaciones = [
      `Inscripción Sindicato/Trabajador -> Alerta inmediata a Jefe RH Unidad (${reglas.jefe_rh_unidad_correo})`,
      `Firma RH Unidad -> Dispara alerta + correo a Supt. RH Corporativo (${reglas.supt_rh_corporativo_correo})`,
      `Firma RH Corporativo -> Dispara alerta + correo a ${encDestinoSim?.nombre_encargado} (${encDestinoSim?.correo_encargado})`,
      `Selección/Plan ${simState.departamentoDestino} -> Envía correo SÍ/NO a Encargado Origen (${encOrigenSim?.nombre_encargado} — ${encOrigenSim?.correo_encargado})`,
      simState.origenRespuesta === 'Autorizado (Sí)'
        ? `Respuesta Origen SÍ -> Confirma a ${simState.departamentoDestino}, RH Unidad, RH Corporativo y Sindicato (${reglas.sindicato_correo})`
        : `Respuesta Origen NO/Pendiente -> Avisa de regreso a ${simState.departamentoDestino} y RH para reprogramar fecha`,
    ]

    const efectoDominoMensaje = reglas.regla_permitir_efecto_domino
      ? `EFECTO DOMINÓ ACTIVO: Al mover a ${simState.candidatoNombre} hacia ${simState.puestoVacante} (${simState.departamentoDestino}), se liberará automáticamente su plaza anterior de "${simState.puestoActual}" en "${simState.departamentoOrigen}" abriendo convocatoria de ${reglas.regla_dias_convocatoria} días.`
      : 'Efecto Dominó DESACTIVADO en reglas: al ejecutarse el movimiento no se abrirá vacante automática en origen.'

    return {
      veredicto: (allOk ? 'PROCEDE' : 'BLOQUEADO') as 'PROCEDE' | 'BLOQUEADO',
      items,
      cadenaNotificaciones,
      efectoDominoMensaje,
      encDestinoSim,
      encOrigenSim,
    }
  }, [simState, reglas, encargados])

  // 7. EJECUTAR MOVIMIENTO EN EL TABLERO DE AJEDREZ (Y LIBERAR AUTOMÁTICAMENTE LA PLAZA ANTERIOR — EFECTO DOMINÓ)
  const handleExecuteChessMove = async (post: any) => {
    const vac = vacantes.find((v) => v.id_vacante === post.id_vacante) || currentVacante
    if (!vac) return

    const rules = evaluateChessRules(post, vac)
    if (!rules.canMove) {
      alert(`🛑 MOVIMIENTO BLOQUEADO POR REGLAS DE AJEDREZ:\n\n• ${rules.blockers.join('\n• ')}`)
      return
    }

    const openDominoVacancy = confirm(
      `♟️ ¿Ejecutar movimiento oficial de "${post.nombre_completo}" de [${post.puesto_actual} en ${post.departamento_actual}] hacia [${vac.puesto_vacante} en ${vac.departamento_destino}]?\n\n${
        reglas.regla_permitir_efecto_domino
          ? `Al mover esta pieza, su puesto anterior (${post.puesto_actual} en ${post.departamento_actual}) quedará libre y se abrirá automáticamente su vacante en el tablero.`
          : 'Se registrará el traslado y su estancia histórica sin apertura automática de plaza dominó.'
      }`
    )
    if (!openDominoVacancy) return

    try {
      // 1. Actualizar estatus de la postulación
      await supabase
        .from('movimientos_postulantes')
        .update({
          estatus_movimiento: 'Movimiento Ejecutado (En Puesto)',
          fecha_ejecucion_movimiento: new Date().toISOString(),
        })
        .eq('id_postulacion', post.id_postulacion)

      await supabase
        .from('movimientos_bandeja_notificaciones')
        .update({ atendida: true, leida: true })
        .eq('id_postulacion', post.id_postulacion)

      // 2. Ocupar la plaza en la vacante destino
      const nextOcupadas = (vac.plazas_ocupadas || 0) + 1
      const isFull = nextOcupadas >= (vac.plazas_totales || 1)
      await supabase
        .from('movimientos_vacantes')
        .update({
          plazas_ocupadas: nextOcupadas,
          estatus_vacante: isFull ? 'Cubierta / Cerrada' : vac.estatus_vacante,
        })
        .eq('id_vacante', vac.id_vacante)

      const moveStartDate = post.fecha_presentacion || new Date().toISOString().split('T')[0]

      // 3. Cerrar etapas activas previas ANTES de insertar el nuevo puesto en el historial
      if (post.id_empleado) {
        await supabase
          .from('movimientos_historial_estancia')
          .update({
            activo_en_puesto: false,
            fecha_fin: moveStartDate,
          })
          .eq('id_empleado', post.id_empleado)
          .eq('activo_en_puesto', true)
      } else if (post.numero_empleado) {
        await supabase
          .from('movimientos_historial_estancia')
          .update({
            activo_en_puesto: false,
            fecha_fin: moveStartDate,
          })
          .eq('numero_empleado', String(post.numero_empleado))
          .eq('activo_en_puesto', true)
      }

      // 3.1 Crear registro en el Historial de Estancia (donde se cuentan los días y se califica)
      await supabase.from('movimientos_historial_estancia').insert([
        {
          id_postulacion: post.id_postulacion,
          id_vacante: vac.id_vacante,
          id_empleado: post.id_empleado || null,
          nombre_completo: post.nombre_completo,
          numero_empleado: post.numero_empleado,
          departamento_origen: post.departamento_actual,
          sub_departamento_origen: post.sub_departamento_actual,
          puesto_origen: post.puesto_actual,
          departamento_asignado: vac.departamento_destino,
          sub_departamento_asignado: vac.sub_departamento_destino,
          puesto_asignado: vac.puesto_vacante,
          fecha_inicio: moveStartDate,
          dias_acumulados: 1,
          dictamen: 'En Periodo de Prueba / Capacitación',
          activo_en_puesto: true,
        },
      ])

      // 3.2 Actualizar PUESTO y DEPARTAMENTO oficial en empleados Y en empleado_adscripciones para que Mi Departamento y el Padrón concuerden al 100%
      let targetEmpId = post.id_empleado || null
      if (!targetEmpId && post.numero_empleado) {
        const matchedByNum = empleadosCatalog.find(
          (e) => String(e.numero_empleado || '').trim() === String(post.numero_empleado).trim()
        )
        if (matchedByNum) targetEmpId = matchedByNum.id_empleado
      }

      if (targetEmpId) {
        await supabase
          .from('empleados')
          .update({
            puesto: vac.puesto_vacante,
            departamento: vac.departamento_destino,
          })
          .eq('id_empleado', targetEmpId)

        // Sincronizar también empleado_adscripciones con cat_departamentos y cat_puestos
        const [{ data: deptsMatch }, { data: puestosMatch }] = await Promise.all([
          supabase.from('cat_departamentos').select('id_departamento, departamento').eq('activo', true),
          supabase.from('cat_puestos').select('id_puesto, puesto').eq('activo', true),
        ])
        const targetDeptRow = (deptsMatch || []).find(
          (d: any) =>
            (d.departamento || '').trim().toLowerCase() === (vac.departamento_destino || '').trim().toLowerCase() ||
            (d.departamento || '').trim().toLowerCase().includes((vac.departamento_destino || '').trim().toLowerCase())
        )
        const targetPuestoRow = (puestosMatch || []).find(
          (p: any) => (p.puesto || '').trim().toLowerCase() === (vac.puesto_vacante || '').trim().toLowerCase()
        )
        if (targetDeptRow?.id_departamento) {
          const adsUpdate: any = { id_departamento: targetDeptRow.id_departamento }
          if (targetPuestoRow?.id_puesto) adsUpdate.id_puesto = targetPuestoRow.id_puesto
          const { data: existingAds } = await supabase
            .from('empleado_adscripciones')
            .select('id_adscripcion')
            .eq('id_empleado', targetEmpId)
            .limit(1)
          if (existingAds && existingAds.length > 0) {
            await supabase
              .from('empleado_adscripciones')
              .update(adsUpdate)
              .eq('id_empleado', targetEmpId)
          }
        }
      } else if (post.numero_empleado) {
        await supabase
          .from('empleados')
          .update({
            puesto: vac.puesto_vacante,
            departamento: vac.departamento_destino,
          })
          .eq('numero_empleado', String(post.numero_empleado))
      }

      // 4. EFECTO DOMINÓ DE AJEDREZ (según regla configurada)
      let dominoFolio = ''
      let dominoVacId = ''
      if (reglas.regla_permitir_efecto_domino) {
        dominoFolio = `CONV-DOM-${new Date().getFullYear().toString().slice(-2)}-${Math.floor(100 + Math.random() * 900)}`
        const todayStr = new Date().toISOString().split('T')[0]
        const diasConv = Number(reglas.regla_dias_convocatoria || 10)
        const closeDays = new Date(Date.now() + diasConv * 86400000).toISOString().split('T')[0]

        const { data: domCreated } = await supabase
          .from('movimientos_vacantes')
          .insert([
            {
              folio_convocatoria: dominoFolio,
              puesto_vacante: post.puesto_actual,
              departamento_destino: post.departamento_actual,
              sub_departamento_destino: post.sub_departamento_actual || post.departamento_actual,
              plazas_totales: 1,
              plazas_ocupadas: 0,
              origen_vacante: 'Liberada por Movimiento (Efecto Dominó)',
              liberada_por_nombre: post.nombre_completo,
              categoria_tabulador: 'Sindicalizado / Escalafón',
              requisitos: `Vacante liberada por ascenso de ${post.nombre_completo} a ${vac.puesto_vacante}. Periodo de ${diasConv} días abierto para postulaciones conforme al Art. 116 C.C.T.`,
              fecha_apertura: todayStr,
              fecha_cierre_inscripcion: closeDays,
              dias_convocatoria: diasConv,
              estatus_vacante: `Convocatoria Abierta (${diasConv} Días)`,
            },
          ])
          .select()
          .maybeSingle()
        if (domCreated?.id_vacante) dominoVacId = domCreated.id_vacante
      }

      // 5. Bitácora de avisos y notificación inmediata a Dirección de RH, Depto Destino, Depto Origen y Sindicato
      await supabase.from('movimientos_notificaciones_log').insert([
        {
          id_vacante: vac.id_vacante,
          id_postulacion: post.id_postulacion,
          tipo_aviso: 'MOVIMIENTO_AJEDREZ',
          remitente: `Tablero de Escalafón (${actorName})`,
          destinatarios: `Dirección de RH (Corp y Unidad), ${vac.departamento_destino}, ${post.departamento_actual} y Sindicato Secc. 45`,
          asunto: `♟️ Movimiento Ejecutado: ${post.nombre_completo} -> ${vac.puesto_vacante} (${vac.departamento_destino})`,
          mensaje: `${post.nombre_completo} ocupó la plaza de ${vac.puesto_vacante} en ${vac.departamento_destino}.${
            dominoFolio
              ? ` En automático se liberó su plaza anterior de ${post.puesto_actual} en ${post.departamento_actual} (Nueva convocatoria ${dominoFolio}).`
              : ''
          }`,
          correo_enviado: false,
        },
      ])

      await fetch('/api/movimientos/autorizar-etapa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_postulacion: post.id_postulacion,
          etapa: 'EJECUTAR_MOVIMIENTO',
          domino_folio: dominoFolio || undefined,
          user_id: actorId,
          user_email: actorEmail,
          user_name: actorName,
          user_rol: profile?.rol || '',
          modo_prueba: isTestModeActive,
          baseUrl: typeof window !== 'undefined' ? window.location.origin : '',
        }),
      }).catch(() => {})

      if (dominoVacId) {
        await fetch('/api/movimientos/autorizar-etapa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id_vacante: dominoVacId,
            etapa: 'PUBLICAR_VACANTE',
            user_id: actorId,
            user_email: actorEmail,
            user_name: actorName,
            user_rol: profile?.rol || '',
            modo_prueba: isTestModeActive,
            baseUrl: typeof window !== 'undefined' ? window.location.origin : '',
          }),
        }).catch(() => {})
      }

      await fetchAllData()
      alert(
        `♟️ ¡Movimiento ejecutado con éxito!\n\n1) ${post.nombre_completo} ya está activo en ${vac.puesto_vacante} (${vac.departamento_destino}) y comenzó su conteo de días en el Historial.${
          dominoFolio ? `\n2) Su puesto anterior (${post.puesto_actual} en ${post.departamento_actual}) quedó liberado automáticamente con la nueva convocatoria ${dominoFolio}.` : ''
        }`
      )
    } catch (err: any) {
      alert('Error ejecutando movimiento: ' + err.message)
    }
  }

  // Liberar una plaza manualmente en una vacante si alguien se regresó
  const handleLiberarPlazaVacante = async (vac: any) => {
    const nextOcupadas = Math.max(0, (vac.plazas_ocupadas || 0) - 1)
    await supabase
      .from('movimientos_vacantes')
      .update({
        plazas_ocupadas: nextOcupadas,
        estatus_vacante: 'En Selección y Plan de Avance',
      })
      .eq('id_vacante', vac.id_vacante)
    await fetchAllData()
  }

  // ==========================================================================
  // CLASIFICADOR OFICIAL DE NÓMINA (SEMANAL / QUINCENAL) Y SINDICATO (SECC. 45 / CONFIANZA)
  // Y CONEXIÓN CON BENEFICIARIOS (CLÍNICA MÉDICA)
  // ==========================================================================
  const classifyWorkerRegimen = (puestoRaw?: string | null, deptoRaw?: string | null, empObj?: any) => {
    return getEmployeeRegimenClassification({
      ...empObj,
      puesto: puestoRaw || empObj?.puesto,
      departamento: deptoRaw || empObj?.departamento,
    })
  }

  const beneficiariosByEmpId = useMemo(() => {
    const map = new Map<string, any[]>()
    pacientesCatalog.forEach((pac) => {
      if (!pac.id_empleado || isTitularPatient(pac)) return
      const key = String(pac.id_empleado)
      const list = map.get(key) || []
      list.push(pac)
      map.set(key, list)
    })
    return map
  }, [pacientesCatalog])

  const getWorkerBeneficiarios = (idEmpleado?: string | null) => {
    if (!idEmpleado) return []
    return beneficiariosByEmpId.get(String(idEmpleado)) || []
  }

  const [showFlowchartDiagram, setShowFlowchartDiagram] = useState(true)
  const [creatingExpedienteId, setCreatingExpedienteId] = useState<string | null>(null)
  const [dominoCycleDecisionModal, setDominoCycleDecisionModal] = useState<{
    histItem: any
    puestoLiberado: string
    deptoLiberado: string
    subDeptoLiberado: string
    esVacantePeonBase: boolean
  } | null>(null)

  // Detecta si un puesto liberado es categoría base (Peón / Ayudante General) donde ya se puede cerrar el ciclo de escalafón
  const isPeonOrBaseCategory = (puestoRaw?: string | null) => {
    const p = String(puestoRaw || '').toUpperCase()
    return (
      p.includes('PEON') ||
      p.includes('PEÓN') ||
      p.includes('AYUDANTE GENERAL') ||
      p.includes('LIMPIEZA') ||
      p.includes('OPERARIO GENERAL')
    )
  }

  // Paso 1: Dirección de RH autoriza la vacante abierta y la publica formalmente
  const handleAuthorizeVacanteByDireccionRH = async (vacTarget?: any) => {
    const v = vacTarget || currentVacante
    if (!v) return
    setSendingEmails(true)
    try {
      await supabase
        .from('movimientos_vacantes')
        .update({
          estatus_rh_corporativo: 'Autorizado',
          autorizado_rh_corporativo_por: reglas.supt_rh_corporativo_nombre || actorName,
          estatus_vacante: `Autorizada por Dirección RH • Publicada (${v.dias_convocatoria || 10} Días)`,
        })
        .eq('id_vacante', v.id_vacante)

      await handleBroadcastVacanteToDepartments(v)
    } catch (err: any) {
      alert('Error autorizando publicación de vacante: ' + err.message)
    } finally {
      setSendingEmails(false)
    }
  }

  // Paso 6: Decisión sobre la vacante liberada al aceptar al trabajador tras los 25 días de prueba
  const handleConfirmDominoCycleDecision = async (mode: 'ABRIR_POSTULACION' | 'CERRAR_CICLO_PEON') => {
    if (!dominoCycleDecisionModal) return
    const { histItem, puestoLiberado, deptoLiberado, subDeptoLiberado } = dominoCycleDecisionModal
    try {
      if (mode === 'ABRIR_POSTULACION') {
        const dominoFolio = `CONV-ESC-${new Date().getFullYear().toString().slice(-2)}-${Math.floor(100 + Math.random() * 900)}`
        const todayStr = new Date().toISOString().split('T')[0]
        const diasConv = Number(reglas.regla_dias_convocatoria || 10)
        const closeDays = new Date(Date.now() + diasConv * 86400000).toISOString().split('T')[0]

        const { data: domCreated } = await supabase
          .from('movimientos_vacantes')
          .insert([
            {
              folio_convocatoria: dominoFolio,
              puesto_vacante: puestoLiberado,
              departamento_destino: deptoLiberado,
              sub_departamento_destino: subDeptoLiberado || deptoLiberado,
              plazas_totales: 1,
              plazas_ocupadas: 0,
              origen_vacante: 'Liberada al Acreditar 25 Días de Prueba (Acreditable para Postulación)',
              liberada_por_nombre: histItem.nombre_completo,
              categoria_tabulador: 'Sindicalizado / Escalafón',
              requisitos: `Vacante liberada tras aceptación definitiva de ${histItem.nombre_completo} (25 días de prueba acreditados). Pendiente de autorización de Dirección de RH para publicación.`,
              fecha_apertura: todayStr,
              fecha_cierre_inscripcion: closeDays,
              dias_convocatoria: diasConv,
              estatus_vacante: 'Pendiente Autorización Dirección RH para Publicar',
            },
          ])
          .select()
          .maybeSingle()

        await supabase.from('movimientos_notificaciones_log').insert([
          {
            id_vacante: domCreated?.id_vacante || histItem.id_vacante || null,
            id_postulacion: histItem.id_postulacion || null,
            tipo_aviso: 'VACANTE_LIBERADA_POSTULACION',
            remitente: `Seguimiento 25 Días (${actorName})`,
            destinatarios: `RH Local (${reglas.jefe_rh_unidad_nombre}) y Dirección de RH (${reglas.supt_rh_corporativo_nombre})`,
            asunto: `🔄 Vacante Liberada Acreditable para Postulación: ${puestoLiberado} (${deptoLiberado})`,
            mensaje: `Al ser aceptado definitivamente ${histItem.nombre_completo} tras sus 25 días de prueba en ${histItem.puesto_asignado}, quedó liberada su plaza anterior de "${puestoLiberado}" en ${deptoLiberado}. Se abrió el folio ${dominoFolio} para autorización de Dirección de RH y nueva convocatoria de escalafón.`,
            correo_enviado: false,
          },
        ])

        setDominoCycleDecisionModal(null)
        await fetchAllData()
        alert(
          `🔄 ¡Nueva Vacante Acreditable Abierta (${dominoFolio})!\n\nSe notificó a RH Local y Dirección de RH que el puesto "${puestoLiberado}" en ${deptoLiberado} (dejado por ${histItem.nombre_completo}) pasa a nueva convocatoria de escalafón.`
        )
      } else {
        await supabase.from('movimientos_notificaciones_log').insert([
          {
            id_vacante: histItem.id_vacante || null,
            id_postulacion: histItem.id_postulacion || null,
            tipo_aviso: 'CIERRE_CICLO_VACANTE_PEON',
            remitente: `Cierre de Ciclo Escalafón (${actorName})`,
            destinatarios: `RH Local (${reglas.jefe_rh_unidad_nombre}) y Dirección de RH (${reglas.supt_rh_corporativo_nombre})`,
            asunto: `🏁 Ciclo de Escalafón Cerrado (Vacante Base / Peón): ${puestoLiberado} (${deptoLiberado})`,
            mensaje: `Tras la aceptación definitiva de ${histItem.nombre_completo} (25 días de prueba) en ${histItem.puesto_asignado}, su plaza anterior de "${puestoLiberado}" (${deptoLiberado}) fue clasificada como Categoría Base / Peón. Se cierra el ciclo de escalafón interno y se avisa a RH Local y Dirección de RH para contratación directa o cierre de cadena.`,
            correo_enviado: false,
          },
        ])

        setDominoCycleDecisionModal(null)
        await fetchAllData()
        alert(
          `🏁 ¡Ciclo de Escalafón Cerrado Correctamente!\n\nSe notificó a RH Local (${reglas.jefe_rh_unidad_nombre}) y a Dirección de RH (${reglas.supt_rh_corporativo_nombre}) que la vacante liberada de "${puestoLiberado}" (${deptoLiberado}) es de categoría Base/Peón, por lo que concluye la cadena de escalafón.`
        )
      }
    } catch (err: any) {
      alert('Error procesando decisión de vacante liberada: ' + err.message)
    }
  }

  // Resuelve el id_empleado real de cualquier postulante (aunque se haya metido directo por nombre o ficha)
  const resolvePostulanteEmpleadoId = (post: any): string | null => {
    if (!post) return null
    if (post.id_empleado && empleadosCatalog.some((e) => String(e.id_empleado) === String(post.id_empleado))) {
      return String(post.id_empleado)
    }
    if (post.numero_empleado) {
      const byNum = empleadosCatalog.find(
        (e) => String(e.numero_empleado || '').trim() === String(post.numero_empleado).trim()
      )
      if (byNum?.id_empleado) return String(byNum.id_empleado)
    }
    if (post.nombre_completo) {
      const targetKey = normalizeNameTokens(post.nombre_completo).join('|')
      if (targetKey) {
        const byName = empleadosCatalog.find(
          (e) => normalizeNameTokens(getEmployeeFullName(e)).join('|') === targetKey
        )
        if (byName?.id_empleado) return String(byName.id_empleado)
      }
    }
    return null
  }

  // Si un postulante se capturó manualmente y no tenía registro en empleados, crea su expediente completo con 1 clic
  const handleCreateMissingExpedienteForPostulante = async (post: any) => {
    if (!post) return
    setCreatingExpedienteId(post.id_postulacion)
    try {
      const parts = String(post.nombre_completo || 'TRABAJADOR GENERAL')
        .trim()
        .toUpperCase()
        .split(/\s+/)
      let nombre = parts[0] || 'TRABAJADOR'
      let paterno = parts[1] || 'GENERAL'
      let materno = parts.slice(2).join(' ') || null
      if (parts.length >= 3) {
        materno = parts[parts.length - 1]
        paterno = parts[parts.length - 2]
        nombre = parts.slice(0, parts.length - 2).join(' ')
      }

      const maxNum = empleadosCatalog.reduce((acc, e) => Math.max(acc, Number(e.numero_empleado || 0)), 1000)
      const numEmp = Number(post.numero_empleado) || maxNum + 1
      const anos = Number(post.anos_antiguedad || 2)
      const ingresoDate = new Date(Date.now() - Math.round(anos * 365.25) * 86400000).toISOString().split('T')[0]

      const { data: createdEmp, error: createErr } = await supabase
        .from('empleados')
        .insert([
          {
            numero_empleado: numEmp,
            nombre,
            apellido_paterno: paterno,
            apellido_materno: materno,
            departamento: canonicalizeDepartment(post.departamento_actual || 'MINA').officialName,
            puesto: post.puesto_actual || 'OPERATIVO GENERAL',
            telefono: post.celular || null,
            estado_empleado: 'Activo',
          },
        ])
        .select('id_empleado')
        .single()

      if (createErr) throw createErr

      if (createdEmp?.id_empleado) {
        await supabase.from('empleado_ingreso').insert([
          {
            id_empleado: createdEmp.id_empleado,
            fecha_ingreso: ingresoDate,
          },
        ])
        await supabase
          .from('movimientos_postulantes')
          .update({ id_empleado: createdEmp.id_empleado, numero_empleado: String(numEmp) })
          .eq('id_postulacion', post.id_postulacion)
      }

      await fetchAllData()
      alert(`✅ Expediente creado y vinculado en el Directorio General para ${post.nombre_completo} (Ficha #${numEmp}).`)
    } catch (err: any) {
      alert('Error creando expediente para el trabajador: ' + err.message)
    } finally {
      setCreatingExpedienteId(null)
    }
  }

  // Handler cuando el usuario ARRASTRA a un trabajador y lo SUELTA en un Lugar Vacío (Drop Zone)
  const handleDropWorkerOnSlot = async (vac: any, slotIndex: number, isOccupiedSlot: boolean, customDragged?: any) => {
    const item = customDragged || draggedWorker
    setHoveredSlotKey(null)
    setDraggedWorker(null)
    if (!item || !vac) return

    if (isOccupiedSlot) {
      alert(
        `🛑 LUGAR OCUPADO (REGLA RH / ART. 116 C.C.T.):\n\nNo puedes colocar a "${item.displayName}" en la Plaza #${slotIndex + 1} de ${vac.puesto_vacante} porque ya está ocupada.\n\nArrástralo a un LUGAR VACÍO disponible o libera primero la plaza.`
      )
      return
    }

    // Verificar si ya está inscrito como postulante en esta vacante
    const existingPost = postulantes.find(
      (p) =>
        p.id_vacante === vac.id_vacante &&
        ((item.id_empleado && String(p.id_empleado) === String(item.id_empleado)) ||
          (p.nombre_completo || '').trim().toUpperCase() === (item.displayName || '').trim().toUpperCase())
    )

    if (existingPost) {
      const rules = evaluateChessRules(existingPost, vac)
      if (rules.canMove) {
        await handleExecuteChessMove(existingPost)
      } else {
        setDropValidationModal({
          vac,
          slotIndex,
          post: existingPost,
          rules,
          isDirectFromRoster: false,
        })
      }
      return
    }

    // Si fue arrastrado directo desde el Padrón (Semanal / Quincenal) hacia el lugar vacío:
    const syntheticPost = {
      id_vacante: vac.id_vacante,
      id_empleado: item.id_empleado || null,
      nombre_completo: item.displayName,
      numero_empleado: item.numero_empleado || '',
      departamento_actual: item.deptoActual || 'Planta de Beneficio',
      sub_departamento_actual: item.deptoActual || 'General',
      puesto_actual: item.puestoActual || 'Operativo General',
      puesto_postulado: vac.puesto_vacante,
      anos_antiguedad: item.anos_antiguedad || 2.5,
      autorizado_rh_local: false,
      autorizado_rh_corporativo: false,
      seleccionado_por_destino: false,
      fecha_presentacion: new Date().toISOString().split('T')[0],
      respuesta_depto_origen: 'Pendiente de Respuesta',
    }
    const rules = evaluateChessRules(syntheticPost, vac)
    setDropValidationModal({
      vac,
      slotIndex,
      post: syntheticPost,
      emp: item.emp,
      rules,
      isDirectFromRoster: true,
    })
  }

  // Opción 1 en Modal de Drop: Inscribir formalmente en la vacante y enviar a flujo de firmas
  const handleEnrollFromDropModal = async () => {
    if (!dropValidationModal) return
    setExecutingDropMove(true)
    try {
      const { vac, post } = dropValidationModal
      const encOrigen = resolveEncargadoForDept(post.departamento_actual, post.sub_departamento_actual)
      const todayStr = new Date().toISOString().split('T')[0]

      const { data: insertedDropPost, error } = await supabase
        .from('movimientos_postulantes')
        .insert([
          {
            id_vacante: vac.id_vacante,
            id_empleado: post.id_empleado || null,
            nombre_completo: post.nombre_completo,
            numero_empleado: post.numero_empleado || '',
            fecha_inscripcion: todayStr,
            departamento_actual: post.departamento_actual,
            sub_departamento_actual: post.sub_departamento_actual,
            puesto_actual: post.puesto_actual,
            puesto_postulado: vac.puesto_vacante,
            anos_antiguedad: Number(post.anos_antiguedad || 2),
            tiene_anos_experiencia: true,
            tiene_experiencia_puesto: true,
            requiere_capacitacion_previa: false,
            encargado_origen_nombre: encOrigen.nombre_encargado,
            encargado_origen_correo: encOrigen.correo_encargado,
            respuesta_depto_origen: 'Pendiente de Respuesta',
            estatus_movimiento: 'Inscrito en Convocatoria',
          },
        ])
        .select()
        .single()
      if (error) throw error

      if (insertedDropPost?.id_postulacion) {
        await fetch('/api/movimientos/autorizar-etapa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id_postulacion: insertedDropPost.id_postulacion,
            etapa: 'NOTIFICAR_INSCRIPCION',
            user_id: actorId,
            user_email: actorEmail,
            user_name: actorName,
            user_rol: profile?.rol || '',
            modo_prueba: isTestModeActive,
            baseUrl: typeof window !== 'undefined' ? window.location.origin : '',
          }),
        }).catch(() => {})
      }

      setDropValidationModal(null)
      setSelectedVacanteId(vac.id_vacante)
      await fetchAllData()
      alert(
        `✅ "${post.nombre_completo}" quedó inscrito en la vacante "${vac.puesto_vacante}" y se solicitaron los permisos necesarios de RH y Jefatura.`
      )
    } catch (e: any) {
      alert('Error inscribiendo trabajador: ' + e.message)
    } finally {
      setExecutingDropMove(false)
    }
  }

  // Opción 2 en Modal de Drop: Otorgar permisos faltantes (Autorización Ejecutiva RH) y colocar en el lugar vacío inmediatamente
  const handleFastTrackAuthorizeAndPlace = async () => {
    if (!dropValidationModal) return
    setExecutingDropMove(true)
    try {
      const { vac, post, isDirectFromRoster } = dropValidationModal
      const todayStr = new Date().toISOString().split('T')[0]
      const encOrigen = resolveEncargadoForDept(post.departamento_actual, post.sub_departamento_actual)

      let targetPost = post

      if (isDirectFromRoster || !post.id_postulacion) {
        const { data: inserted, error: insErr } = await supabase
          .from('movimientos_postulantes')
          .insert([
            {
              id_vacante: vac.id_vacante,
              id_empleado: post.id_empleado || null,
              nombre_completo: post.nombre_completo,
              numero_empleado: post.numero_empleado || '',
              fecha_inscripcion: todayStr,
              departamento_actual: post.departamento_actual,
              sub_departamento_actual: post.sub_departamento_actual,
              puesto_actual: post.puesto_actual,
              puesto_postulado: vac.puesto_vacante,
              anos_antiguedad: Number(post.anos_antiguedad || 2),
              tiene_anos_experiencia: true,
              tiene_experiencia_puesto: true,
              requiere_capacitacion_previa: false,
              encargado_origen_nombre: encOrigen.nombre_encargado,
              encargado_origen_correo: encOrigen.correo_encargado,
              autorizado_rh_local: true,
              autorizado_rh_local_por: actorName,
              autorizado_rh_corporativo: true,
              autorizado_rh_corporativo_por: actorName,
              seleccionado_por_destino: true,
              seleccionado_por_usuario: actorName,
              fecha_presentacion: todayStr,
              respuesta_depto_origen: 'Autorizado (Sí)',
              estatus_movimiento: 'Autorizado para Movimiento',
            },
          ])
          .select()
          .single()
        if (insErr) throw insErr
        targetPost = inserted
      } else {
        const { data: updated, error: updErr } = await supabase
          .from('movimientos_postulantes')
          .update({
            autorizado_rh_local: true,
            autorizado_rh_local_por: actorName,
            autorizado_rh_corporativo: true,
            autorizado_rh_corporativo_por: actorName,
            seleccionado_por_destino: true,
            seleccionado_por_usuario: actorName,
            fecha_presentacion: post.fecha_presentacion || todayStr,
            respuesta_depto_origen: 'Autorizado (Sí)',
            estatus_movimiento: 'Autorizado para Movimiento',
          })
          .eq('id_postulacion', post.id_postulacion)
          .select()
          .single()
        if (updErr) throw updErr
        targetPost = updated
      }

      setDropValidationModal(null)
      await handleExecuteChessMove(targetPost)
    } catch (e: any) {
      alert('Error al autorizar y colocar en lugar vacío: ' + e.message)
    } finally {
      setExecutingDropMove(false)
    }
  }

  // 8. GUARDAR CALIFICACIÓN Y DÍAS DE ESTANCIA DEL DEPARTAMENTO ASIGNADO
  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!evaluatingItem) return
    try {
      const endDate = evalForm.fecha_fin || new Date().toISOString().split('T')[0]
      const dias = diffDaysInclusive(evaluatingItem.fecha_inicio, endDate)

      const { error } = await supabase
        .from('movimientos_historial_estancia')
        .update({
          calificacion: Number(evalForm.calificacion),
          dictamen: evalForm.dictamen,
          comentarios_desempeno: evalForm.comentarios_desempeno,
          fecha_fin: evalForm.fecha_fin || null,
          dias_acumulados: dias,
          evaluado_por: profile?.nombre_completo || `Jefatura ${evaluatingItem.departamento_asignado}`,
          fecha_evaluacion: new Date().toISOString(),
          activo_en_puesto: evalForm.dictamen !== 'Regresado a Puesto Anterior',
        })
        .eq('id_historial', evaluatingItem.id_historial)

      if (error) throw error

      // Si el departamento dictaminó regresarlo a su puesto anterior, liberar la plaza automáticamente
      if (evalForm.dictamen === 'Regresado a Puesto Anterior' && evaluatingItem.id_vacante) {
        const vac = vacantes.find((v) => v.id_vacante === evaluatingItem.id_vacante)
        if (vac) {
          await handleLiberarPlazaVacante(vac)
        }
      }

      await supabase.from('movimientos_notificaciones_log').insert([
        {
          id_vacante: evaluatingItem.id_vacante || null,
          id_postulacion: evaluatingItem.id_postulacion || null,
          tipo_aviso: 'CALIFICACION_DEPTO',
          remitente: `Departamento ${evaluatingItem.departamento_asignado}`,
          destinatarios: 'RH Local, Dirección de RH, Sindicato y Expediente',
          asunto: `⭐ Evaluación 25 Días: ${evaluatingItem.nombre_completo} (${evalForm.calificacion}/10) — ${evalForm.dictamen}`,
          mensaje: `El departamento ${evaluatingItem.departamento_asignado} evaluó el seguimiento de 25 días de ${evaluatingItem.nombre_completo} en el puesto de ${evaluatingItem.puesto_asignado} (${dias} días de estancia) con ${evalForm.calificacion}/10 — Dictamen: ${evalForm.dictamen}.`,
          correo_enviado: false,
        },
      ])

      const acceptedSnapshot = evaluatingItem
      const isAcceptedFinal =
        evalForm.dictamen === 'Aprobado Definitivo en el Puesto' ||
        evalForm.dictamen === 'Promovido a Siguiente Categoría'

      setEvaluatingItem(null)
      await fetchAllData()

      // Si el trabajador es ACEPTADO al concluir su prueba de 25 días: abrir modal automático para RH Local y Dirección de RH
      // para liberar su vacante anterior y decidir si es Acreditable para Postulación o Vacante de Peón (Cerrar Ciclo)
      if (isAcceptedFinal && acceptedSnapshot) {
        const puestoAnt = acceptedSnapshot.puesto_origen || 'Peón General'
        const deptoAnt = acceptedSnapshot.departamento_origen || 'Planta de Beneficio'
        const subDeptoAnt = acceptedSnapshot.sub_departamento_origen || deptoAnt
        setDominoCycleDecisionModal({
          histItem: acceptedSnapshot,
          puestoLiberado: puestoAnt,
          deptoLiberado: deptoAnt,
          subDeptoLiberado: subDeptoAnt,
          esVacantePeonBase: isPeonOrBaseCategory(puestoAnt),
        })
      }
    } catch (err: any) {
      alert('Error guardando calificación: ' + err.message)
    }
  }

  // Guardar nuevo Encargado Multi-Subdepartamento
  const handleSaveEncargado = async (e: React.FormEvent) => {
    e.preventDefault()
    const subs = encargadoForm.sub_departamentos_csv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const { error } = await supabase.from('movimientos_encargados_subdeptos').insert([
      {
        nombre_encargado: encargadoForm.nombre_encargado.trim(),
        correo_encargado: encargadoForm.correo_encargado.trim(),
        cargo: encargadoForm.cargo.trim(),
        departamento_principal: encargadoForm.departamento_principal.trim(),
        sub_departamentos: subs.length > 0 ? subs : [encargadoForm.departamento_principal.trim()],
      },
    ])
    if (error) {
      alert('Error guardando encargado: ' + error.message)
      return
    }
    setShowEncargadoModal(false)
    setEncargadoForm({
      nombre_encargado: '',
      correo_encargado: '',
      cargo: 'Jefe / Encargado de Áreas',
      departamento_principal: '',
      sub_departamentos_csv: '',
    })
    await fetchAllData()
  }

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-amber-500" />
      </div>
    )
  }

  if (schemaMissing) {
    return (
      <div className="max-w-2xl mx-auto mt-12 bg-amber-50 border-2 border-amber-300 rounded-3xl p-8 text-center space-y-4">
        <AlertTriangle className="w-12 h-12 text-amber-500 mx-auto" />
        <h2 className="text-xl font-black text-zinc-900 uppercase">
          Activar Base de Datos de Movimientos, Escalafón Sindical y Ajedrez
        </h2>
        <p className="text-sm text-zinc-700">
          Ejecuta el script <code className="bg-amber-100 px-2 py-0.5 rounded font-mono font-bold">SQL_MOVIMIENTOS_SINDICATO_VACANTES.sql</code> en el{' '}
          <strong>SQL Editor de Supabase</strong> para habilitar las tablas de convocatorias de 10 días, postulantes, encargados multi-subdepartamento, correos interactivos e historial con calificaciones.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-24">
      {/* HEADER PRINCIPAL */}
      <div className="bg-zinc-950 text-white rounded-3xl p-6 md:p-8 border border-zinc-800 shadow-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0">
            <Layers className="w-7 h-7 text-amber-400" />
          </div>
          <div>
            <span className="text-[10px] font-mono font-black uppercase tracking-widest text-amber-400">
              Sindicato Secc. 45 • Nómina Semanal y Quincenal • Beneficiarios • Reglas RH &amp; Art. 116 C.C.T.
            </span>
            <h1 className="text-2xl md:text-3xl font-black uppercase tracking-tight">
              Centro Maestro de Escalafón, Vacantes y Movimientos (Arrastrar a Lugar Vacío)
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              Arrastra a cualquier trabajador del escalafón y colócalo en un lugar vacío disponible, validando permisos de RH, Departamentos y liberación automática de plaza en cadena.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={fetchAllData}
            className="p-3 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-xl text-zinc-300"
            title="Actualizar"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              setInscribirForm({
                ...inscribirForm,
                id_vacante: currentVacante?.id_vacante || '',
                puesto_postulado: currentVacante?.puesto_vacante || 'Ayudante de Perforista',
              })
              setShowInscribirModal(true)
            }}
            className="inline-flex items-center gap-2 bg-zinc-800 hover:bg-zinc-700 text-amber-400 border border-zinc-700 font-black text-xs px-4 py-3 rounded-xl"
          >
            <Users className="w-4 h-4" />
            <span>+ Inscribir Postulante</span>
          </button>
          <button
            onClick={() => setShowVacanteModal(true)}
            className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs px-5 py-3 rounded-xl shadow-lg"
          >
            <Plus className="w-4 h-4" />
            <span>Abrir Vacante &amp; Convocatoria (10 Días)</span>
          </button>
        </div>
      </div>

      {/* BANDEJA PERSONAL DE SESIÓN Y AUTORIZACIONES PENDIENTES */}
      <div className="bg-white rounded-3xl border border-zinc-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-zinc-900 text-amber-400 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-black uppercase text-zinc-900">{actorName}</span>
                <span className="text-[11px] font-mono bg-zinc-100 text-zinc-700 px-2 py-0.5 rounded-lg">
                  {actorEmail || 'Sin correo en sesión'}
                </span>
                <span className="text-[10px] font-black uppercase bg-amber-100 text-amber-900 px-2.5 py-0.5 rounded-full">
                  Rol: {profile?.rol || 'Administrador'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px]">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold ${
                    reglas.regla_bloqueo_por_usuario
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-zinc-100 text-zinc-600 border border-zinc-200'
                  }`}
                >
                  {reglas.regla_bloqueo_por_usuario ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  {reglas.regla_bloqueo_por_usuario ? 'Candado Estricto por Titular ACTIVO' : 'Modo Libre (Sin bloqueo por usuario)'}
                </span>
                {canActAsRhUnidad && (
                  <span className="bg-blue-50 text-blue-800 border border-blue-200 px-2 py-0.5 rounded font-black">
                    ✓ Firma RH Unidad habilitada
                  </span>
                )}
                {canActAsRhCorporativo && (
                  <span className="bg-indigo-50 text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded font-black">
                    ✓ Firma RH Corporativo habilitada
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('reglas')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-black text-amber-400 text-xs font-black"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Configurar Reglas y Autorizadores</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('simulador')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-black"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Simular Reglas y Reporte PDF</span>
            </button>
          </div>
        </div>

        {/* Alertas de Bandeja Personal */}
        {myPendingAlerts.length > 0 ? (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-950 font-black text-xs uppercase">
                <Inbox className="w-4 h-4 text-amber-600" />
                <span>Tienes {myPendingAlerts.length} Autorización(es) / Notificación(es) Pendiente(s) para Tu Usuario</span>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {myPendingAlerts.map((alerta) => {
                const postMatch = postulantes.find((p) => p.id_postulacion === alerta.id_postulacion)
                return (
                  <div
                    key={alerta.id_alerta}
                    className="bg-white border border-amber-200 rounded-xl p-3 flex flex-col justify-between gap-2 text-xs shadow-sm"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-black uppercase bg-zinc-900 text-amber-400 px-2 py-0.5 rounded">
                          {alerta.etapa}
                        </span>
                        <span className="text-[10px] text-zinc-400 font-mono">
                          {new Date(alerta.creado_el).toLocaleDateString('es-MX')}
                        </span>
                      </div>
                      <p className="font-black text-zinc-900 mt-1.5">{alerta.titulo}</p>
                      <p className="text-[11px] text-zinc-600 mt-0.5">{alerta.mensaje}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-zinc-100">
                      {postMatch && alerta.etapa === 'PASO_1_RH_UNIDAD' && (
                        <button
                          type="button"
                          disabled={actorSubmittingId === postMatch.id_postulacion}
                          onClick={() => handleAutorizarEtapa(postMatch, 'RH_UNIDAD', { decision: 'APROBAR' })}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] rounded-lg"
                        >
                          ✓ Autorizar RH Unidad y Notificar RH Corp.
                        </button>
                      )}
                      {postMatch && alerta.etapa === 'PASO_2_RH_CORPORATIVO' && (
                        <button
                          type="button"
                          disabled={actorSubmittingId === postMatch.id_postulacion}
                          onClick={() => handleAutorizarEtapa(postMatch, 'RH_CORPORATIVO', { decision: 'APROBAR' })}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-[11px] rounded-lg"
                        >
                          ✓ Firmar RH Corporativo y Notificar Destino
                        </button>
                      )}
                      {postMatch && alerta.etapa === 'PASO_3_PLAN_DESTINO' && (
                        <button
                          type="button"
                          onClick={() => {
                            if (alerta.id_vacante) setSelectedVacanteId(alerta.id_vacante)
                            setActiveTab('autorizaciones')
                          }}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-black text-[11px] rounded-lg"
                        >
                          📅 Ir a Seleccionar Fecha y Plan
                        </button>
                      )}
                      {postMatch && alerta.etapa === 'PASO_4_LIBERACION_ORIGEN' && (
                        <>
                          <button
                            type="button"
                            disabled={actorSubmittingId === postMatch.id_postulacion}
                            onClick={() => handleOriginDepartmentResponse(postMatch, 'SI')}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] rounded-lg"
                          >
                            ✅ Sí Autorizo Salida
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReprogramTarget(postMatch)
                              setReprogramDate(
                                postMatch.fecha_presentacion || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]
                              )
                              setReprogramNote('')
                            }}
                            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-black text-[11px] rounded-lg"
                          >
                            ⏳ No / Reprogramar Fecha
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (alerta.id_vacante) setSelectedVacanteId(alerta.id_vacante)
                          setActiveTab('autorizaciones')
                        }}
                        className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-bold text-[11px] rounded-lg ml-auto"
                      >
                        Ver en Tablero
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          <div className="text-xs text-zinc-500 flex flex-wrap items-center justify-between gap-2 bg-zinc-50 rounded-xl px-4 py-2.5 border border-zinc-200">
            <span>
              <Bell className="w-3.5 h-3.5 inline mr-1.5 text-zinc-400" />
              Sin notificaciones urgentes bloqueadas para <strong>{actorEmail || actorName}</strong>.
            </span>
            <span className="font-mono text-[11px] text-zinc-500">
              Titulares: RH Unidad ({reglas.jefe_rh_unidad_correo}) • RH Corp. ({reglas.supt_rh_corporativo_correo})
            </span>
          </div>
        )}
      </div>

      {/* KPI STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-zinc-200 p-4">
          <span className="text-[10px] font-black uppercase text-zinc-400">Convocatorias / Vacantes</span>
          <p className="text-2xl font-black text-zinc-900">
            {vacantes.filter((v) => v.estatus_vacante !== 'Cubierta / Cerrada').length}{' '}
            <span className="text-xs font-normal text-zinc-400">/ {vacantes.length}</span>
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-zinc-200 p-4">
          <span className="text-[10px] font-black uppercase text-zinc-400">Postulantes Inscritos</span>
          <p className="text-2xl font-black text-amber-600">{postulantes.length}</p>
        </div>
        <div className="bg-white rounded-2xl border border-zinc-200 p-4">
          <span className="text-[10px] font-black uppercase text-zinc-400">Confirmados por Depto (SÍ)</span>
          <p className="text-2xl font-black text-emerald-600">
            {postulantes.filter((p) => p.respuesta_depto_origen === 'Autorizado (Sí)').length}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-zinc-200 p-4">
          <span className="text-[10px] font-black uppercase text-zinc-400">Por Reprogramar (NO)</span>
          <p className="text-2xl font-black text-rose-600">
            {postulantes.filter((p) => p.respuesta_depto_origen === 'No / Reprogramar Fecha').length}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-zinc-200 p-4">
          <span className="text-[10px] font-black uppercase text-zinc-400">En Estancia / Evaluados</span>
          <p className="text-2xl font-black text-blue-600">{historial.length}</p>
        </div>
      </div>

      {/* GUÍA LOGÍSTICA OFICIAL PASO A PASO (6 ETAPAS DEL ESCALAFÓN ART. 116 C.C.T. Y JERARQUÍA DE AUTORIZACIÓN) */}
      <div className="bg-white rounded-3xl border-2 border-amber-300 shadow-sm p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-zinc-100 pb-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider bg-zinc-900 text-amber-400 px-2.5 py-0.5 rounded-full">
              <Sparkles className="w-3 h-3" />
              <span>Ruta Logística Oficial • Autorización Dirección RH &rarr; Prelación C.C.T. &rarr; Logística y Reprogramación &rarr; Prueba 25 Días &rarr; Cierre de Ciclo</span>
            </span>
            <h2 className="text-base sm:text-lg font-black text-zinc-900 uppercase mt-1">
              Logística del Escalafón: Vacante (Vo.Bo. Dirección RH) &rarr; Prelación C.C.T. &rarr; Logística y Firmas &rarr; Prueba 25 Días &rarr; Liberación o Cierre (Peón)
            </h2>
            <p className="text-xs text-zinc-600">
              1° Dirección de RH (<strong>{reglas.supt_rh_corporativo_nombre}</strong>) autoriza la vacante y se publica &bull; 2° Inscripción y acomodo C.C.T. (se enteran) &bull; 3° Logística (cuándo, a dónde, con quién) + Firmas (Depto &rarr; Origen/Reprogramación &rarr; RH Local &rarr; Dirección RH) &bull; 4° Línea del Tiempo 25 Días &bull; 5° Si es aceptado, libera su vacante anterior (nueva postulación o cierre de ciclo si es Peón).
            </p>
          </div>

          {currentVacante && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={sendingEmails}
                onClick={() => handleAuthorizeVacanteByDireccionRH(currentVacante)}
                className="px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white font-black text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>1. ✓ Autorizar Vacante (Dirección RH) y Publicar</span>
              </button>
              <button
                type="button"
                disabled={savingInscripcion}
                onClick={handleAutoEnrollTopSeniorityWorkers}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Award className="w-3.5 h-3.5" />
                <span>2. ⚡ Acomodo Prelación Top 3 (C.C.T.)</span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          {/* PASO 1 */}
          <div
            onClick={() => setActiveTab('convocatorias')}
            className="p-3 rounded-2xl bg-zinc-50 hover:bg-indigo-50/60 border border-zinc-200 hover:border-indigo-300 cursor-pointer transition-all flex flex-col justify-between gap-2"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-black uppercase bg-indigo-700 text-white px-2 py-0.5 rounded">
                  PASO 1 • VACANTE
                </span>
                <span className="text-[10px] font-black text-emerald-700">
                  {currentVacante
                    ? `${Math.max(0, (currentVacante.plazas_totales || 1) - (currentVacante.plazas_ocupadas || 0))} libre(s)`
                    : '0 libres'}
                </span>
              </div>
              <p className="font-black text-zinc-900 uppercase mt-1.5">1. Abrir &rarr; Autoriza Dir. RH &rarr; Publicar</p>
              <p className="text-[11px] text-zinc-600 mt-0.5">
                Se abre la vacante, <strong>Dirección de RH autoriza</strong> y después se publica el boletín por {reglas.regla_dias_convocatoria || 10} días.
              </p>
            </div>
            <span className="text-[10px] font-black text-indigo-700">Autorizar y Publicar &rarr;</span>
          </div>

          {/* PASO 2 */}
          <div
            onClick={() => setActiveTab('inscripciones')}
            className="p-3 rounded-2xl bg-zinc-50 hover:bg-amber-50/60 border border-zinc-200 hover:border-amber-300 cursor-pointer transition-all flex flex-col justify-between gap-2"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-black uppercase bg-zinc-900 text-amber-400 px-2 py-0.5 rounded">
                  PASO 2 • C.C.T.
                </span>
                <span className="text-[10px] font-black text-amber-700">{currentPostulantes.length} inscrito(s)</span>
              </div>
              <p className="font-black text-zinc-900 uppercase mt-1.5">2. Inscripción, Acomodo y Se Enteran</p>
              <p className="text-[11px] text-zinc-600 mt-0.5">
                {currentPostulantes[0]
                  ? `#1 Prelación: ${currentPostulantes[0].nombre_completo} (${currentPostulantes[0].anos_antiguedad} años)`
                  : 'Se inscriben, se hace el acomodo C.C.T. por antigüedad y ahora sí se enteran todos.'}
              </p>
            </div>
            <span className="text-[10px] font-black text-amber-700">Ver Acomodo C.C.T. &rarr;</span>
          </div>

          {/* PASO 3 */}
          <div
            onClick={() => setActiveTab('autorizaciones')}
            className="p-3 rounded-2xl bg-zinc-50 hover:bg-blue-50/60 border border-zinc-200 hover:border-blue-300 cursor-pointer transition-all flex flex-col justify-between gap-2"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-black uppercase bg-blue-700 text-white px-2 py-0.5 rounded">
                  PASO 3 • LOGÍSTICA
                </span>
                <span className="text-[10px] font-black text-rose-700">
                  {currentPostulantes.filter((p) => p.respuesta_depto_origen === 'No / Reprogramar Fecha').length} reprog.
                </span>
              </div>
              <p className="font-black text-zinc-900 uppercase mt-1.5">3. Logística y Origen (o Reprograma)</p>
              <p className="text-[11px] text-zinc-600 mt-0.5">
                Se define <strong>cuándo, a dónde y con quién dirigirse</strong>. Se fija fecha de presentación y Jefe Origen autoriza o reprograma.
              </p>
            </div>
            <span className="text-[10px] font-black text-blue-700">Logística y Monitor &rarr;</span>
          </div>

          {/* PASO 4 */}
          <div
            onClick={() => setActiveTab('autorizaciones')}
            className="p-3 rounded-2xl bg-zinc-50 hover:bg-amber-50/60 border border-zinc-200 hover:border-amber-300 cursor-pointer transition-all flex flex-col justify-between gap-2"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-black uppercase bg-amber-500 text-zinc-950 px-2 py-0.5 rounded">
                  PASO 4 • 3 FIRMAS
                </span>
                <span className="text-[10px] font-black text-emerald-700">
                  {currentPostulantes.filter((p) => p.seleccionado_por_destino && p.autorizado_rh_local && p.autorizado_rh_corporativo).length}/
                  {currentPostulantes.length} OK
                </span>
              </div>
              <p className="font-black text-zinc-900 uppercase mt-1.5">4. Depto &rarr; RH Local &rarr; Dirección RH</p>
              <p className="text-[11px] text-zinc-600 mt-0.5">
                1° Autoriza Departamento, 2° Autoriza RH Local (<strong>{reglas.jefe_rh_unidad_nombre}</strong>) y 3° Autoriza Dirección RH.
              </p>
            </div>
            <span className="text-[10px] font-black text-amber-700">Firmar Cadena &rarr;</span>
          </div>

          {/* PASO 5 */}
          <div
            onClick={() => setActiveTab('historial')}
            className="p-3 rounded-2xl bg-zinc-50 hover:bg-purple-50/60 border border-zinc-200 hover:border-purple-300 cursor-pointer transition-all flex flex-col justify-between gap-2"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-black uppercase bg-purple-700 text-white px-2 py-0.5 rounded">
                  PASO 5 • 25 DÍAS
                </span>
                <span className="text-[10px] font-black text-purple-700">
                  {historial.filter((h) => h.activo_en_puesto).length} en prueba
                </span>
              </div>
              <p className="font-black text-zinc-900 uppercase mt-1.5">5. Prueba 25 Días (Línea del Tiempo)</p>
              <p className="text-[11px] text-zinc-600 mt-0.5">
                Inicia su prueba de <strong>25 días</strong> con línea del tiempo de evaluaciones por avance (Día 1, Día 8, Día 16 y Día 25).
              </p>
            </div>
            <span className="text-[10px] font-black text-purple-700">Ver Línea de Tiempo &rarr;</span>
          </div>

          {/* PASO 6 */}
          <div
            onClick={() => setActiveTab('historial')}
            className="p-3 rounded-2xl bg-emerald-50/70 hover:bg-emerald-100/70 border border-emerald-300 cursor-pointer transition-all flex flex-col justify-between gap-2"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-black uppercase bg-emerald-700 text-white px-2 py-0.5 rounded">
                  PASO 6 • CIERRE
                </span>
                <span className="text-[10px] font-black text-emerald-800">
                  {historial.filter((h) => h.dictamen === 'Aprobado Definitivo en el Puesto').length} aceptado(s)
                </span>
              </div>
              <p className="font-black text-emerald-950 uppercase mt-1.5">6. Aceptado &rarr; Libera o Cierra (Peón)</p>
              <p className="text-[11px] text-emerald-900 mt-0.5">
                Si es aceptado al día 25, se libera su vacante avisando a RH Local y Dirección RH: ¿Nueva postulación o Peón (cierra ciclo)?
              </p>
            </div>
            <span className="text-[10px] font-black text-emerald-800">Dictamen y Ciclo &rarr;</span>
          </div>
        </div>

        {/* BOTÓN Y PANEL DEL DIAGRAMA DE FLUJO VISUAL DE PARTICIPACIÓN (QUIÉN AUTORIZA VS QUIÉN SOLO SE ENTERA) */}
        <div className="pt-2 border-t border-zinc-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-black text-zinc-900 uppercase">
                🗺️ Diagrama de Flujo Oficial y Matriz Adaptada (¿Quién Autoriza vs. Quién Solo se Entera?):
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[10px] font-black">
                🟢 PARTICIPA / AUTORIZA (Con Firma o Acción)
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-900 border border-blue-300 text-[10px] font-black">
                🔵 SOLO SE ENTERA (Aviso / Copia Automática)
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-600 border border-zinc-300 text-[10px] font-black">
                ⚪ SIN PARTICIPACIÓN EN ESE PASO
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowFlowchartDiagram((prev) => !prev)}
              className="px-3.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-amber-400 text-xs font-black cursor-pointer shrink-0"
            >
              {showFlowchartDiagram ? 'Ocultar Diagrama Visual ▲' : '🗺️ Ver Diagrama de Flujo y Matriz ▼'}
            </button>
          </div>

          {showFlowchartDiagram && (
            <div className="mt-4 bg-zinc-950 text-white rounded-2xl p-4 sm:p-5 border border-zinc-800 space-y-4">
              {/* Diagrama de Flujo Visual Conectado con el nuevo orden */}
              <div className="grid grid-cols-1 md:grid-cols-6 gap-2 text-[11px]">
                {[
                  {
                    step: 'ETAPA 1',
                    title: 'Abrir Vacante -> Autoriza Dirección RH -> Publicar',
                    activa: `🟢 Depto/RH abre la vacante -> AUTORIZA Dirección de RH (${reglas.supt_rh_corporativo_nombre}) -> Se publica boletín`,
                    entera: '🔵 Al publicarse se enteran: Sindicato Secc. 45 y todos los Departamentos',
                    noParticipa: '⚪ Aún no hay candidatos',
                  },
                  {
                    step: 'ETAPA 2',
                    title: 'Inscripción, Prelación C.C.T. y Ahora Sí Se Enteran',
                    activa: '🟢 Trabajadores se inscriben -> Sistema y Sindicato hacen el acomodo por prelación C.C.T. (antigüedad y rama)',
                    entera: '🔵 Ahora sí se enteran del acomodo: Dirección RH, RH Local, Depto. Destino y Depto. Origen',
                    noParticipa: '⚪ Departamentos ajenos ya no intervienen',
                  },
                  {
                    step: 'ETAPA 3',
                    title: 'Logística (Cuándo, A Dónde, Con Quién) + Origen / Reprogramación',
                    activa: '🟢 Depto. Destino fija fecha, lugar y con quién dirigirse -> Jefe Depto. Origen AUTORIZA salida o REPROGRAMA fecha',
                    entera: '🔵 Se enteran en el Monitor de Reprogramación: RH Local, Dirección RH y Sindicato',
                    noParticipa: '⚪ Otros departamentos',
                  },
                  {
                    step: 'ETAPA 4',
                    title: 'Autoriza Depto -> Autoriza RH Local -> Autoriza Dirección RH',
                    activa: `🟢 FIRMAN EN ORDEN: 1° Departamento -> 2° RH Local (${reglas.jefe_rh_unidad_nombre}) -> 3° Dirección de RH (${reglas.supt_rh_corporativo_nombre})`,
                    entera: '🔵 Se enteran de la autorización final: Trabajador, Sindicato, Origen y Destino',
                    noParticipa: '⚪ Listo para iniciar prueba',
                  },
                  {
                    step: 'ETAPA 5',
                    title: 'Prueba de 25 Días (Línea del Tiempo de Evaluaciones)',
                    activa: '🟢 Trabajador inicia prueba de 25 días -> Jefe Depto. Destino evalúa en Línea del Tiempo (Día 1, Día 8, Día 16 y Día 25)',
                    entera: '🔵 Monitorean avance de la línea del tiempo: RH Local, Dirección de RH y Sindicato',
                    noParticipa: '⚪ Su plaza anterior sigue reservada hasta acreditar los 25 días',
                  },
                  {
                    step: 'ETAPA 6',
                    title: 'Aceptado al Día 25 -> Libera Vacante o Cierra Ciclo (Peón)',
                    activa: '🟢 Si es ACEPTADO: se libera en automático su vacante anterior -> RH Local y Dirección RH definen si abre postulación o cierra ciclo (Peón)',
                    entera: '🔵 Se enteran TODOS: RH Local, Dirección RH, Depto. Origen (de donde salió), Destino y Sindicato',
                    noParticipa: '⚪ Si es vacante de Peón, se cierra el ciclo de escalafón',
                  },
                ].map((node, idx) => (
                  <div
                    key={node.step}
                    className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3 flex flex-col justify-between gap-2 relative"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] font-black text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded">
                          {node.step}
                        </span>
                        {idx < 5 && <span className="text-amber-400 font-black hidden md:inline">&rarr;</span>}
                      </div>
                      <p className="font-black text-white uppercase mt-1.5">{node.title}</p>
                    </div>
                    <div className="space-y-1.5 pt-1 border-t border-zinc-800 text-[10px]">
                      <p className="text-emerald-300 font-bold">{node.activa}</p>
                      <p className="text-blue-300 font-semibold">{node.entera}</p>
                      <p className="text-zinc-400">{node.noParticipa}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Tabla Matriz Visual Adaptada al Flujo Oficial */}
              <div className="overflow-x-auto rounded-xl border border-zinc-800">
                <table className="min-w-full divide-y divide-zinc-800 text-[11px]">
                  <thead className="bg-zinc-900 text-amber-400 uppercase font-mono text-[10px]">
                    <tr>
                      <th className="px-3 py-2.5 text-left">Participante</th>
                      <th className="px-3 py-2.5 text-left">Responsabilidad en la Logística</th>
                      <th className="px-3 py-2.5 text-center">1. Abrir Vacante &rarr; Vo.Bo. Dir. RH &rarr; Publicar</th>
                      <th className="px-3 py-2.5 text-center">2. Inscripción, Acomodo C.C.T. y Se Enteran</th>
                      <th className="px-3 py-2.5 text-center">3. Logística (Cuándo/Dónde/Quién) + Origen (o Reprograma)</th>
                      <th className="px-3 py-2.5 text-center">4. Firmas: Depto &rarr; RH Local &rarr; Dirección RH</th>
                      <th className="px-3 py-2.5 text-center">5. Prueba 25 Días (Línea del Tiempo)</th>
                      <th className="px-3 py-2.5 text-center">6. Aceptado &rarr; Libera Vacante o Cierra Ciclo (Peón)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/80 bg-zinc-950/60">
                    <tr>
                      <td className="px-3 py-2 font-black text-white">Dirección de RH ({reglas.supt_rh_corporativo_nombre})</td>
                      <td className="px-3 py-2 text-zinc-300">Autoriza publicar vacante, da firma final antes de la prueba y decide cierre/postulación tras 25 días</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 AUTORIZA PUBLICAR VACANTE</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Se entera del acomodo</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Monitorea fecha / reprog.</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 3ª FIRMA (DIRECCIÓN RH)</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Monitorea línea 25 días</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 ENTERADO: ¿POSTULACIÓN O PEÓN?</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-black text-white">RH Local / Unidad ({reglas.jefe_rh_unidad_nombre})</td>
                      <td className="px-3 py-2 text-zinc-300">Publica tras Vo.Bo. Dirección RH, coordina acomodo C.C.T., firma 2ª instancia y gestiona vacante liberada</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 ABRE Y PUBLICA BOLETÍN</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 HACE ACOMODO C.C.T.</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Coordina logística / reprog.</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 2ª FIRMA (RH LOCAL)</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Da seguimiento 25 días</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 LIBERA VACANTE O CIERRA CICLO</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-black text-white">Jefe Depto. Destino (Área de la Vacante)</td>
                      <td className="px-3 py-2 text-zinc-300">Define logística (cuándo, a dónde, con quién dirigirse), autoriza 1ª firma y evalúa los 25 días</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 SOLICITA VACANTE</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Se entera del acomodo</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 FIJA CUÁNDO/DÓNDE/CON QUIÉN</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 1ª FIRMA (AUTORIZA DEPTO)</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 EVALÚA LÍNEA 25 DÍAS</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 ACEPTA DEFINITIVO (DÍA 25)</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-black text-white">Jefe Depto. Origen (Área Actual del Trabajador)</td>
                      <td className="px-3 py-2 text-zinc-300">Autoriza la fecha de presentación o reprograma salida; al día 25 se libera su plaza si el trabajador acredita</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Ve boletín publicado</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Se entera de prelación</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 AUTORIZA O REPROGRAMA FECHA</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Confirmado en acta</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Espera resultado 25 días</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Se libera su vacante al día 25</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-black text-white">Comité Sindicato Secc. 45 ({reglas.sindicato_nombre})</td>
                      <td className="px-3 py-2 text-zinc-300">Recibe boletín autorizado, avala el acomodo por prelación Art. 116 C.C.T. y se entera de cada etapa</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Recibe boletín</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 AVALA PRELACIÓN C.C.T.</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Se entera de fecha/logística</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Se entera de firmas</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Observa prueba 25 días</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Se entera si abre o cierra ciclo</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-black text-white">Trabajador Seleccionado</td>
                      <td className="px-3 py-2 text-zinc-300">Se inscribe, recibe instrucciones de cuándo/a dónde/con quién dirigirse y cumple prueba de 25 días</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Ve vacante publicada</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 SE INSCRIBE</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Recibe fecha, lugar y jefe</td>
                      <td className="px-3 py-2 text-center text-blue-300 font-bold">🔵 Recibe pase autorizado</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 REALIZA PRUEBA 25 DÍAS</td>
                      <td className="px-3 py-2 text-center text-emerald-300 font-black bg-emerald-950/50">🟢 OBTIENE PLANTA DEFINITIVA</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* BARRA DE 7 PESTAÑAS */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-zinc-200 shadow-sm">
        {[
          { id: 'ajedrez', label: '1. 🔀 Mover Personal (Arrastrar a Lugar Vacío)', icon: Layers },
          { id: 'convocatorias', label: `2. Convocatorias (${vacantes.length})`, icon: FileText },
          { id: 'inscripciones', label: `3. Escalafón Inscritos (${postulantes.length})`, icon: Users },
          { id: 'autorizaciones', label: '4. Permisos y Firmas RH / Jefes', icon: Mail },
          { id: 'reglas', label: '5. ⚙️ Reglas C.C.T. y Autorizadores', icon: Settings },
          { id: 'simulador', label: '6. 🧪 Simulador y Reporte', icon: Sliders },
          { id: 'historial', label: `7. Historial y Encargados (${historial.length})`, icon: Award },
        ].map((t) => {
          const Icon = t.icon
          const active = activeTab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as any)}
              className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                active ? 'bg-zinc-900 text-white shadow' : 'text-zinc-600 hover:bg-zinc-100'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-amber-400' : 'text-zinc-400'}`} />
              <span>{t.label}</span>
            </button>
          )
        })}
      </div>

      {/* SELECTOR DE VACANTE ACTIVA (Para Pestañas 2, 3 y 4) */}
      {vacantes.length > 0 && (activeTab === 'inscripciones' || activeTab === 'autorizaciones' || activeTab === 'ajedrez') && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-xs font-black uppercase text-amber-900">Vacante / Convocatoria Activa:</span>
            <select
              value={selectedVacanteId}
              onChange={(e) => setSelectedVacanteId(e.target.value)}
              className="bg-white border border-amber-300 text-zinc-900 text-xs font-black px-3.5 py-2 rounded-xl"
            >
              {vacantes.map((v) => (
                <option key={v.id_vacante} value={v.id_vacante}>
                  {v.folio_convocatoria} — {v.puesto_vacante} ({v.departamento_destino}) • Plazas libres:{' '}
                  {Math.max(0, (v.plazas_totales || 1) - (v.plazas_ocupadas || 0))}
                </option>
              ))}
            </select>
          </div>

          {currentVacante && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => generateConvocatoriaSindicatoPDF(currentVacante)}
                className="px-3 py-1.5 bg-zinc-900 text-amber-400 text-xs font-black rounded-xl inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Aviso de Vacante (PDF)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setInscribirForm({
                    ...inscribirForm,
                    id_vacante: currentVacante.id_vacante,
                    puesto_postulado: currentVacante.puesto_vacante,
                  })
                  setShowInscribirModal(true)
                }}
                className="px-3 py-1.5 bg-amber-500 text-black text-xs font-black rounded-xl inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Inscribir Trabajador</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          PESTAÑA 1: CONVOCATORIAS (10 DÍAS) & VACANTES LIBRES
         ===================================================================== */}
      {activeTab === 'convocatorias' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {vacantes.map((vac) => {
              const countdown = getConvocatoriaCountdown(vac.fecha_cierre_inscripcion)
              const inscritosCount = postulantes.filter((p) => p.id_vacante === vac.id_vacante).length
              const plazasLibres = Math.max(0, (vac.plazas_totales || 1) - (vac.plazas_ocupadas || 0))

              return (
                <div
                  key={vac.id_vacante}
                  className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-6 space-y-4 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-black bg-zinc-900 text-amber-400 px-2.5 py-1 rounded-lg">
                          {vac.folio_convocatoria}
                        </span>
                        {vac.origen_vacante?.includes('Dominó') && (
                          <span className="text-[10px] font-black uppercase bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-lg">
                            ♟️ Liberada por Movimiento de Ajedrez
                          </span>
                        )}
                      </div>

                      <span
                        className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-lg border ${
                          plazasLibres === 0
                            ? 'bg-zinc-100 text-zinc-600 border-zinc-300'
                            : countdown.isOpen
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-amber-100 text-amber-800 border-amber-300'
                        }`}
                      >
                        {plazasLibres === 0
                          ? 'Vacante Cubierta'
                          : countdown.isOpen
                          ? `Convocatoria Abierta (${countdown.daysLeft} días rest.)`
                          : 'Periodo 10 Días Cerrado'}
                      </span>
                    </div>

                    <div>
                      <span className="text-[10px] font-black uppercase text-zinc-400 block">
                        Vacante en {vac.departamento_destino}{' '}
                        {vac.sub_departamento_destino ? `• ${vac.sub_departamento_destino}` : ''}
                      </span>
                      <h3 className="text-xl font-black text-zinc-900 uppercase">{vac.puesto_vacante}</h3>
                      {vac.liberada_por_nombre && (
                        <p className="text-xs text-amber-700 font-bold mt-0.5">
                          Dejada libre por ascenso de: {vac.liberada_por_nombre}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 bg-zinc-50 p-3 rounded-xl border border-zinc-100 text-xs">
                      <div>
                        <span className="text-[10px] text-zinc-400 font-bold block">PLAZAS LIBRES</span>
                        <strong className="text-base font-black text-emerald-600">
                          {plazasLibres} <span className="text-xs text-zinc-400">/ {vac.plazas_totales}</span>
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-400 font-bold block">INSCRITOS</span>
                        <strong className="text-base font-black text-zinc-900">{inscritosCount} trab.</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-400 font-bold block">CIERRE (10 DÍAS)</span>
                        <strong className="font-mono text-zinc-800">{formatShortDate(vac.fecha_cierre_inscripcion)}</strong>
                      </div>
                    </div>

                    <p className="text-xs text-zinc-600 line-clamp-2">{vac.requisitos}</p>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-3 border-t border-zinc-100">
                    <button
                      type="button"
                      disabled={sendingEmails}
                      onClick={() => handleAuthorizeVacanteByDireccionRH(vac)}
                      className={`px-3 py-2 text-xs font-black rounded-xl inline-flex items-center gap-1.5 cursor-pointer ${
                        vac.estatus_rh_corporativo === 'Autorizado'
                          ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                          : 'bg-indigo-700 hover:bg-indigo-800 text-white shadow'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>
                        {vac.estatus_rh_corporativo === 'Autorizado'
                          ? '✓ Autorizada por Dirección RH y Publicada'
                          : '1. Autorizar Vacante (Dirección RH) y Publicar'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => generateConvocatoriaSindicatoPDF(vac)}
                      className="px-3 py-2 bg-zinc-900 hover:bg-black text-amber-400 text-xs font-black rounded-xl inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Boletín PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedVacanteId(vac.id_vacante)
                        setInscribirForm({
                          ...inscribirForm,
                          id_vacante: vac.id_vacante,
                          puesto_postulado: vac.puesto_vacante,
                        })
                        setShowInscribirModal(true)
                      }}
                      className="px-3 py-2 bg-amber-500 hover:bg-amber-600 text-black text-xs font-black rounded-xl inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Inscribir Postulante</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedVacanteId(vac.id_vacante)
                        setActiveTab('autorizaciones')
                      }}
                      className="px-3 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-black rounded-xl inline-flex items-center gap-1 ml-auto"
                    >
                      <span>Gestionar Selección</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          {vacantes.length === 0 && (
            <div className="bg-white rounded-3xl border-2 border-dashed border-zinc-300 p-12 text-center space-y-4">
              <HardHat className="w-12 h-12 text-amber-500 mx-auto" />
              <div className="max-w-md mx-auto space-y-1">
                <h3 className="text-base font-black text-zinc-900 uppercase">
                  No hay Convocatorias de Vacantes abiertas aún
                </h3>
                <p className="text-xs text-zinc-500">
                  Abre tu primera convocatoria (por ejemplo: <strong>Ayudante de Perforista</strong> para el departamento de <strong>Mina</strong>) para publicar el boletín de 10 días e inscribir a los trabajadores postulados.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowVacanteModal(true)}
                className="px-5 py-3 bg-amber-500 hover:bg-amber-600 text-black font-black text-xs rounded-xl shadow"
              >
                + Abrir Primera Vacante (Ej. Ayudante de Perforista - Mina)
              </button>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          PESTAÑA 2: INSCRIPCIÓN DE POSTULANTES (ESCALAFÓN SINDICAL)
         ===================================================================== */}
      {activeTab === 'inscripciones' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-hidden">
            <div className="p-4 bg-zinc-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-black uppercase text-amber-400">
                  Padrón de Trabajadores Inscritos a la Convocatoria (Ordenados por Prelación Oficial Art. 116 C.C.T. y Art. 159 LFT)
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Prioriza automáticamente: 1° Sindicalizado Secc. 45 y Mismo Departamento (Derecho de Rama), 2° Mayor Antigüedad (más tiempo), 3° Competencia en el puesto y 4° Carga familiar.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={savingInscripcion}
                  onClick={handleAutoEnrollTopSeniorityWorkers}
                  className="px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-amber-400 border border-amber-500/40 font-black text-xs rounded-xl shrink-0 cursor-pointer"
                >
                  ⚡ Sugerir Top 3 Más Antiguos
                </button>
                <button
                  type="button"
                  onClick={() => setShowInscribirModal(true)}
                  className="px-4 py-2 bg-amber-500 text-black font-black text-xs rounded-xl shrink-0 cursor-pointer"
                >
                  + Inscribir Trabajador
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-zinc-200 text-xs">
                <thead className="bg-zinc-50 text-zinc-600 uppercase text-[10px] font-black">
                  <tr>
                    <th className="px-4 py-3 text-left">Prelación C.C.T. / Trabajador</th>
                    <th className="px-4 py-3 text-left">Depto / Sub-depto y Puesto Actual</th>
                    <th className="px-4 py-3 text-left">Puesto Postulado</th>
                    <th className="px-4 py-3 text-left">Antigüedad &amp; Puntaje C.C.T.</th>
                    <th className="px-4 py-3 text-left">Fundamento Art. 116 C.C.T. / Capacitación</th>
                    <th className="px-4 py-3 text-left">Encargado Único Origen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {currentPostulantes.map((p, idx) => {
                    const cct = evaluateCctPrelacion(p, currentVacante)
                    return (
                      <tr key={p.id_postulacion} className={idx === 0 ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-zinc-50'}>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`w-7 h-7 rounded-full font-mono font-black text-[11px] flex items-center justify-center shrink-0 ${
                                idx === 0 ? 'bg-amber-500 text-zinc-950 ring-2 ring-amber-300' : 'bg-zinc-900 text-amber-400'
                              }`}
                            >
                              #{idx + 1}
                            </span>
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-black text-zinc-900">{p.nombre_completo}</span>
                                {idx === 0 && (
                                  <span className="text-[9px] font-black uppercase bg-amber-500 text-zinc-950 px-2 py-0.5 rounded-full">
                                    ★ 1° Preferente C.C.T.
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-zinc-500 font-mono">
                                Inscrito: {formatShortDate(p.fecha_inscripcion)} • Cel: {p.celular || 'S/N'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-bold text-zinc-900">{p.puesto_actual}</div>
                          <div className="text-[11px] text-zinc-500">
                            {p.departamento_actual}
                            {p.sub_departamento_actual ? ` • ${p.sub_departamento_actual}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-black text-amber-700">{p.puesto_postulado}</td>
                        <td className="px-4 py-3.5">
                          <span className="font-mono font-black text-sm text-zinc-900 block">{cct.anos} años</span>
                          <span className="text-[10px] font-mono font-bold text-emerald-700">
                            Índice C.C.T.: {cct.cctScore} pts
                          </span>
                        </td>
                        <td className="px-4 py-3.5 space-y-1">
                          <div className="text-[10px] font-bold text-zinc-700">{cct.fundamentoCct}</div>
                          <div className="flex flex-wrap gap-1">
                            {cct.esMismoDepto && (
                              <span className="text-[10px] font-black px-2 py-0.5 rounded bg-indigo-100 text-indigo-900">
                                ✓ Mismo Depto (Derecho de Rama)
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-black px-2 py-0.5 rounded ${
                                p.tiene_experiencia_puesto ? 'bg-blue-100 text-blue-800' : 'bg-zinc-100 text-zinc-500'
                              }`}
                            >
                              {p.tiene_experiencia_puesto ? '✓ Exp. en el Puesto' : 'En Adiestramiento 30 días'}
                            </span>
                            <span
                              className={`text-[10px] font-black px-2 py-0.5 rounded ${
                                p.requiere_capacitacion_previa ? 'bg-amber-100 text-amber-900' : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {p.requiere_capacitacion_previa ? '⚠️ Requiere Capacitación Previa' : 'Listo Directo'}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-bold text-zinc-800">{p.encargado_origen_nombre}</div>
                          <div className="text-[10px] font-mono text-zinc-500">{p.encargado_origen_correo}</div>
                          <div className="mt-1.5">
                            {resolvePostulanteEmpleadoId(p) ? (
                              <Link
                                href={`/empleados/${resolvePostulanteEmpleadoId(p)}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-amber-400 text-[10px] font-black"
                              >
                                📂 Ver Expediente
                              </Link>
                            ) : (
                              <button
                                type="button"
                                disabled={creatingExpedienteId === p.id_postulacion}
                                onClick={() => handleCreateMissingExpedienteForPostulante(p)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[10px] font-black cursor-pointer"
                              >
                                {creatingExpedienteId === p.id_postulacion ? 'Creando...' : '➕ Crear Expediente en Padrón'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                  {currentPostulantes.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-6 py-10 text-center text-zinc-400">
                        Aún no hay trabajadores inscritos en esta convocatoria. Haz clic en &quot;+ Inscribir Trabajador&quot;.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          PESTAÑA 3: AUTORIZACIONES POR USUARIO TITULAR, PLAN DESTINO Y ENCARGADOS
         ===================================================================== */}
      {activeTab === 'autorizaciones' && currentVacante && (
        <div className="space-y-6">
          {/* Cinta de Cadena de Responsables Titulares según Matriz */}
          <div className="bg-zinc-900 text-white rounded-2xl p-4 border border-zinc-800 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-3">
              <span className="text-[10px] font-mono text-amber-400 block uppercase">1. Jefe de RH Unidad</span>
              <strong className="block truncate">{reglas.jefe_rh_unidad_nombre}</strong>
              <span className="text-[10px] font-mono text-zinc-400">{reglas.jefe_rh_unidad_correo}</span>
            </div>
            <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-3">
              <span className="text-[10px] font-mono text-indigo-400 block uppercase">2. Supt. RH Corporativo</span>
              <strong className="block truncate">{reglas.supt_rh_corporativo_nombre}</strong>
              <span className="text-[10px] font-mono text-zinc-400">{reglas.supt_rh_corporativo_correo}</span>
            </div>
            <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-3">
              <span className="text-[10px] font-mono text-blue-400 block uppercase">
                3. Destino ({currentVacante.departamento_destino})
              </span>
              <strong className="block truncate">
                {resolveEncargadoForDept(currentVacante.departamento_destino, currentVacante.sub_departamento_destino)?.nombre_encargado}
              </strong>
              <span className="text-[10px] font-mono text-zinc-400">
                {resolveEncargadoForDept(currentVacante.departamento_destino, currentVacante.sub_departamento_destino)?.correo_encargado}
              </span>
            </div>
            <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-3">
              <span className="text-[10px] font-mono text-emerald-400 block uppercase">4. Sindicato (Convocatoria)</span>
              <strong className="block truncate">{reglas.sindicato_nombre}</strong>
              <span className="text-[10px] font-mono text-zinc-400">{reglas.sindicato_correo}</span>
            </div>
          </div>

          {/* Barra de Flujo en 3 Pasos */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* PASO A: Autorización Previa RH Unidad -> RH Corporativo */}
            <div className="bg-white rounded-2xl border border-zinc-200 p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-black uppercase text-amber-600">
                  PASO 1 Y 2 • FIRMAS RH UNIDAD &amp; CORPORATIVO
                </span>
                <ShieldCheck className="w-5 h-5 text-amber-500" />
              </div>
              <h3 className="text-sm font-black uppercase text-zinc-900">
                Autorización por Usuario Titular
              </h3>
              <p className="text-xs text-zinc-500">
                Cada firma se registra con el usuario autenticado y dispara alerta + correo al siguiente autorizador de la cadena.
              </p>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  disabled={!canActAsRhUnidad}
                  onClick={() => handleAuthorizeAllRHStage('RH_UNIDAD')}
                  className="w-full py-2 px-3 bg-zinc-900 hover:bg-black disabled:opacity-40 text-amber-400 font-black text-xs rounded-xl shadow flex items-center justify-center gap-1.5"
                >
                  {canActAsRhUnidad ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  <span>1A. Firmar Pendientes (Jefe RH Unidad)</span>
                </button>
                <button
                  type="button"
                  disabled={!canActAsRhCorporativo}
                  onClick={() => handleAuthorizeAllRHStage('RH_CORPORATIVO')}
                  className="w-full py-2 px-3 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-40 text-white font-black text-xs rounded-xl shadow flex items-center justify-center gap-1.5"
                >
                  {canActAsRhCorporativo ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  <span>1B. Firmar Pendientes (Supt. RH Corporativo)</span>
                </button>
              </div>
            </div>

            {/* PASO B: Plan de Avance y Fecha del Departamento de la Vacante (Mina) */}
            <div className="bg-white rounded-2xl border border-zinc-200 p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-black uppercase text-blue-600">
                  PASO 3 • DEPTO VACANTE ({currentVacante.departamento_destino})
                </span>
                <HardHat className="w-5 h-5 text-blue-600" />
              </div>
              <h3 className="text-sm font-black uppercase text-zinc-900">
                Plan de Avance y Fechas de Presentación
              </h3>
              <div className="space-y-2 text-xs">
                <input
                  value={currentVacante.plan_avance_departamento || ''}
                  onChange={async (e) => {
                    const val = e.target.value
                    setVacantes(vacantes.map((v) => (v.id_vacante === currentVacante.id_vacante ? { ...v, plan_avance_departamento: val } : v)))
                    await supabase.from('movimientos_vacantes').update({ plan_avance_departamento: val }).eq('id_vacante', currentVacante.id_vacante)
                  }}
                  placeholder="Plan de capacitación y avance de Mina..."
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2"
                />
              </div>
              <p className="text-[11px] text-zinc-500">
                Marca en la tabla inferior a los candidatos elegidos por <strong>{currentVacante.departamento_destino}</strong>. Al confirmar se notificará en automático a su departamento de origen.
              </p>
            </div>

            {/* PASO C: Disparo Masivo / Reenvío de Correos a Encargados de Origen */}
            <div className="bg-white rounded-2xl border border-zinc-200 p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-black uppercase text-emerald-600">
                  PASO 4 • AVISO SÍ / NO A DEPTOS ORIGEN
                </span>
                <Mail className="w-5 h-5 text-emerald-600" />
              </div>
              <h3 className="text-sm font-black uppercase text-zinc-900">
                Notificar a Encargados Multi-Subdepartamento
              </h3>
              <p className="text-xs text-zinc-500">
                Envía o reenvía un correo consolidado a los encargados de los departamentos de origen con botones <strong>SÍ</strong> o <strong>NO / Reprogramar</strong>.
              </p>
              <button
                type="button"
                disabled={sendingEmails}
                onClick={handleDispatchEmailsToOriginDepartments}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black text-xs rounded-xl shadow flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {sendingEmails
                    ? 'Enviando Correos...'
                    : `Enviar/Reenviar Correos a Deptos Origen (${currentPostulantes.filter((p) => p.seleccionado_por_destino).length})`}
                </span>
              </button>
            </div>
          </div>

          {/* MONITOR DE REPROGRAMACIÓN Y LOGÍSTICA (¿CUÁNDO, A DÓNDE Y CON QUIÉN DIRIGIRSE?) */}
          <div className="bg-white rounded-2xl border-2 border-blue-200 shadow-sm p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 pb-3">
              <div>
                <span className="text-[10px] font-mono font-black uppercase bg-blue-700 text-white px-2.5 py-0.5 rounded-full">
                  Logística de Presentación + Monitor de Reprogramación en Vivo
                </span>
                <h3 className="text-sm sm:text-base font-black text-zinc-900 uppercase mt-1">
                  ¿Cuándo, A Dónde y Con Quién Dirigirse? &bull; Seguimiento de Reprogramaciones de Depto. Origen
                </h3>
                <p className="text-xs text-zinc-500">
                  Orden oficial: <strong>1° Autoriza Departamento</strong> (define fecha, lugar y jefe receptor; Origen autoriza o reprograma) &rarr; <strong>2° Autoriza RH Local</strong> &rarr; <strong>3° Autoriza Dirección de RH</strong> &rarr; Inicia Prueba de 25 Días.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs font-black">
                <span className="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-800 border border-rose-200">
                  ⏳ En Reprogramación: {currentPostulantes.filter((p) => p.respuesta_depto_origen === 'No / Reprogramar Fecha').length}
                </span>
                <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200">
                  ✅ Liberados por Origen: {currentPostulantes.filter((p) => p.respuesta_depto_origen === 'Autorizado (Sí)').length}
                </span>
              </div>
            </div>

            {currentPostulantes.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {currentPostulantes.map((p, idx) => {
                  const encDest = resolveEncargadoForDept(
                    currentVacante.departamento_destino,
                    currentVacante.sub_departamento_destino
                  )
                  const isReprog = p.respuesta_depto_origen === 'No / Reprogramar Fecha'
                  const isOrigOk = p.respuesta_depto_origen === 'Autorizado (Sí)'
                  return (
                    <div
                      key={p.id_postulacion}
                      className={`p-4 rounded-2xl border-2 space-y-2.5 ${
                        isReprog
                          ? 'bg-rose-50/70 border-rose-300'
                          : isOrigOk
                          ? 'bg-emerald-50/50 border-emerald-300'
                          : 'bg-zinc-50 border-zinc-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-mono font-black uppercase bg-zinc-900 text-amber-400 px-2 py-0.5 rounded">
                            #{idx + 1} Prelación C.C.T.
                          </span>
                          <h4 className="font-black text-zinc-900 text-sm mt-1">{p.nombre_completo}</h4>
                          <p className="text-[11px] text-zinc-600">
                            Sale de: <strong>{p.puesto_actual} ({p.departamento_actual})</strong> &rarr; Entra a:{' '}
                            <strong>{currentVacante.puesto_vacante}</strong>
                          </p>
                        </div>
                        <span
                          className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-lg border ${
                            isReprog
                              ? 'bg-rose-600 text-white border-rose-700'
                              : isOrigOk
                              ? 'bg-emerald-600 text-white border-emerald-700'
                              : 'bg-amber-100 text-amber-900 border-amber-300'
                          }`}
                        >
                          {isReprog ? '⏳ FECHA REPROGRAMADA' : isOrigOk ? '✅ SALIDA AUTORIZADA' : '⏱️ PENDIENTE FECHA/ORIGEN'}
                        </span>
                      </div>

                      {/* Ficha Logística: Cuándo, A Dónde y Con Quién Dirigirse */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-white p-2.5 rounded-xl border border-zinc-200 text-[11px]">
                        <div>
                          <span className="text-[9px] font-black uppercase text-zinc-400 block">📅 ¿CUÁNDO PRESENTARSE?</span>
                          <strong className="font-mono text-zinc-900">
                            {p.fecha_presentacion ? formatShortDate(p.fecha_presentacion) : 'Por fijar'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[9px] font-black uppercase text-zinc-400 block">📍 ¿A DÓNDE DIRIGIRSE?</span>
                          <strong className="text-zinc-900">
                            {currentVacante.departamento_destino}
                            {currentVacante.sub_departamento_destino ? ` (${currentVacante.sub_departamento_destino})` : ''}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[9px] font-black uppercase text-zinc-400 block">👷 ¿CON QUIÉN DIRIGIRSE?</span>
                          <strong className="text-blue-800">{encDest?.nombre_encargado || 'Jefe de Área Destino'}</strong>
                        </div>
                      </div>

                      {/* Cadena de 3 Autorizaciones: 1° Depto -> 2° RH Local -> 3° Dirección RH */}
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span
                          className={`px-2 py-0.5 rounded font-black border ${
                            p.seleccionado_por_destino && isOrigOk
                              ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                              : 'bg-zinc-100 text-zinc-600 border-zinc-300'
                          }`}
                        >
                          1° Autoriza Depto: {p.seleccionado_por_destino && isOrigOk ? '✓ OK' : isReprog ? 'Reprogramado' : 'Pendiente'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-black border ${
                            p.autorizado_rh_local
                              ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                              : 'bg-zinc-100 text-zinc-600 border-zinc-300'
                          }`}
                        >
                          2° Autoriza RH Local: {p.autorizado_rh_local ? '✓ OK' : 'Pendiente'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-black border ${
                            p.autorizado_rh_corporativo
                              ? 'bg-indigo-100 text-indigo-900 border-indigo-300'
                              : 'bg-zinc-100 text-zinc-600 border-zinc-300'
                          }`}
                        >
                          3° Autoriza Dirección RH: {p.autorizado_rh_corporativo ? '✓ OK' : 'Pendiente'}
                        </span>
                      </div>

                      {isReprog && (
                        <div className="p-2.5 rounded-xl bg-rose-100/80 border border-rose-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="text-[11px] text-rose-950">
                            <strong>📌 Seguimiento de Reprogramación ({p.departamento_actual}):</strong> Nueva fecha propuesta:{' '}
                            <strong className="font-mono">{formatShortDate(p.fecha_presentacion)}</strong>.{' '}
                            {p.plan_avance_asignado || 'Ajuste operativo solicitado por jefe de departamento origen.'}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleOriginDepartmentResponse(p, 'SI')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] shrink-0 cursor-pointer"
                          >
                            ✅ Aceptar Fecha Reprogramada y Liberar
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="text-xs text-zinc-400">Inscribe primero a los trabajadores en la Pestaña 3 para configurar su logística y monitorear reprogramaciones.</p>
            )}
          </div>

          {/* Tabla Interactiva de Candidatos, Candados de Usuario, Fechas y Respuestas */}
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-hidden">
            <div className="p-4 bg-zinc-900 text-white font-black text-xs uppercase flex items-center justify-between">
              <span>
                Control de Firmas por Usuario, Fechas y Respuestas — {currentVacante.puesto_vacante} ({currentVacante.departamento_destino})
              </span>
              <span className="text-[11px] text-amber-400 font-mono">
                Plazas disponibles: {Math.max(0, (currentVacante.plazas_totales || 1) - (currentVacante.plazas_ocupadas || 0))}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-zinc-200 text-xs">
                <thead className="bg-zinc-50 text-zinc-600 uppercase text-[10px] font-black">
                  <tr>
                    <th className="px-4 py-3 text-left">Postulante / Origen</th>
                    <th className="px-4 py-3 text-left">1. Firmas RH Unidad &amp; Corp.</th>
                    <th className="px-4 py-3 text-left">2. Selección {currentVacante.departamento_destino} &amp; Fecha</th>
                    <th className="px-4 py-3 text-left">3. Respuesta Encargado Origen</th>
                    <th className="px-4 py-3 text-right">4. Responder (Titular Origen)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {currentPostulantes.map((p) => {
                    const destCheck = canActForDept(currentVacante.departamento_destino, currentVacante.sub_departamento_destino)
                    const origCheck = canActForDept(p.departamento_actual, p.sub_departamento_actual, p.encargado_origen_correo)
                    const isBusy = actorSubmittingId === p.id_postulacion

                    return (
                      <tr key={p.id_postulacion} className="hover:bg-zinc-50">
                        <td className="px-4 py-3.5">
                          <div className="font-black text-zinc-900">{p.nombre_completo}</div>
                          <div className="text-[11px] text-zinc-500">
                            {p.puesto_actual} • <strong>{p.departamento_actual}</strong>
                            {p.sub_departamento_actual ? ` (${p.sub_departamento_actual})` : ''}
                          </div>
                          <div className="text-[10px] font-mono text-zinc-400">
                            Antigüedad: {p.anos_antiguedad} años • Titular Origen: {origCheck.enc?.nombre_encargado || p.encargado_origen_nombre} (
                            {p.encargado_origen_correo || origCheck.enc?.correo_encargado})
                          </div>
                        </td>

                        {/* 1. RH Local y Corporativo con Candado y Auditoría */}
                        <td className="px-4 py-3.5 space-y-2">
                          <div className="flex flex-col gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAutorizarEtapa(p, 'RH_UNIDAD', { decision: p.autorizado_rh_local ? 'RECHAZAR' : 'APROBAR' })}
                              title={
                                canActAsRhUnidad
                                  ? `Firmar como Jefe RH Unidad (${reglas.jefe_rh_unidad_correo})`
                                  : `🔒 Bloqueado: solo ${reglas.jefe_rh_unidad_correo} puede firmar`
                              }
                              className={`inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[10px] font-black border ${
                                p.autorizado_rh_local
                                  ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                  : canActAsRhUnidad
                                  ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                                  : 'bg-zinc-100 text-zinc-400 border-zinc-200 cursor-not-allowed'
                              }`}
                            >
                              <span>{p.autorizado_rh_local ? '✓ 1. RH Unidad OK' : '1. Firmar RH Unidad'}</span>
                              {canActAsRhUnidad ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                            </button>
                            {p.autorizado_rh_local_por && (
                              <span className="text-[9px] text-emerald-700 font-mono">
                                Firmó: {p.autorizado_rh_local_por}
                              </span>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleAutorizarEtapa(p, 'RH_CORPORATIVO', { decision: p.autorizado_rh_corporativo ? 'RECHAZAR' : 'APROBAR' })
                              }
                              title={
                                canActAsRhCorporativo
                                  ? `Firmar como Supt. RH Corporativo (${reglas.supt_rh_corporativo_correo})`
                                  : `🔒 Bloqueado: solo ${reglas.supt_rh_corporativo_correo} puede firmar`
                              }
                              className={`inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[10px] font-black border ${
                                p.autorizado_rh_corporativo
                                  ? 'bg-indigo-100 text-indigo-900 border-indigo-300'
                                  : canActAsRhCorporativo
                                  ? 'bg-blue-50 text-blue-900 border-blue-300 hover:bg-blue-100'
                                  : 'bg-zinc-100 text-zinc-400 border-zinc-200 cursor-not-allowed'
                              }`}
                            >
                              <span>{p.autorizado_rh_corporativo ? '✓ 2. RH Corp. OK' : '2. Firmar RH Corp.'}</span>
                              {canActAsRhCorporativo ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                            </button>
                            {p.autorizado_rh_corporativo_por && (
                              <span className="text-[9px] text-indigo-700 font-mono">
                                Firmó: {p.autorizado_rh_corporativo_por}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* 2. Selección por Depto Destino + Fecha */}
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              disabled={isBusy}
                              checked={Boolean(p.seleccionado_por_destino)}
                              onChange={(e) => handleSelectCandidateByDestination(p, e.target.checked)}
                              className="w-4 h-4 rounded border-zinc-300 text-amber-500"
                            />
                            <input
                              type="date"
                              value={p.fecha_presentacion || ''}
                              onChange={(e) => handleSelectCandidateByDestination(p, true, e.target.value)}
                              className="border border-zinc-300 rounded-lg px-2 py-1 text-xs font-mono"
                            />
                            {!destCheck.allowed && (
                              <span title={`🔒 Solo titular destino (${destCheck.enc?.correo_encargado})`}>
                                <Lock className="w-3.5 h-3.5 text-zinc-400" />
                              </span>
                            )}
                          </div>
                          {p.seleccionado_por_usuario && (
                            <span className="block mt-1 text-[10px] text-blue-700 font-mono">
                              Plan fijado por: {p.seleccionado_por_usuario}
                            </span>
                          )}
                          {p.correo_enviado_origen && (
                            <span className="inline-block mt-0.5 text-[10px] text-emerald-700 font-bold">
                              📧 Notificado a {p.encargado_origen_nombre}
                            </span>
                          )}
                        </td>

                        {/* 3. Respuesta del Departamento de Origen */}
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-block text-[10px] font-black uppercase px-2.5 py-1 rounded-lg border ${
                              p.respuesta_depto_origen === 'Autorizado (Sí)'
                                ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                : p.respuesta_depto_origen === 'No / Reprogramar Fecha'
                                ? 'bg-rose-100 text-rose-900 border-rose-300'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {p.respuesta_depto_origen}
                          </span>
                          {p.aviso_retorno_destino && (
                            <span className="block text-[10px] text-blue-700 font-bold mt-1">
                              🔔 Aviso enviado de vuelta a {currentVacante.departamento_destino}
                            </span>
                          )}
                        </td>

                        {/* 4. Botones de Respuesta del Jefe de Origen */}
                        <td className="px-4 py-3.5 text-right space-x-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleOriginDepartmentResponse(p, 'SI')}
                            title={
                              origCheck.allowed
                                ? 'Confirmar que SÍ autoriza salida'
                                : `🔒 Solo ${origCheck.enc?.correo_encargado} puede liberar`
                            }
                            className={`px-2.5 py-1.5 text-[10px] font-black rounded-lg inline-flex items-center gap-1 ${
                              origCheck.allowed
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'bg-zinc-200 text-zinc-500 cursor-not-allowed'
                            }`}
                          >
                            {!origCheck.allowed && <Lock className="w-3 h-3" />}
                            <span>✅ Depto Dice SÍ</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              if (!origCheck.allowed) {
                                alert(
                                  `🔒 Bloqueado por Matriz de Reglas: Solo el encargado de ${p.departamento_actual} (${
                                    origCheck.enc?.correo_encargado || p.encargado_origen_correo
                                  }) puede responder o reprogramar.`
                                )
                                return
                              }
                              setReprogramTarget(p)
                              setReprogramDate(
                                p.fecha_presentacion || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]
                              )
                              setReprogramNote('')
                            }}
                            className={`px-2.5 py-1.5 text-[10px] font-black rounded-lg inline-flex items-center gap-1 ${
                              origCheck.allowed
                                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                : 'bg-zinc-200 text-zinc-500 cursor-not-allowed'
                            }`}
                          >
                            {!origCheck.allowed && <Lock className="w-3 h-3" />}
                            <span>⏳ NO / Nueva Fecha</span>
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          PESTAÑA 1 (PRINCIPAL): TABLERO INTERACTIVO DRAG & DROP DE ESCALAFÓN Y LUGARES VACÍOS
          (ARRASTRAR AL TRABAJADOR Y SOLTARLO EN EL LUGAR VACÍO CON REGLAS RH Y C.C.T.)
         ===================================================================== */}
      {activeTab === 'ajedrez' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {/* Banner Superior de Instrucciones de Arrastrar y Soltar con Reglas RH & Art. 116 C.C.T. */}
          <div className="bg-gradient-to-r from-zinc-950 via-zinc-900 to-zinc-950 text-white rounded-3xl p-5 sm:p-6 border border-amber-500/30 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-3 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 font-black text-[10px] uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Tablero Interactivo de Escalafón, Vacantes y Permisos RH (Art. 116 C.C.T.)</span>
              </div>
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
                Arrastra al Trabajador de la Izquierda y Colócalo en un Lugar Vacío (Derecha)
              </h2>
              <p className="text-xs text-zinc-300 max-w-4xl leading-relaxed">
                Cada movimiento valida en tiempo real las <strong>4 Reglas Oficiales de RH y C.C.T.</strong>:{' '}
                <span className="text-amber-300 font-bold">1) Que exista el lugar vacío (vacante libre)</span>,{' '}
                <span className="text-amber-300 font-bold">2) Autorización de RH Unidad y Corporativo</span>,{' '}
                <span className="text-amber-300 font-bold">3) Plan y fecha del Departamento de la vacante</span>, y{' '}
                <span className="text-amber-300 font-bold">4) Permiso de liberación de su Jefe actual</span>. Al colocar a una persona en un lugar vacío, su puesto anterior se libera automáticamente como nueva vacante.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowVacanteModal(true)}
                className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs rounded-xl shadow-lg flex items-center gap-1.5 cursor-pointer transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>+ Abrir Nuevo Lugar Vacío (Vacante)</span>
              </button>
              <button
                type="button"
                onClick={() => setShowInscribirModal(true)}
                className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white font-black text-xs rounded-xl border border-zinc-700 flex items-center gap-1.5 cursor-pointer transition-all"
              >
                <Users className="w-4 h-4 text-amber-400" />
                <span>+ Inscribir Trabajador</span>
              </button>
            </div>
          </div>

          {/* ÁREA PRINCIPAL DIVIDIDA EN 2 COLUMNAS: PERSONAL ARRASTRABLE (IZQ) -> LUGARES VACÍOS POR DEPARTAMENTO (DER) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* ===============================================================
                COLUMNA IZQUIERDA (5 COLS): TRABAJADORES PARA ARRASTRAR
                (CONECTADO CON SEMANALES / SINDICATO, QUINCENALES Y BENEFICIARIOS)
               =============================================================== */}
            <div className="lg:col-span-5 bg-white rounded-3xl border border-zinc-200 shadow-sm p-4 sm:p-5 space-y-4">
              <div className="border-b border-zinc-100 pb-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-600">
                    PASO 1 • SELECCIONA O ARRASTRA AL TRABAJADOR
                  </span>
                  <span className="text-[10px] font-mono font-bold text-zinc-400">
                    ✋ Arrastrable (Drag &amp; Drop)
                  </span>
                </div>
                <h3 className="text-sm font-black text-zinc-900 uppercase">
                  Padrón de Escalafón: Semanales, Quincenales y Beneficiarios
                </h3>

                {/* Píldoras de Filtro: Postulantes | Semanales (Sindicato) | Quincenales (Confianza) | Con Beneficiarios */}
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setRosterFilterMode('POSTULANTES')}
                    className={`px-2.5 py-2 rounded-xl text-[11px] font-black text-left transition-all cursor-pointer border ${
                      rosterFilterMode === 'POSTULANTES'
                        ? 'bg-zinc-900 text-white border-zinc-900 shadow-xs'
                        : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                    }`}
                  >
                    📋 Postulados a Vacante ({currentPostulantes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRosterFilterMode('SEMANAL_SINDICATO')}
                    className={`px-2.5 py-2 rounded-xl text-[11px] font-black text-left transition-all cursor-pointer border ${
                      rosterFilterMode === 'SEMANAL_SINDICATO'
                        ? 'bg-amber-500 text-zinc-950 border-amber-500 shadow-xs'
                        : 'bg-amber-50/60 text-amber-950 border-amber-200 hover:bg-amber-100/70'
                    }`}
                  >
                    🗓️ Semanales · Sindicato Secc. 45
                  </button>
                  <button
                    type="button"
                    onClick={() => setRosterFilterMode('SEMANAL_CONFIANZA')}
                    className={`px-2.5 py-2 rounded-xl text-[11px] font-black text-left transition-all cursor-pointer border ${
                      rosterFilterMode === 'SEMANAL_CONFIANZA'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-emerald-50/60 text-emerald-950 border-emerald-200 hover:bg-emerald-100/70'
                    }`}
                  >
                    🗓️ Semanales · Confianza
                  </button>
                  <button
                    type="button"
                    onClick={() => setRosterFilterMode('QUINCENAL_CONFIANZA')}
                    className={`px-2.5 py-2 rounded-xl text-[11px] font-black text-left transition-all cursor-pointer border ${
                      rosterFilterMode === 'QUINCENAL_CONFIANZA'
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-indigo-50/60 text-indigo-950 border-indigo-200 hover:bg-indigo-100/70'
                    }`}
                  >
                    📆 Quincenales · Confianza
                  </button>
                  <button
                    type="button"
                    onClick={() => setRosterFilterMode('CON_BENEFICIARIOS')}
                    className={`px-2.5 py-2 rounded-xl text-[11px] font-black text-left transition-all cursor-pointer border ${
                      rosterFilterMode === 'CON_BENEFICIARIOS'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-emerald-50/60 text-emerald-950 border-emerald-200 hover:bg-emerald-100/70'
                    }`}
                  >
                    👨‍👩‍👧‍👦 Con Beneficiarios ({beneficiariosByEmpId.size})
                  </button>
                </div>

                {/* Buscador Rápido */}
                <div className="pt-1">
                  <input
                    type="text"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    placeholder="Buscar por nombre, puesto, departamento o ficha..."
                    className="w-full px-3 py-2 rounded-xl border border-zinc-300 text-xs font-bold"
                  />
                </div>
              </div>

              {/* LISTA DE TARJETAS ARRASTRABLES DE TRABAJADORES */}
              <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1 custom-scrollbar">
                {rosterFilterMode === 'POSTULANTES' ? (
                  currentPostulantes
                    .filter((p) => {
                      if (!rosterSearch.trim()) return true
                      const q = rosterSearch.toLowerCase()
                      return (
                        (p.nombre_completo || '').toLowerCase().includes(q) ||
                        (p.puesto_actual || '').toLowerCase().includes(q) ||
                        (p.departamento_actual || '').toLowerCase().includes(q)
                      )
                    })
                    .map((post, idx) => {
                      const rules = evaluateChessRules(post, currentVacante)
                      const alreadyMoved = post.estatus_movimiento === 'Movimiento Ejecutado (En Puesto)'
                      const regimen = classifyWorkerRegimen(post.puesto_actual, post.departamento_actual)
                      const beneficiarios = getWorkerBeneficiarios(post.id_empleado)

                      const dragPayload = {
                        type: 'POSTULANTE',
                        id_postulacion: post.id_postulacion,
                        id_empleado: post.id_empleado,
                        displayName: post.nombre_completo,
                        numero_empleado: post.numero_empleado,
                        puestoActual: post.puesto_actual,
                        deptoActual: post.departamento_actual,
                        anos_antiguedad: post.anos_antiguedad,
                        post,
                      }

                      return (
                        <div
                          key={post.id_postulacion}
                          draggable={!alreadyMoved}
                          onDragStart={(e) => {
                            setDraggedWorker(dragPayload)
                            e.dataTransfer.setData('text/plain', JSON.stringify({ id: post.id_postulacion }))
                          }}
                          onDragEnd={() => {
                            setDraggedWorker(null)
                            setHoveredSlotKey(null)
                          }}
                          className={`card-interactive rounded-2xl border-2 p-4 space-y-3 transition-all select-none ${
                            alreadyMoved
                              ? 'border-blue-300 bg-blue-50/30 opacity-85'
                              : rules.canMove
                              ? 'border-emerald-400 bg-white cursor-grab active:cursor-grabbing shadow-sm'
                              : 'border-amber-300 bg-white cursor-grab active:cursor-grabbing shadow-xs'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <span className="w-7 h-7 rounded-xl bg-zinc-900 text-amber-400 font-mono font-black text-xs flex items-center justify-center shrink-0">
                                #{idx + 1}
                              </span>
                              <div>
                                <div className="font-black text-sm text-zinc-900 uppercase leading-tight">
                                  {post.nombre_completo}
                                </div>
                                <div className="text-[11px] font-bold text-zinc-500">
                                  {post.puesto_actual} • <strong>{post.departamento_actual}</strong>
                                </div>
                              </div>
                            </div>

                            <span
                              className={`text-[10px] font-black uppercase px-2 py-1 rounded-lg border shrink-0 ${
                                alreadyMoved
                                  ? 'bg-blue-100 text-blue-900 border-blue-300'
                                  : rules.canMove
                                  ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                  : 'bg-amber-100 text-amber-900 border-amber-300'
                              }`}
                            >
                              {alreadyMoved
                                ? '✅ Colocado en Vacante'
                                : rules.canMove
                                ? '🟢 4/4 Permisos OK'
                                : '⏳ Pendiente Permisos'}
                            </span>
                          </div>

                          {/* Píldoras de Régimen (Semanal / Quincenal), Antigüedad y Beneficiarios */}
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span className={`px-2 py-0.5 rounded-md font-black border ${regimen.badgeClass}`}>
                              {regimen.label}
                            </span>
                            <span className="px-2 py-0.5 rounded-md font-black bg-zinc-100 text-zinc-800 border border-zinc-200">
                              ⏱️ Escalafón: {post.anos_antiguedad} años
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md font-black border ${
                                beneficiarios.length > 0
                                  ? 'bg-rose-50 text-rose-900 border-rose-200'
                                  : 'bg-zinc-50 text-zinc-400 border-zinc-200'
                              }`}
                            >
                              👨‍👩‍👧‍👦 {beneficiarios.length} Beneficiario(s)
                            </span>
                          </div>

                          {beneficiarios.length > 0 && (
                            <div className="text-[10px] bg-rose-50/60 border border-rose-200/80 rounded-xl px-2.5 py-1.5 text-rose-950 font-semibold">
                              <strong className="uppercase text-[9px] text-rose-700 block">
                                Familiares / Beneficiarios Registrados:
                              </strong>
                              {beneficiarios
                                .map((b) => `${b.nombre_completo} (${b.parentesco || 'Familiar'})`)
                                .join(' • ')}
                            </div>
                          )}

                          {/* Semáforo Compacto de los 4 Permisos RH / C.C.T. */}
                          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                            <div
                              className={`px-2 py-1 rounded-lg border font-bold flex items-center gap-1 ${
                                rules.rule1VacanteLibre
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                  : 'bg-rose-50 border-rose-200 text-rose-800'
                              }`}
                            >
                              {rules.rule1VacanteLibre ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                              <span>1. Lugar Vacío ({rules.plazasLibres})</span>
                            </div>
                            <div
                              className={`px-2 py-1 rounded-lg border font-bold flex items-center gap-1 ${
                                rules.rule2RHApproved
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                  : 'bg-rose-50 border-rose-200 text-rose-800'
                              }`}
                            >
                              {rules.rule2RHApproved ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                              <span>2. Permiso RH</span>
                            </div>
                            <div
                              className={`px-2 py-1 rounded-lg border font-bold flex items-center gap-1 ${
                                rules.rule3DestinoPlan
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                  : 'bg-rose-50 border-rose-200 text-rose-800'
                              }`}
                            >
                              {rules.rule3DestinoPlan ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                              <span>3. Plan Destino</span>
                            </div>
                            <div
                              className={`px-2 py-1 rounded-lg border font-bold flex items-center gap-1 ${
                                rules.rule4OrigenLiberado
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                  : 'bg-rose-50 border-rose-200 text-rose-800'
                              }`}
                            >
                              {rules.rule4OrigenLiberado ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                              <span>4. Salida Origen</span>
                            </div>
                          </div>

                          {!alreadyMoved && (
                            <div className="pt-1 flex items-center justify-between gap-2 border-t border-zinc-100">
                              <span className="text-[10px] font-bold text-amber-700">
                                ⠿ Arrástralo a un lugar vacío a la derecha
                              </span>
                              {currentVacante && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDropWorkerOnSlot(
                                      currentVacante,
                                      currentVacante.plazas_ocupadas || 0,
                                      (currentVacante.plazas_ocupadas || 0) >= (currentVacante.plazas_totales || 1),
                                      dragPayload
                                    )
                                  }
                                  className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-amber-400 font-black text-[10px] cursor-pointer"
                                >
                                  Colocar en Lugar Vacío &rarr;
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })
                ) : (
                  /* MODO PADRÓN GENERAL: SEMANALES (SINDICATO), QUINCENALES (CONFIANZA) O CON BENEFICIARIOS */
                  empleadosCatalog
                    .filter((emp) => {
                      const fullName = `${emp.nombre || ''} ${emp.apellido_paterno || ''} ${emp.apellido_materno || ''}`.trim()
                      const depto =
                        emp.empleado_adscripciones?.[0]?.cat_departamentos?.departamento ||
                        emp.departamento ||
                        'General'
                      const puesto =
                        emp.empleado_adscripciones?.[0]?.cat_puestos?.puesto || emp.puesto || 'Operativo'
                      const regimen = classifyWorkerRegimen(puesto, depto, emp)
                      const bens = getWorkerBeneficiarios(emp.id_empleado)

                      if (rosterFilterMode === 'SEMANAL_SINDICATO' && regimen.code !== 'SEMANAL_SINDICATO') {
                        return false
                      }
                      if (rosterFilterMode === 'SEMANAL_CONFIANZA' && regimen.code !== 'SEMANAL_CONFIANZA') {
                        return false
                      }
                      if (rosterFilterMode === 'QUINCENAL_CONFIANZA' && regimen.code !== 'QUINCENAL_CONFIANZA') {
                        return false
                      }
                      if (rosterFilterMode === 'CON_BENEFICIARIOS' && bens.length === 0) {
                        return false
                      }

                      if (!rosterSearch.trim()) return true
                      const q = rosterSearch.toLowerCase()
                      return (
                        fullName.toLowerCase().includes(q) ||
                        puesto.toLowerCase().includes(q) ||
                        depto.toLowerCase().includes(q) ||
                        String(emp.numero_empleado || '').includes(q)
                      )
                    })
                    .sort((a, b) => computeEmployeeRealSeniorityYears(b) - computeEmployeeRealSeniorityYears(a))
                    .slice(0, 50)
                    .map((emp, empIdx) => {
                      const fullName = `${emp.nombre || ''} ${emp.apellido_paterno || ''} ${emp.apellido_materno || ''}`.trim()
                      const depto =
                        emp.empleado_adscripciones?.[0]?.cat_departamentos?.departamento ||
                        emp.departamento ||
                        'Operación General'
                      const puesto =
                        emp.empleado_adscripciones?.[0]?.cat_puestos?.puesto || emp.puesto || 'Operativo'
                      const regimen = classifyWorkerRegimen(puesto, depto)
                      const beneficiarios = getWorkerBeneficiarios(emp.id_empleado)
                      const realSeniority = computeEmployeeRealSeniorityYears(emp, 2.5)

                      const dragPayload = {
                        type: 'EMPLEADO',
                        id_empleado: emp.id_empleado,
                        displayName: fullName,
                        numero_empleado: emp.numero_empleado,
                        puestoActual: puesto,
                        deptoActual: depto,
                        anos_antiguedad: realSeniority,
                        emp,
                      }

                      return (
                        <div
                          key={emp.id_empleado}
                          draggable
                          onDragStart={(e) => {
                            setDraggedWorker(dragPayload)
                            e.dataTransfer.setData('text/plain', JSON.stringify({ id: emp.id_empleado }))
                          }}
                          onDragEnd={() => {
                            setDraggedWorker(null)
                            setHoveredSlotKey(null)
                          }}
                          className="card-interactive rounded-2xl border-2 border-zinc-200 hover:border-amber-400 bg-white p-3.5 space-y-2.5 cursor-grab active:cursor-grabbing select-none"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-black text-xs text-zinc-900 uppercase">
                                #{empIdx + 1} Escalafón • Ficha #{emp.numero_empleado || 'S/N'} — {fullName}
                              </div>
                              <div className="text-[11px] font-bold text-zinc-500">
                                {puesto} • <strong>{depto}</strong> • <span className="text-amber-700 font-black">⏱️ {realSeniority} años antigüedad</span>
                              </div>
                            </div>
                            <span className={`text-[9px] font-black px-2 py-0.5 rounded-md border shrink-0 ${regimen.badgeClass}`}>
                              {regimen.label}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                            <span
                              className={`px-2 py-0.5 rounded-md font-bold border ${
                                beneficiarios.length > 0
                                  ? 'bg-rose-50 text-rose-900 border-rose-200'
                                  : 'bg-zinc-50 text-zinc-400 border-zinc-200'
                              }`}
                            >
                              👨‍👩‍👧‍👦 {beneficiarios.length} Beneficiario(s)
                              {beneficiarios.length > 0
                                ? `: ${beneficiarios
                                    .slice(0, 2)
                                    .map((b) => b.nombre_completo)
                                    .join(', ')}`
                                : ''}
                            </span>

                            {currentVacante && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleDropWorkerOnSlot(
                                    currentVacante,
                                    currentVacante.plazas_ocupadas || 0,
                                    (currentVacante.plazas_ocupadas || 0) >= (currentVacante.plazas_totales || 1),
                                    dragPayload
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-[10px] cursor-pointer"
                              >
                                Colocar en Lugar Vacío &rarr;
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })
                )}

                {rosterFilterMode === 'POSTULANTES' && currentPostulantes.length === 0 && (
                  <div className="p-6 text-center bg-zinc-50 rounded-2xl border border-dashed border-zinc-300 space-y-2">
                    <p className="text-xs font-bold text-zinc-600">
                      Aún no hay postulantes inscritos en esta vacante.
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Puedes cambiar arriba al filtro <strong>&quot;🗓️ Semanales · Sindicato Secc. 45&quot;</strong> o{' '}
                      <strong>&quot;📆 Quincenales&quot;</strong> para arrastrar directamente a cualquier trabajador del padrón hacia el lugar vacío.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* ===============================================================
                COLUMNA DERECHA (7 COLS): LUGARES VACÍOS Y PLAZAS DE VACANTES
                (ZONAS DE DESTINO PARA SOLTAR AL TRABAJADOR ARRASTRADO)
               =============================================================== */}
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white rounded-3xl border border-zinc-200 shadow-sm p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 pb-3">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600">
                      PASO 2 • SUELTA AL TRABAJADOR EN UN LUGAR VACÍO DISPONIBLE
                    </span>
                    <h3 className="text-base font-black text-zinc-900 uppercase">
                      Mapa de Departamentos, Plazas y Lugares Vacíos ({vacantes.length} Convocatorias)
                    </h3>
                  </div>

                  {draggedWorker && (
                    <span className="px-3 py-1.5 rounded-xl bg-amber-500 text-zinc-950 font-black text-xs animate-pulse">
                      ✋ Arrastrando a: {draggedWorker.displayName}
                    </span>
                  )}
                </div>

                {vacantes.length === 0 ? (
                  <div className="p-10 text-center border-2 border-dashed border-zinc-300 rounded-2xl space-y-3">
                    <HardHat className="w-10 h-10 text-amber-500 mx-auto" />
                    <h4 className="text-sm font-black text-zinc-900 uppercase">
                      No hay lugares vacíos (vacantes) abiertos en este momento
                    </h4>
                    <p className="text-xs text-zinc-500 max-w-md mx-auto">
                      Por regla de Recursos Humanos y Escalafón C.C.T., para mover a un trabajador primero debe existir una vacante libre.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowVacanteModal(true)}
                      className="px-5 py-2.5 bg-amber-500 text-zinc-950 font-black text-xs rounded-xl"
                    >
                      + Abrir Primer Lugar Vacío (Vacante)
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {vacantes.map((vac) => {
                      const totalSlots = Math.max(1, Number(vac.plazas_totales || 1))
                      const occupiedCount = Math.min(totalSlots, Number(vac.plazas_ocupadas || 0))
                      const freeCount = Math.max(0, totalSlots - occupiedCount)
                      const isSelectedVac = selectedVacanteId === vac.id_vacante

                      // Encontrar quiénes ya ocuparon plazas en esta vacante
                      const placedWorkers = postulantes.filter(
                        (p) =>
                          p.id_vacante === vac.id_vacante &&
                          p.estatus_movimiento === 'Movimiento Ejecutado (En Puesto)'
                      )

                      return (
                        <div
                          key={vac.id_vacante}
                          onClick={() => setSelectedVacanteId(vac.id_vacante)}
                          className={`rounded-3xl border-2 p-5 transition-all space-y-4 ${
                            isSelectedVac
                              ? 'border-amber-500 bg-amber-50/20 shadow-md'
                              : 'border-zinc-200 bg-white hover:border-zinc-300'
                          }`}
                        >
                          {/* Cabecera del Departamento y Categoría de la Vacante */}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-[10px] font-black bg-zinc-900 text-amber-400 px-2.5 py-0.5 rounded-md">
                                  {vac.folio_convocatoria}
                                </span>
                                <span className="text-xs font-black uppercase text-amber-700 bg-amber-100 px-2.5 py-0.5 rounded-md">
                                  🏢 {vac.departamento_destino}
                                  {vac.sub_departamento_destino ? ` • ${vac.sub_departamento_destino}` : ''}
                                </span>
                                <span
                                  className={`text-[10px] font-black px-2.5 py-0.5 rounded-md ${
                                    freeCount > 0
                                      ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                      : 'bg-rose-100 text-rose-900 border border-rose-300'
                                  }`}
                                >
                                  {freeCount > 0
                                    ? `🟢 ${freeCount} Lugar(es) Vacío(s) Disponible(s)`
                                    : '🔒 0 Lugares Vacíos (Plazas Cubiertas)'}
                                </span>
                              </div>
                              <h4 className="text-lg font-black text-zinc-900 uppercase mt-1">
                                Categoría: {vac.puesto_vacante}
                              </h4>
                              {vac.liberada_por_nombre && (
                                <p className="text-xs font-bold text-amber-700">
                                  🔄 Lugar dejado libre por ascenso de: <strong>{vac.liberada_por_nombre}</strong>
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-2 self-start sm:self-center">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  generateConvocatoriaSindicatoPDF(vac)
                                }}
                                className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-amber-400 text-[11px] font-black rounded-xl flex items-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Oficio PDF</span>
                              </button>
                              {occupiedCount > 0 && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleLiberarPlazaVacante(vac)
                                  }}
                                  className="px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-[11px] font-black rounded-xl cursor-pointer"
                                  title="Liberar 1 lugar para permitir colocar otro trabajador"
                                >
                                  🔓 Liberar 1 Lugar
                                </button>
                              )}
                            </div>
                          </div>

                          {/* CUADRÍCULA DE LUGARES (SLOTS DE DROP ZONE: OCUPADOS VS LUGARES VACÍOS) */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {Array.from({ length: totalSlots }).map((_, slotIdx) => {
                              const isOccupiedSlot = slotIdx < occupiedCount
                              const placedPerson = placedWorkers[slotIdx]
                              const slotKey = `vac_${vac.id_vacante}_slot_${slotIdx}`
                              const isHovered = hoveredSlotKey === slotKey

                              return (
                                <div
                                  key={slotKey}
                                  onDragOver={(e) => {
                                    e.preventDefault()
                                    if (hoveredSlotKey !== slotKey) setHoveredSlotKey(slotKey)
                                  }}
                                  onDragEnter={(e) => {
                                    e.preventDefault()
                                    setHoveredSlotKey(slotKey)
                                  }}
                                  onDragLeave={() => {
                                    if (hoveredSlotKey === slotKey) setHoveredSlotKey(null)
                                  }}
                                  onDrop={(e) => {
                                    e.preventDefault()
                                    e.stopPropagation()
                                    handleDropWorkerOnSlot(vac, slotIdx, isOccupiedSlot)
                                  }}
                                  className={`rounded-2xl p-4 transition-all duration-200 flex flex-col justify-between min-h-[125px] ${
                                    isOccupiedSlot
                                      ? 'border-2 border-zinc-300 bg-zinc-100/80 text-zinc-700'
                                      : isHovered
                                      ? 'border-2 border-amber-500 bg-amber-100/70 scale-[1.02] shadow-lg dropzone-active'
                                      : draggedWorker
                                      ? 'border-2 border-dashed border-amber-500 bg-amber-50/50 dropzone-active'
                                      : 'border-2 border-dashed border-emerald-400 bg-emerald-50/30 hover:border-emerald-500 hover:bg-emerald-50/60'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono text-[10px] font-black uppercase px-2 py-0.5 rounded bg-zinc-900 text-white">
                                      PLAZA #{slotIdx + 1} DE {totalSlots}
                                    </span>
                                    {isOccupiedSlot ? (
                                      <span className="text-[10px] font-black uppercase text-rose-700 bg-rose-100 px-2 py-0.5 rounded flex items-center gap-1">
                                        <Lock className="w-3 h-3" /> LUGAR OCUPADO
                                      </span>
                                    ) : (
                                      <span className="text-[10px] font-black uppercase text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded flex items-center gap-1">
                                        <Unlock className="w-3 h-3" /> LUGAR VACÍO DISPONIBLE
                                      </span>
                                    )}
                                  </div>

                                  {isOccupiedSlot ? (
                                    <div className="my-2">
                                      <div className="text-xs font-black text-zinc-900 uppercase">
                                        👷 {placedPerson ? placedPerson.nombre_completo : 'Plaza Cubierta por Ascenso'}
                                      </div>
                                      <div className="text-[11px] text-zinc-500">
                                        {placedPerson
                                          ? `Ascendió desde: ${placedPerson.puesto_actual} (${placedPerson.departamento_actual})`
                                          : `Ocupada en ${vac.departamento_destino}`}
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="my-2 text-center py-2">
                                      <div className="text-xs font-black text-emerald-950 uppercase">
                                        {isHovered && draggedWorker
                                          ? `📥 Soltar aquí a ${draggedWorker.displayName}`
                                          : '📥 Lugar Vacío — Arrastra y Suelta Aquí al Trabajador'}
                                      </div>
                                      <p className="text-[10px] text-zinc-500 mt-0.5">
                                        {vac.puesto_vacante} • {vac.departamento_destino}
                                      </p>
                                    </div>
                                  )}

                                  <div className="text-[10px] font-bold flex items-center justify-between pt-2 border-t border-zinc-200/60">
                                    <span className="text-zinc-500">
                                      Regla Art. 116 C.C.T.
                                    </span>
                                    {!isOccupiedSlot && (
                                      <span className="text-emerald-700 font-black">
                                        Listo para recibir personal
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* =================================================================
              MODAL INTERACTIVO DE VALIDACIÓN DE REGLAS RH Y C.C.T. AL SOLTAR EN LUGAR VACÍO
             ================================================================= */}
          {dropValidationModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in">
              <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full p-6 border-2 border-amber-400 space-y-4 max-h-[90vh] overflow-y-auto">
                <div className="flex items-start justify-between gap-3 border-b border-zinc-100 pb-3">
                  <div>
                    <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
                      Validación de Reglas RH &amp; Art. 116 C.C.T. al Colocar en Lugar Vacío
                    </span>
                    <h3 className="text-base font-black text-zinc-900 uppercase mt-1">
                      Colocar a {dropValidationModal.post?.nombre_completo} en {dropValidationModal.vac?.puesto_vacante}
                    </h3>
                    <p className="text-xs text-zinc-500">
                      Plaza #{dropValidationModal.slotIndex + 1} en{' '}
                      <strong>{dropValidationModal.vac?.departamento_destino}</strong> • Puesto actual:{' '}
                      <strong>
                        {dropValidationModal.post?.puesto_actual} ({dropValidationModal.post?.departamento_actual})
                      </strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDropValidationModal(null)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-800 font-bold"
                  >
                    ✕
                  </button>
                </div>

                {/* Estado de los 4 Permisos Necesarios */}
                <div className="space-y-2">
                  <span className="text-[11px] font-black uppercase text-zinc-700 block">
                    Verificación de Permisos Requeridos para Ocupar el Lugar Vacío:
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div
                      className={`p-3 rounded-xl border font-bold flex items-center gap-2 ${
                        dropValidationModal.rules.rule1VacanteLibre
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-rose-50 border-rose-300 text-rose-900'
                      }`}
                    >
                      {dropValidationModal.rules.rule1VacanteLibre ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      )}
                      <span>1. Lugar Vacío Disponible ({dropValidationModal.rules.plazasLibres} libre)</span>
                    </div>

                    <div
                      className={`p-3 rounded-xl border font-bold flex items-center gap-2 ${
                        dropValidationModal.rules.rule2RHApproved
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-amber-50 border-amber-300 text-amber-900'
                      }`}
                    >
                      {dropValidationModal.rules.rule2RHApproved ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                      )}
                      <span>2. Autorización RH Unidad y Corp.</span>
                    </div>

                    <div
                      className={`p-3 rounded-xl border font-bold flex items-center gap-2 ${
                        dropValidationModal.rules.rule3DestinoPlan
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-amber-50 border-amber-300 text-amber-900'
                      }`}
                    >
                      {dropValidationModal.rules.rule3DestinoPlan ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                      )}
                      <span>3. Plan y Fecha de {dropValidationModal.vac?.departamento_destino}</span>
                    </div>

                    <div
                      className={`p-3 rounded-xl border font-bold flex items-center gap-2 ${
                        dropValidationModal.rules.rule4OrigenLiberado
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-amber-50 border-amber-300 text-amber-900'
                      }`}
                    >
                      {dropValidationModal.rules.rule4OrigenLiberado ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                      )}
                      <span>4. Permiso Salida de {dropValidationModal.post?.departamento_actual}</span>
                    </div>
                  </div>
                </div>

                {dropValidationModal.rules.blockers.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-1">
                    <strong className="font-black uppercase block text-[11px]">
                      📋 Permisos pendientes detectados por el motor de reglas:
                    </strong>
                    {dropValidationModal.rules.blockers.map((b: string, i: number) => (
                      <div key={i}>• {b}</div>
                    ))}
                  </div>
                )}

                <div className="pt-3 border-t border-zinc-100 flex flex-col sm:flex-row justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDropValidationModal(null)}
                    className="px-4 py-2.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-bold text-xs cursor-pointer"
                  >
                    Cancelar
                  </button>

                  {dropValidationModal.isDirectFromRoster && (
                    <button
                      type="button"
                      disabled={executingDropMove}
                      onClick={handleEnrollFromDropModal}
                      className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-amber-400 font-black text-xs cursor-pointer"
                    >
                      📝 Inscribir en Vacante y Solicitar Firmas
                    </button>
                  )}

                  {dropValidationModal.rules.rule1VacanteLibre && (
                    <button
                      type="button"
                      disabled={executingDropMove}
                      onClick={handleFastTrackAuthorizeAndPlace}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-lg cursor-pointer"
                    >
                      {executingDropMove
                        ? 'Colocando...'
                        : '⚡ Otorgar Permisos RH y Colocar en Lugar Vacío Ahora'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          PESTAÑA 5: CONFIGURACIÓN DE REGLAS Y AUTORIZADORES TITULARES
         ===================================================================== */}
      {activeTab === 'reglas' && (
        <div className="space-y-6">
          {/* Creador Rápido de Cuentas Oficiales */}
          <div className="bg-zinc-950 text-white rounded-3xl p-6 border border-zinc-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-amber-400 font-black text-xs uppercase">
                <KeyRound className="w-4 h-4" />
                <span>Paso Previsto: Crear y Vincular Usuarios Autorizadores Titulares</span>
              </div>
              <p className="text-xs text-zinc-300 max-w-3xl">
                Crea o sincroniza en un clic los usuarios reales de <strong>Jefe de RH Unidad</strong>,{' '}
                <strong>Superintendente de RH Corporativo</strong> y <strong>Sindicato</strong>, además de vincular automáticamente a los encargados multi-subdepartamento en la matriz.
              </p>
            </div>
            <button
              type="button"
              disabled={seedingAuth}
              onClick={handleSeedAutorizadores}
              className="px-5 py-3 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black font-black text-xs rounded-2xl shadow-lg shrink-0 flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              <span>{seedingAuth ? 'Sincronizando...' : 'Crear / Sincronizar Cuentas Oficiales'}</span>
            </button>
          </div>

          <form onSubmit={handleSaveReglas} className="space-y-6">
            {/* Asignación de 3 Titulares Oficiales */}
            <div className="bg-white rounded-3xl border border-zinc-200 shadow-sm p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 pb-4">
                <div>
                  <h3 className="text-sm font-black uppercase text-zinc-900">
                    1. Matriz de Autorizadores Oficiales (¿Quién Firma Cada Paso?)
                  </h3>
                  <p className="text-xs text-zinc-500">
                    Selecciona a un usuario registrado del sistema o captura su correo oficial para recibir notificaciones y desbloquear su firma. <span className="text-amber-700 font-semibold">(Nota: las cuentas @bacis.com sirven solo para iniciar sesión; para recibir correos reales asigna buzones activos como @grupobacis.com o @gmail.com).</span>
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={savingReglas}
                  className="px-5 py-2.5 bg-zinc-900 hover:bg-black text-amber-400 font-black text-xs rounded-xl shadow shrink-0"
                >
                  {savingReglas ? 'Guardando...' : '💾 Guardar Matriz de Reglas'}
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
                {/* JEFE DE RH UNIDAD */}
                <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-black uppercase text-amber-900">Paso 1 • Jefe de RH Unidad</span>
                    <ShieldCheck className="w-4 h-4 text-amber-600" />
                  </div>
                  <div>
                    <label className="block font-bold text-zinc-600 mb-1">Vincular Usuario Existente</label>
                    <select
                      value={reglas.jefe_rh_unidad_id || ''}
                      onChange={(e) => {
                        const u = perfilesCatalog.find((p) => p.id === e.target.value)
                        if (u) {
                          setReglas({
                            ...reglas,
                            jefe_rh_unidad_id: u.id,
                            jefe_rh_unidad_nombre: u.nombre_completo || reglas.jefe_rh_unidad_nombre,
                            jefe_rh_unidad_correo: u.email || reglas.jefe_rh_unidad_correo,
                          })
                        } else {
                          setReglas({ ...reglas, jefe_rh_unidad_id: null })
                        }
                      }}
                      className="w-full bg-white border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                    >
                      <option value="">-- Seleccionar usuario del catálogo --</option>
                      {perfilesCatalog.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.nombre_completo} ({u.rol}){u.email ? ` — ${u.email}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-zinc-600 mb-1">Nombre Titular</label>
                    <input
                      value={reglas.jefe_rh_unidad_nombre || ''}
                      onChange={(e) => setReglas({ ...reglas, jefe_rh_unidad_nombre: e.target.value })}
                      className="w-full bg-white border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-zinc-600 mb-1">Correo Titular (Login &amp; Alertas)</label>
                    <input
                      type="email"
                      value={reglas.jefe_rh_unidad_correo || ''}
                      onChange={(e) => setReglas({ ...reglas, jefe_rh_unidad_correo: e.target.value })}
                      className="w-full bg-white border border-zinc-300 rounded-xl px-3 py-2 font-mono"
                    />
                  </div>
                </div>

                {/* SUPERINTENDENTE DE RH CORPORATIVO */}
                <div className="p-4 rounded-2xl bg-indigo-50/50 border border-indigo-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-black uppercase text-indigo-900">Paso 2 • Supt. RH Corporativo</span>
                    <ShieldCheck className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <label className="block font-bold text-zinc-600 mb-1">Vincular Usuario Existente</label>
                    <select
                      value={reglas.supt_rh_corporativo_id || ''}
                      onChange={(e) => {
                        const u = perfilesCatalog.find((p) => p.id === e.target.value)
                        if (u) {
                          setReglas({
                            ...reglas,
                            supt_rh_corporativo_id: u.id,
                            supt_rh_corporativo_nombre: u.nombre_completo || reglas.supt_rh_corporativo_nombre,
                            supt_rh_corporativo_correo: u.email || reglas.supt_rh_corporativo_correo,
                          })
                        } else {
                          setReglas({ ...reglas, supt_rh_corporativo_id: null })
                        }
                      }}
                      className="w-full bg-white border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                    >
                      <option value="">-- Seleccionar usuario del catálogo --</option>
                      {perfilesCatalog.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.nombre_completo} ({u.rol}){u.email ? ` — ${u.email}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-zinc-600 mb-1">Nombre Titular</label>
                    <input
                      value={reglas.supt_rh_corporativo_nombre || ''}
                      onChange={(e) => setReglas({ ...reglas, supt_rh_corporativo_nombre: e.target.value })}
                      className="w-full bg-white border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-zinc-600 mb-1">Correo Titular (Login &amp; Alertas)</label>
                    <input
                      type="email"
                      value={reglas.supt_rh_corporativo_correo || ''}
                      onChange={(e) => setReglas({ ...reglas, supt_rh_corporativo_correo: e.target.value })}
                      className="w-full bg-white border border-zinc-300 rounded-xl px-3 py-2 font-mono"
                    />
                  </div>
                </div>

                {/* SINDICATO */}
                <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-black uppercase text-emerald-900">Escalafón • Representante Sindicato</span>
                    <Users className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div>
                    <label className="block font-bold text-zinc-600 mb-1">Vincular Usuario Existente</label>
                    <select
                      value={reglas.sindicato_id || ''}
                      onChange={(e) => {
                        const u = perfilesCatalog.find((p) => p.id === e.target.value)
                        if (u) {
                          setReglas({
                            ...reglas,
                            sindicato_id: u.id,
                            sindicato_nombre: u.nombre_completo || reglas.sindicato_nombre,
                            sindicato_correo: u.email || reglas.sindicato_correo,
                          })
                        } else {
                          setReglas({ ...reglas, sindicato_id: null })
                        }
                      }}
                      className="w-full bg-white border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                    >
                      <option value="">-- Seleccionar usuario del catálogo --</option>
                      {perfilesCatalog.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.nombre_completo} ({u.rol}){u.email ? ` — ${u.email}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-zinc-600 mb-1">Nombre Titular Sindicato</label>
                    <input
                      value={reglas.sindicato_nombre || ''}
                      onChange={(e) => setReglas({ ...reglas, sindicato_nombre: e.target.value })}
                      className="w-full bg-white border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-zinc-600 mb-1">Correo Titular (Copia / Alertas)</label>
                    <input
                      type="email"
                      value={reglas.sindicato_correo || ''}
                      onChange={(e) => setReglas({ ...reglas, sindicato_correo: e.target.value })}
                      className="w-full bg-white border border-zinc-300 rounded-xl px-3 py-2 font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Reglas de Candado, Secuencia y Notificaciones */}
            <div className="bg-white rounded-3xl border border-zinc-200 shadow-sm p-6 space-y-4">
              <h3 className="text-sm font-black uppercase text-zinc-900">
                2. Candados del Flujo, Reglas del Tablero de Ajedrez y Automatización
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                {[
                  {
                    key: 'regla_bloqueo_por_usuario',
                    title: '🔒 Candado Estricto por Usuario',
                    desc: 'Cada etapa solo puede firmarse iniciando sesión con el usuario/correo titular asignado.',
                  },
                  {
                    key: 'regla_orden_secuencial',
                    title: '⛓️ Orden Secuencial Obligatorio',
                    desc: 'RH Corporativo no firma sin RH Unidad; Destino no planea sin RH Corp.; Origen no libera sin Destino.',
                  },
                  {
                    key: 'regla_vacante_libre_obligatoria',
                    title: '♟️ Exigir Vacante / Plaza Libre',
                    desc: 'Bloquea movimientos si no hay plazas disponibles (> 0) en la casilla destino.',
                  },
                  {
                    key: 'regla_requiere_jefe_rh_unidad',
                    title: '1️⃣ Requerir Vo.Bo. Jefe RH Unidad',
                    desc: 'Exige la firma del Jefe de RH Unidad antes de habilitar al área destino.',
                  },
                  {
                    key: 'regla_requiere_supt_rh_corporativo',
                    title: '2️⃣ Requerir Supt. RH Corporativo',
                    desc: 'Exige Vo.Bo. del Superintendente de RH Corporativo antes de la selección.',
                  },
                  {
                    key: 'regla_requiere_liberacion_origen',
                    title: '4️⃣ Requerir SÍ del Depto Origen',
                    desc: 'Impide ejecutar el movimiento si el área de origen no ha respondido SÍ.',
                  },
                  {
                    key: 'regla_permitir_efecto_domino',
                    title: '🔁 Efecto Dominó Automático',
                    desc: 'Al mover una pieza, abre automáticamente una nueva vacante por su puesto anterior.',
                  },
                  {
                    key: 'regla_notificar_correo_automatico',
                    title: '📧 Notificar Correo en Cada Paso',
                    desc: 'Dispara aviso en bandeja interna y correo SMTP al siguiente responsable en cuanto alguien firma.',
                  },
                ].map((r) => (
                  <label
                    key={r.key}
                    className={`cursor-pointer p-3.5 rounded-2xl border-2 transition-all flex flex-col justify-between gap-2 ${
                      reglas[r.key] ? 'border-amber-400 bg-amber-50/40' : 'border-zinc-200 bg-zinc-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-black text-zinc-900">{r.title}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(reglas[r.key])}
                        onChange={(e) => setReglas({ ...reglas, [r.key]: e.target.checked })}
                        className="w-4 h-4 rounded text-amber-500 mt-0.5 shrink-0"
                      />
                    </div>
                    <span className="text-[11px] text-zinc-600 leading-snug">{r.desc}</span>
                  </label>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-zinc-100 text-xs">
                <div className="flex items-center gap-3">
                  <span className="font-black text-zinc-700">Días de Convocatoria por Default (Efecto Dominó / Nuevas):</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={reglas.regla_dias_convocatoria || 10}
                    onChange={(e) => setReglas({ ...reglas, regla_dias_convocatoria: Number(e.target.value) })}
                    className="w-20 border border-zinc-300 rounded-xl px-3 py-1.5 font-mono font-black text-center"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingReglas}
                  className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-black font-black rounded-xl shadow"
                >
                  {savingReglas ? 'Guardando...' : '✓ Aplicar y Guardar Reglas'}
                </button>
              </div>
            </div>
          </form>

          {/* Encargados Multi-Subdepartamento vinculados a Usuarios */}
          <div className="bg-white rounded-3xl border border-zinc-200 shadow-sm p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black uppercase text-zinc-900">
                  3. Encargados por Departamento y Multi-Subdepartamento (Titular por Usuario)
                </h3>
                <p className="text-xs text-zinc-500">
                  Vincula directamente el usuario real responsable para cada bloque de departamentos cuando el candado por usuario esté activo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEncargadoModal(true)}
                className="px-4 py-2 bg-zinc-900 text-amber-400 font-black text-xs rounded-xl shrink-0"
              >
                + Agregar Encargado Multi-Área
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {encargados.map((enc, idx) => (
                <div key={enc.id_encargado || idx} className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-black text-sm text-zinc-900">{enc.nombre_encargado}</p>
                      <p className="font-mono text-blue-700 font-bold">{enc.correo_encargado}</p>
                    </div>
                    <span className="text-[10px] font-black uppercase bg-zinc-900 text-amber-400 px-2.5 py-0.5 rounded">
                      {enc.departamento_principal}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(enc.sub_departamentos || []).map((sub: string, i: number) => (
                      <span key={i} className="text-[10px] font-bold bg-white border border-zinc-300 text-zinc-700 px-2 py-0.5 rounded-md">
                        • {sub}
                      </span>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-zinc-200 flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase text-zinc-500 shrink-0">Titular Login:</span>
                    <select
                      value={enc.id_usuario_encargado || ''}
                      onChange={(e) => handleUpdateEncargadoUser(enc, e.target.value)}
                      className="flex-1 bg-white border border-zinc-300 rounded-lg px-2 py-1 text-[11px] font-bold"
                    >
                      <option value="">-- Vincular cuenta de Jefe / Encargado --</option>
                      {perfilesCatalog.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.nombre_completo} ({u.rol}){u.email ? ` — ${u.email}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          PESTAÑA 6: SIMULADOR DE REGLAS Y REPORTE DE AUDITORÍA PDF (DRY-RUN)
         ===================================================================== */}
      {activeTab === 'simulador' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Panel Izquierdo: Controles del Escenario */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-zinc-200 shadow-sm p-6 space-y-4 text-xs">
            <div className="border-b border-zinc-100 pb-3">
              <span className="text-[10px] font-mono font-black uppercase text-amber-600">
                BANCO DE PRUEBAS SIN AFECTAR BASE DE DATOS
              </span>
              <h3 className="text-base font-black uppercase text-zinc-900">Simulador de Reglas y Permisos</h3>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Prueba cómo reaccionan tus reglas configuradas ante diferentes usuarios, bloqueos, faltas de firma o vacantes llenas.
              </p>
            </div>

            {/* Botones Preset Rápidos */}
            <div className="space-y-1.5">
              <span className="block font-black uppercase text-[10px] text-zinc-500">Escenarios Preconfigurados:</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSimState({
                      ...simState,
                      escenarioNombre: 'Flujo Válido Completo (Todas las Reglas OK)',
                      plazasLibres: 1,
                      rhUnidadAprobo: true,
                      rhCorpAprobo: true,
                      destinoPlanYFecha: true,
                      origenRespuesta: 'Autorizado (Sí)',
                      etapaAProbar: 'MOVER_AJEDREZ',
                      usuarioPrueba: reglas.jefe_rh_unidad_correo || 'jefe.rh.unidad@bacis.com',
                    })
                  }
                  className="p-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 font-black text-left"
                >
                  ✓ 1. Todo Aprobado (Válido)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSimState({
                      ...simState,
                      escenarioNombre: 'Bloqueo por Usuario No Titular intentando firmar RH Corp.',
                      plazasLibres: 1,
                      rhUnidadAprobo: true,
                      rhCorpAprobo: true,
                      destinoPlanYFecha: true,
                      origenRespuesta: 'Autorizado (Sí)',
                      etapaAProbar: 'RH_CORPORATIVO',
                      usuarioPrueba: 'supervisor.ajeno@bacis.com',
                    })
                  }
                  className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-900 font-black text-left"
                >
                  🔒 2. Usuario No Titular
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSimState({
                      ...simState,
                      escenarioNombre: 'Bloqueo Secuencial: Destino intenta planear sin RH Corporativo',
                      plazasLibres: 1,
                      rhUnidadAprobo: true,
                      rhCorpAprobo: false,
                      destinoPlanYFecha: false,
                      origenRespuesta: 'Pendiente de Respuesta',
                      etapaAProbar: 'PLAN_DESTINO',
                      usuarioPrueba: resolveEncargadoForDept(simState.departamentoDestino)?.correo_encargado || 'jefe.mina@bacis.com',
                    })
                  }
                  className="p-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-950 font-black text-left"
                >
                  ⛓️ 3. Salto Secuencial
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSimState({
                      ...simState,
                      escenarioNombre: 'Sin Plaza Libre y Departamento Origen dice NO',
                      plazasLibres: 0,
                      rhUnidadAprobo: true,
                      rhCorpAprobo: true,
                      destinoPlanYFecha: true,
                      origenRespuesta: 'No / Reprogramar Fecha',
                      etapaAProbar: 'MOVER_AJEDREZ',
                      usuarioPrueba: reglas.jefe_rh_unidad_correo || 'jefe.rh.unidad@bacis.com',
                    })
                  }
                  className="p-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-zinc-300 text-zinc-900 font-black text-left"
                >
                  🛑 4. Sin Vacante + Origen NO
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="col-span-2">
                <label className="block font-black uppercase text-zinc-600 mb-1">Nombre del Escenario de Prueba</label>
                <input
                  value={simState.escenarioNombre}
                  onChange={(e) => setSimState({ ...simState, escenarioNombre: e.target.value })}
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                />
              </div>
              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">Trabajador / Postulante</label>
                <input
                  value={simState.candidatoNombre}
                  onChange={(e) => setSimState({ ...simState, candidatoNombre: e.target.value })}
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                />
              </div>
              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">Plazas Libres en Vacante</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={simState.plazasLibres}
                  onChange={(e) => setSimState({ ...simState, plazasLibres: Number(e.target.value) })}
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-mono font-black"
                />
              </div>
              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">Depto Origen</label>
                <input
                  value={simState.departamentoOrigen}
                  onChange={(e) => setSimState({ ...simState, departamentoOrigen: e.target.value })}
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">Depto Destino</label>
                <input
                  value={simState.departamentoDestino}
                  onChange={(e) => setSimState({ ...simState, departamentoDestino: e.target.value })}
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">Etapa a Simular</label>
                <select
                  value={simState.etapaAProbar}
                  onChange={(e) => setSimState({ ...simState, etapaAProbar: e.target.value as any })}
                  className="w-full border border-zinc-300 rounded-xl px-2.5 py-2 font-bold bg-white"
                >
                  <option value="RH_UNIDAD">Etapa 1: Firma Jefe RH Unidad</option>
                  <option value="RH_CORPORATIVO">Etapa 2: Firma Supt. RH Corp.</option>
                  <option value="PLAN_DESTINO">Etapa 3: Plan/Fecha Destino</option>
                  <option value="LIBERACION_ORIGEN">Etapa 4: Liberación Origen</option>
                  <option value="MOVER_AJEDREZ">Etapa Final: Mover en Ajedrez</option>
                </select>
              </div>
              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">Usuario Simulado (Correo)</label>
                <input
                  value={simState.usuarioPrueba}
                  onChange={(e) => setSimState({ ...simState, usuarioPrueba: e.target.value })}
                  className="w-full border border-zinc-300 rounded-xl px-2.5 py-2 font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {[
                { label: 'RH Unidad', mail: reglas.jefe_rh_unidad_correo },
                { label: 'RH Corp.', mail: reglas.supt_rh_corporativo_correo },
                { label: 'Mina', mail: 'jefe.mina@bacis.com' },
                { label: 'Planta', mail: 'jefe.planta.de@bacis.com' },
                { label: 'Usuario Ajeno', mail: 'usuario.ajeno@bacis.com' },
              ].map((pill) => (
                <button
                  key={pill.label}
                  type="button"
                  onClick={() => setSimState({ ...simState, usuarioPrueba: pill.mail || '' })}
                  className="px-2 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 font-bold text-zinc-700"
                >
                  Probar como {pill.label}
                </button>
              ))}
            </div>

            <div className="space-y-2 pt-2 border-t border-zinc-100">
              <label className="flex items-center justify-between font-bold text-zinc-800">
                <span>1. ¿Jefe de RH Unidad ya firmó?</span>
                <input
                  type="checkbox"
                  checked={simState.rhUnidadAprobo}
                  onChange={(e) => setSimState({ ...simState, rhUnidadAprobo: e.target.checked })}
                  className="w-4 h-4 text-amber-500"
                />
              </label>
              <label className="flex items-center justify-between font-bold text-zinc-800">
                <span>2. ¿Supt. RH Corporativo ya firmó?</span>
                <input
                  type="checkbox"
                  checked={simState.rhCorpAprobo}
                  onChange={(e) => setSimState({ ...simState, rhCorpAprobo: e.target.checked })}
                  className="w-4 h-4 text-amber-500"
                />
              </label>
              <label className="flex items-center justify-between font-bold text-zinc-800">
                <span>3. ¿Destino definió Plan y Fecha?</span>
                <input
                  type="checkbox"
                  checked={simState.destinoPlanYFecha}
                  onChange={(e) => setSimState({ ...simState, destinoPlanYFecha: e.target.checked })}
                  className="w-4 h-4 text-amber-500"
                />
              </label>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-zinc-800">4. Respuesta Área Origen:</span>
                <select
                  value={simState.origenRespuesta}
                  onChange={(e) => setSimState({ ...simState, origenRespuesta: e.target.value as any })}
                  className="border border-zinc-300 rounded-lg px-2 py-1 font-bold bg-white"
                >
                  <option value="Autorizado (Sí)">Autorizado (Sí)</option>
                  <option value="Pendiente de Respuesta">Pendiente de Respuesta</option>
                  <option value="No / Reprogramar Fecha">No / Reprogramar Fecha</option>
                </select>
              </div>
            </div>
          </div>

          {/* Panel Derecho: Veredicto en Vivo + Matriz + Descarga PDF */}
          <div className="lg:col-span-7 space-y-4">
            <div
              className={`rounded-3xl p-5 border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                simEvaluation.veredicto === 'PROCEDE'
                  ? 'bg-emerald-50 border-emerald-300'
                  : 'bg-rose-50 border-rose-300'
              }`}
            >
              <div>
                <span className="text-[10px] font-mono font-black uppercase text-zinc-600">
                  RESULTADO DE LA SIMULACIÓN EN VIVO
                </span>
                <h3
                  className={`text-xl font-black uppercase ${
                    simEvaluation.veredicto === 'PROCEDE' ? 'text-emerald-900' : 'text-rose-900'
                  }`}
                >
                  {simEvaluation.veredicto === 'PROCEDE'
                    ? '🟢 PROCEDE EL MOVIMIENTO (REGLAS CUMPLIDAS)'
                    : '🛑 MOVIMIENTO BLOQUEADO POR REGLAS'}
                </h3>
                <p className="text-xs text-zinc-700 mt-1">{simEvaluation.efectoDominoMensaje}</p>
              </div>

              <button
                type="button"
                onClick={() =>
                  generateSimulacionReglasPDF({
                    escenarioNombre: simState.escenarioNombre,
                    candidatoNombre: simState.candidatoNombre,
                    puestoActual: simState.puestoActual,
                    departamentoOrigen: simState.departamentoOrigen,
                    puestoVacante: simState.puestoVacante,
                    departamentoDestino: simState.departamentoDestino,
                    plazasLibres: simState.plazasLibres,
                    veredicto: simEvaluation.veredicto,
                    reglasMatriz: reglas,
                    evaluacionReglas: simEvaluation.items,
                    cadenaNotificaciones: simEvaluation.cadenaNotificaciones,
                    efectoDominoMensaje: simEvaluation.efectoDominoMensaje,
                  })
                }
                className="px-4 py-3 bg-zinc-900 hover:bg-black text-amber-400 font-black text-xs rounded-2xl shadow-lg shrink-0 inline-flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Descargar Reporte de Reglas (PDF)</span>
              </button>
            </div>

            <div className="bg-white rounded-3xl border border-zinc-200 shadow-sm overflow-hidden">
              <div className="p-4 bg-zinc-900 text-white text-xs font-black uppercase">
                Evaluación Regla por Regla y Titulares Asignados
              </div>
              <div className="divide-y divide-zinc-100 text-xs">
                {simEvaluation.items.map((item, i) => (
                  <div key={i} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-black text-zinc-900">{item.regla}</p>
                      <p className="text-[11px] text-zinc-500">Titular: {item.responsable}</p>
                      <p className="text-[11px] text-zinc-700 mt-0.5">{item.detalle}</p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg font-black text-[10px] uppercase shrink-0 border ${
                        item.estado === 'CUMPLE'
                          ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                          : item.estado === 'BLOQUEA'
                          ? 'bg-rose-100 text-rose-900 border-rose-300'
                          : 'bg-zinc-100 text-zinc-600 border-zinc-200'
                      }`}
                    >
                      {item.estado}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-zinc-200 shadow-sm p-5 space-y-2 text-xs">
              <h4 className="font-black uppercase text-zinc-900 flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-500" />
                <span>Cascada Real de Notificaciones Automáticas en este Escenario</span>
              </h4>
              <ol className="list-decimal list-inside space-y-1.5 text-zinc-700">
                {simEvaluation.cadenaNotificaciones.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          PESTAÑA 7: LÍNEA DEL TIEMPO DE PRUEBA DE 25 DÍAS, EVALUACIONES POR AVANCE Y CIERRE DE CICLO
         ===================================================================== */}
      {activeTab === 'historial' && (
        <div className="space-y-8">
          {/* LÍNEA DEL TIEMPO VISUAL DE SEGUIMIENTO DE 25 DÍAS (EVALUACIONES POR EL AVANCE DEL TIEMPO) */}
          <div className="bg-white rounded-3xl border-2 border-purple-300 shadow-sm p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-100 pb-4">
              <div>
                <span className="text-[10px] font-mono font-black uppercase bg-purple-700 text-white px-2.5 py-0.5 rounded-full">
                  Seguimiento Activo • Periodo de Prueba de 25 Días (C.C.T.)
                </span>
                <h3 className="text-base sm:text-lg font-black text-zinc-900 uppercase mt-1">
                  ⏱️ Línea del Tiempo de Evaluaciones por el Avance del Tiempo (25 Días de Prueba)
                </h3>
                <p className="text-xs text-zinc-600">
                  Monitorea el progreso día por día de cada trabajador en su nuevo puesto. Si al <strong>Día 25</strong> es <strong>Aceptado</strong>, en automático se libera su vacante anterior avisando a <strong>RH Local y Dirección de RH</strong> para decidir si abre nueva postulación o si es vacante de <strong>Peón (Cerrar Ciclo)</strong>.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs font-black shrink-0">
                <span className="px-3 py-1.5 rounded-xl bg-purple-50 text-purple-900 border border-purple-200">
                  👷 En seguimiento: {historial.length}
                </span>
              </div>
            </div>

            {historial.length > 0 ? (
              <div className="space-y-4">
                {historial.map((h) => {
                  const diasTranscurridos = Math.max(
                    1,
                    diffDaysInclusive(h.fecha_inicio, h.fecha_fin || new Date().toISOString().split('T')[0])
                  )
                  const pct25 = Math.min(100, Math.round((diasTranscurridos / 25) * 100))
                  const isAccepted =
                    h.dictamen === 'Aprobado Definitivo en el Puesto' ||
                    h.dictamen === 'Promovido a Siguiente Categoría'
                  const isReturned = h.dictamen === 'Regresado a Puesto Anterior'
                  const esPeonAnterior = isPeonOrBaseCategory(h.puesto_origen)

                  const milestones = [
                    {
                      day: 1,
                      label: 'Día 1–5: Inducción y Seguridad',
                      desc: `Presentación en ${h.departamento_asignado}, entrega de EPP y reconocimiento de área`,
                      reached: diasTranscurridos >= 1,
                    },
                    {
                      day: 8,
                      label: 'Día 8: 1ª Evaluación Parcial',
                      desc: 'Adaptación al equipo, seguimiento de instrucciones y seguridad operativa',
                      reached: diasTranscurridos >= 8 || isAccepted,
                    },
                    {
                      day: 16,
                      label: 'Día 16: 2ª Evaluación Técnica',
                      desc: 'Dominio de herramientas, ritmo de producción y autonomía en la guardia',
                      reached: diasTranscurridos >= 16 || isAccepted,
                    },
                    {
                      day: 25,
                      label: 'Día 25: Dictamen Final y Liberación',
                      desc: isAccepted
                        ? `✓ ACEPTADO (${h.calificacion || 10}/10) — Libera vacante de ${h.puesto_origen || 'Origen'}`
                        : isReturned
                        ? '↩ No acreditó — Regresa a su puesto anterior'
                        : 'Evaluación definitiva para planta en el puesto y liberación de vacante anterior',
                      reached: diasTranscurridos >= 25 || isAccepted || isReturned,
                    },
                  ]

                  return (
                    <div
                      key={h.id_historial}
                      className={`p-5 rounded-2xl border-2 space-y-4 ${
                        isAccepted
                          ? 'bg-emerald-50/40 border-emerald-300'
                          : isReturned
                          ? 'bg-rose-50/40 border-rose-300'
                          : 'bg-zinc-50/80 border-zinc-200'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-black text-sm text-zinc-900 uppercase">{h.nombre_completo}</span>
                            <span className="text-[10px] font-mono bg-zinc-900 text-amber-400 px-2 py-0.5 rounded">
                              Día {Math.min(25, diasTranscurridos)} de 25 ({pct25}%)
                            </span>
                            <span
                              className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                                isAccepted
                                  ? 'bg-emerald-600 text-white'
                                  : isReturned
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-purple-600 text-white'
                              }`}
                            >
                              {isAccepted
                                ? '✓ ACEPTADO DEFINITIVO (25 DÍAS CUMPLIDOS)'
                                : isReturned
                                ? '↩ REGRESADO A PUESTO ANTERIOR'
                                : '⏱️ EN PRUEBA DE 25 DÍAS'}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-600 mt-1">
                            En prueba para: <strong className="text-zinc-900">{h.puesto_asignado}</strong> (
                            <strong>{h.departamento_asignado}</strong>) &bull; Puesto anterior reservado:{' '}
                            <strong className="text-amber-800">
                              {h.puesto_origen || 'Peón General'} ({h.departamento_origen || 'Origen'})
                            </strong>{' '}
                            {esPeonAnterior ? (
                              <span className="inline-block ml-1 px-2 py-0.2 rounded bg-zinc-200 text-zinc-800 text-[10px] font-black">
                                🏁 Categoría Base / Peón (Cierra ciclo al aprobar)
                              </span>
                            ) : (
                              <span className="inline-block ml-1 px-2 py-0.2 rounded bg-amber-100 text-amber-900 text-[10px] font-black">
                                🔄 Categoría Escalafonable (Acreditable para nueva postulación)
                              </span>
                            )}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEvaluatingItem(h)
                              setEvalForm({
                                calificacion: h.calificacion || 9.5,
                                dictamen: h.dictamen || 'Aprobado Definitivo en el Puesto',
                                comentarios_desempeno:
                                  h.comentarios_desempeno ||
                                  'Cumplió satisfactoriamente los 25 días de prueba operativa y seguridad.',
                                fecha_fin: h.fecha_fin || new Date().toISOString().split('T')[0],
                              })
                            }}
                            className="px-3.5 py-2 bg-zinc-900 hover:bg-black text-amber-400 font-black text-xs rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Star className="w-3.5 h-3.5" />
                            <span>Registrar Evaluación / Dictamen Día 25</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setDominoCycleDecisionModal({
                                histItem: h,
                                puestoLiberado: h.puesto_origen || 'Peón General',
                                deptoLiberado: h.departamento_origen || 'Planta de Beneficio',
                                subDeptoLiberado: h.sub_departamento_origen || h.departamento_origen || 'General',
                                esVacantePeonBase: esPeonAnterior,
                              })
                            }
                            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                          >
                            <Layers className="w-3.5 h-3.5" />
                            <span>
                              {esPeonAnterior
                                ? '🏁 Liberar Vacante / Cerrar Ciclo (Peón)'
                                : '🔄 Liberar Vacante Anterior a Postulación'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Barra de Progreso de 25 Días */}
                      <div className="w-full bg-zinc-200 h-2.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-500 ${
                            isAccepted ? 'bg-emerald-600' : isReturned ? 'bg-rose-600' : 'bg-purple-600'
                          }`}
                          style={{ width: `${isAccepted ? 100 : pct25}%` }}
                        />
                      </div>

                      {/* 4 Hitos de la Línea del Tiempo */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                        {milestones.map((m) => (
                          <div
                            key={m.day}
                            className={`p-3 rounded-xl border ${
                              m.reached
                                ? 'bg-white border-emerald-300 shadow-2xs'
                                : 'bg-zinc-100/70 border-zinc-200 opacity-75'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-black text-zinc-900 text-[11px]">{m.label}</span>
                              <span
                                className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${
                                  m.reached ? 'bg-emerald-100 text-emerald-800' : 'bg-zinc-200 text-zinc-600'
                                }`}
                              >
                                {m.reached ? '✓ Cumplido' : 'Pendiente'}
                              </span>
                            </div>
                            <p className="text-[10px] text-zinc-600 mt-1">{m.desc}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="text-xs text-zinc-400">
                Cuando un trabajador concluye sus firmas y entra a su periodo de prueba de 25 días, aquí aparece su Línea del Tiempo de Evaluaciones.
              </p>
            )}
          </div>

          {/* Tabla de Historial de Dónde Estuvo, Cuántos Días Estuvo y Calificación del Departamento */}
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-hidden">
            <div className="p-4 bg-zinc-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-black uppercase text-amber-400">
                  Historial de Estancia por Departamento, Conteo de Días y Calificación de Desempeño
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Registro histórico de cada movimiento, cuántos días permaneció en el puesto y la calificación otorgada por el departamento asignado.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-zinc-200 text-xs">
                <thead className="bg-zinc-50 text-zinc-600 uppercase text-[10px] font-black">
                  <tr>
                    <th className="px-4 py-3 text-left">Trabajador</th>
                    <th className="px-4 py-3 text-left">Puesto / Área Anterior</th>
                    <th className="px-4 py-3 text-left">Departamento y Puesto Asignado</th>
                    <th className="px-4 py-3 text-left">Fechas y Días en el Puesto</th>
                    <th className="px-4 py-3 text-left">Calificación Depto (1-10)</th>
                    <th className="px-4 py-3 text-right">Evaluar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {historial.map((h) => {
                    const diasCalculados = diffDaysInclusive(
                      h.fecha_inicio,
                      h.fecha_fin || new Date().toISOString().split('T')[0]
                    )
                    return (
                      <tr key={h.id_historial} className="hover:bg-zinc-50">
                        <td className="px-4 py-3.5">
                          <div className="font-black text-zinc-900">{h.nombre_completo}</div>
                          <div className="text-[10px] font-mono text-zinc-400">#{h.numero_empleado || 'S/N'}</div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-bold text-zinc-700">{h.puesto_origen || 'N/A'}</div>
                          <div className="text-[11px] text-zinc-500">
                            {h.departamento_origen} {h.sub_departamento_origen ? `(${h.sub_departamento_origen})` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-black text-zinc-900">{h.puesto_asignado}</div>
                          <div className="text-[11px] text-amber-700 font-bold">
                            {h.departamento_asignado} {h.sub_departamento_asignado ? `• ${h.sub_departamento_asignado}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="font-mono font-black text-sm text-zinc-900">{diasCalculados} días</span>
                          <div className="text-[10px] text-zinc-500">
                            Desde {formatShortDate(h.fecha_inicio)} {h.fecha_fin ? `al ${formatShortDate(h.fecha_fin)}` : '(Activo)'}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          {h.calificacion ? (
                            <div>
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-100 text-amber-900 font-black text-xs border border-amber-300">
                                ⭐ {h.calificacion} / 10
                              </span>
                              <div className="text-[10px] font-bold text-zinc-700 mt-1">{h.dictamen}</div>
                              {h.comentarios_desempeno && (
                                <div className="text-[10px] text-zinc-500 italic">{h.comentarios_desempeno}</div>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-zinc-400 italic">Pendiente de calificar por el área</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setEvaluatingItem(h)
                              setEvalForm({
                                calificacion: h.calificacion || 9.0,
                                dictamen: h.dictamen || 'Aprobado Definitivo en el Puesto',
                                comentarios_desempeno: h.comentarios_desempeno || '',
                                fecha_fin: h.fecha_fin || '',
                              })
                            }}
                            className="px-3 py-1.5 bg-zinc-900 hover:bg-black text-amber-400 font-black text-xs rounded-xl inline-flex items-center gap-1"
                          >
                            <Star className="w-3.5 h-3.5" />
                            <span>Calificar</span>
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                  {historial.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-6 py-10 text-center text-zinc-400">
                        Aún no hay movimientos ejecutados en el historial de estancia.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Directorio de Encargados Únicos que Agrupan Varios Sub-departamentos */}
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black uppercase text-zinc-900">
                  Encargados Únicos Multi-Subdepartamento (Enrutamiento de Correos y Autorizaciones)
                </h3>
                <p className="text-xs text-zinc-500">
                  Cuando una sola persona es encargada de varios departamentos y sub-departamentos juntos, el sistema concentra y envía los correos a su cuenta única.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEncargadoModal(true)}
                className="px-4 py-2 bg-zinc-900 text-amber-400 font-black text-xs rounded-xl shrink-0"
              >
                + Agregar Encargado Multi-Área
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {encargados.map((enc, idx) => (
                <div key={enc.id_encargado || idx} className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-black text-sm text-zinc-900">{enc.nombre_encargado}</p>
                      <p className="text-xs font-mono text-blue-700 font-bold">{enc.correo_encargado}</p>
                    </div>
                    <span className="text-[10px] font-black uppercase bg-zinc-900 text-amber-400 px-2.5 py-0.5 rounded">
                      {enc.departamento_principal}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {(enc.sub_departamentos || []).map((sub: string, i: number) => (
                      <span
                        key={i}
                        className="text-[10px] font-bold bg-white border border-zinc-300 text-zinc-700 px-2 py-0.5 rounded-md"
                      >
                        • {sub}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bitácora en Vivo de Avisos y Notificaciones Enviadas */}
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-hidden">
            <div className="p-4 bg-zinc-50 border-b border-zinc-200 font-black text-xs uppercase text-zinc-700 flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-500" />
              <span>Bitácora de Avisos y Correos entre Sindicato, RH, Mina y Departamentos ({notificaciones.length})</span>
            </div>
            <div className="divide-y divide-zinc-100 max-h-80 overflow-y-auto">
              {notificaciones.map((n) => (
                <div key={n.id_notificacion} className="p-4 text-xs space-y-1 hover:bg-zinc-50">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-zinc-900">{n.asunto}</span>
                    <span className="text-[10px] font-mono text-zinc-400">
                      {new Date(n.creado_el).toLocaleString('es-MX')}
                    </span>
                  </div>
                  <p className="text-zinc-600">{n.mensaje}</p>
                  <p className="text-[10px] text-zinc-400">
                    De: <strong>{n.remitente}</strong> → Para: <strong>{n.destinatarios}</strong>
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 1: ABRIR NUEVA VACANTE + CONVOCATORIA DE 10 DÍAS
         ===================================================================== */}
      {showVacanteModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-zinc-200">
            <div className="bg-zinc-900 text-white p-5 flex justify-between items-center">
              <h3 className="font-black text-sm uppercase text-amber-400">
                Abrir Vacante y Publicar Convocatoria (10 Días)
              </h3>
              <button onClick={() => setShowVacanteModal(false)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateVacante} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">Puesto Vacante</label>
                <input
                  required
                  value={vacanteForm.puesto_vacante}
                  onChange={(e) => setVacanteForm({ ...vacanteForm, puesto_vacante: e.target.value })}
                  placeholder="Ej. Ayudante de Perforista"
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2.5 font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-black uppercase text-zinc-600 mb-1">Departamento Destino</label>
                  <input
                    required
                    value={vacanteForm.departamento_destino}
                    onChange={(e) => setVacanteForm({ ...vacanteForm, departamento_destino: e.target.value })}
                    placeholder="Ej. Mina"
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-black uppercase text-zinc-600 mb-1">Sub-departamento / Área</label>
                  <input
                    value={vacanteForm.sub_departamento_destino}
                    onChange={(e) => setVacanteForm({ ...vacanteForm, sub_departamento_destino: e.target.value })}
                    placeholder="Ej. Perforación y Voladura"
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-black uppercase text-zinc-600 mb-1">Plazas Libres</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={vacanteForm.plazas_totales}
                    onChange={(e) => setVacanteForm({ ...vacanteForm, plazas_totales: Number(e.target.value) })}
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-black uppercase text-zinc-600 mb-1">Fecha Apertura</label>
                  <input
                    type="date"
                    required
                    value={vacanteForm.fecha_apertura}
                    onChange={(e) => setVacanteForm({ ...vacanteForm, fecha_apertura: e.target.value })}
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-black uppercase text-zinc-600 mb-1">Días Inscripción</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={vacanteForm.dias_convocatoria}
                    onChange={(e) => setVacanteForm({ ...vacanteForm, dias_convocatoria: Number(e.target.value) })}
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">Requisitos para el Boletín</label>
                <textarea
                  rows={2}
                  value={vacanteForm.requisitos}
                  onChange={(e) => setVacanteForm({ ...vacanteForm, requisitos: e.target.value })}
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2"
                />
              </div>

              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">
                  Plan de Avance / Capacitación del Departamento
                </label>
                <input
                  value={vacanteForm.plan_avance_departamento}
                  onChange={(e) => setVacanteForm({ ...vacanteForm, plan_avance_departamento: e.target.value })}
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-100">
                <button type="button" onClick={() => setShowVacanteModal(false)} className="px-4 py-2 font-bold text-zinc-500">
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingVacante}
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-black font-black rounded-xl shadow"
                >
                  {savingVacante ? 'Publicando...' : 'Publicar Convocatoria (10 Días)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: INSCRIBIR TRABAJADOR A LA CONVOCATORIA
         ===================================================================== */}
      {showInscribirModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full overflow-hidden shadow-2xl border border-zinc-200 max-h-[92vh] flex flex-col">
            <div className="bg-zinc-900 text-white p-5 flex justify-between items-center shrink-0">
              <h3 className="font-black text-sm uppercase text-amber-400">
                Inscribir Postulante a Convocatoria Sindical
              </h3>
              <button onClick={() => setShowInscribirModal(false)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleInscribirPostulante} className="p-6 space-y-3.5 overflow-y-auto text-xs">
              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">
                  Seleccionar de la Base de Datos de Empleados (Opcional — Auto-llena datos)
                </label>
                <select
                  value={inscribirForm.id_empleado}
                  onChange={(e) => handleSelectEmpleadoForInscripcion(e.target.value)}
                  className="w-full border border-amber-300 bg-amber-50/50 rounded-xl px-3 py-2 font-bold"
                >
                  <option value="">-- Captura manual o elige un empleado del catálogo --</option>
                  {empleadosCatalog.map((emp) => (
                    <option key={emp.id_empleado} value={emp.id_empleado}>
                      {emp.nombre} {emp.apellido_paterno} {emp.apellido_materno || ''} (#{emp.numero_empleado || 'S/N'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-black uppercase text-zinc-600 mb-1">Nombre Completo del Trabajador</label>
                  <input
                    required
                    value={inscribirForm.nombre_completo}
                    onChange={(e) => setInscribirForm({ ...inscribirForm, nombre_completo: e.target.value })}
                    placeholder="Nombre y Apellidos"
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-black uppercase text-zinc-600 mb-1">Fecha de Inscripción</label>
                  <input
                    type="date"
                    required
                    value={inscribirForm.fecha_inscripcion}
                    onChange={(e) => setInscribirForm({ ...inscribirForm, fecha_inscripcion: e.target.value })}
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-black uppercase text-zinc-600 mb-1">Departamento Actual</label>
                  <input
                    required
                    value={inscribirForm.departamento_actual}
                    onChange={(e) => setInscribirForm({ ...inscribirForm, departamento_actual: e.target.value })}
                    placeholder="Ej. Planta de Beneficio"
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-black uppercase text-zinc-600 mb-1">Sub-departamento Actual</label>
                  <input
                    value={inscribirForm.sub_departamento_actual}
                    onChange={(e) => setInscribirForm({ ...inscribirForm, sub_departamento_actual: e.target.value })}
                    placeholder="Ej. Trituración / Molienda"
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-black uppercase text-zinc-600 mb-1">Puesto Actual</label>
                  <input
                    required
                    value={inscribirForm.puesto_actual}
                    onChange={(e) => setInscribirForm({ ...inscribirForm, puesto_actual: e.target.value })}
                    placeholder="Ej. Peón General / Ayudante"
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-black uppercase text-zinc-600 mb-1">Puesto al que se Postula</label>
                  <input
                    required
                    value={inscribirForm.puesto_postulado}
                    onChange={(e) => setInscribirForm({ ...inscribirForm, puesto_postulado: e.target.value })}
                    placeholder="Ej. Ayudante de Perforista"
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-bold text-amber-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-black uppercase text-zinc-600 mb-1">Teléfono Celular</label>
                  <input
                    value={inscribirForm.celular}
                    onChange={(e) => setInscribirForm({ ...inscribirForm, celular: e.target.value })}
                    placeholder="Ej. 618 123 4567"
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-black uppercase text-zinc-600 mb-1">Años de Antigüedad (Escalafón)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    required
                    value={inscribirForm.anos_antiguedad}
                    onChange={(e) => setInscribirForm({ ...inscribirForm, anos_antiguedad: Number(e.target.value) })}
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-mono font-bold"
                  />
                </div>
              </div>

              {/* 3 Checkboxes solicitados */}
              <div className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200 space-y-2.5">
                <span className="text-[10px] font-black uppercase text-zinc-500 block">
                  Factores de Experiencia y Capacitación (Tildar opciones):
                </span>

                <label className="flex items-center gap-2.5 font-bold text-zinc-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inscribirForm.tiene_anos_experiencia}
                    onChange={(e) => setInscribirForm({ ...inscribirForm, tiene_anos_experiencia: e.target.checked })}
                    className="w-4 h-4 rounded border-zinc-300 text-amber-500"
                  />
                  <span>1. ¿Tiene años de experiencia general en mina?</span>
                </label>

                <label className="flex items-center gap-2.5 font-bold text-zinc-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inscribirForm.tiene_experiencia_puesto}
                    onChange={(e) => setInscribirForm({ ...inscribirForm, tiene_experiencia_puesto: e.target.checked })}
                    className="w-4 h-4 rounded border-zinc-300 text-amber-500"
                  />
                  <span>2. ¿Tiene experiencia directa en el puesto al que se postula?</span>
                </label>

                <label className="flex items-center gap-2.5 font-bold text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inscribirForm.requiere_capacitacion_previa}
                    onChange={(e) => setInscribirForm({ ...inscribirForm, requiere_capacitacion_previa: e.target.checked })}
                    className="w-4 h-4 rounded border-zinc-300 text-amber-500"
                  />
                  <span>3. ¿Requiere capacitación previa / adiestramiento antes de titularidad?</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-100">
                <button type="button" onClick={() => setShowInscribirModal(false)} className="px-4 py-2 font-bold text-zinc-500">
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingInscripcion}
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-black font-black rounded-xl shadow"
                >
                  {savingInscripcion ? 'Inscribiendo...' : 'Registrar Inscripción'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 3: REPROGRAMAR FECHA CUANDO DEPTO ORIGEN CONTESTA QUE NO
         ===================================================================== */}
      {reprogramTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-zinc-200">
            <div className="bg-rose-900 text-white p-5 flex justify-between items-center">
              <h3 className="font-black text-sm uppercase">
                No Disponible en Fecha • Planear Nueva Fecha
              </h3>
              <button onClick={() => setReprogramTarget(null)} className="text-rose-200 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <p className="text-zinc-700">
                El departamento <strong>{reprogramTarget.departamento_actual}</strong> indica que no puede liberar a{' '}
                <strong>{reprogramTarget.nombre_completo}</strong> en la fecha inicial. Define el motivo y la nueva fecha tentativa para avisar de vuelta a{' '}
                <strong>{currentVacante?.departamento_destino || 'Mina'}</strong>:
              </p>

              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">Nueva Fecha Propuesta</label>
                <input
                  type="date"
                  value={reprogramDate}
                  onChange={(e) => setReprogramDate(e.target.value)}
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-mono font-bold"
                />
              </div>

              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">Motivo / Observación del Departamento</label>
                <input
                  value={reprogramNote}
                  onChange={(e) => setReprogramNote(e.target.value)}
                  placeholder="Ej. Cierre de mantenimiento en trituración, se libera el lunes..."
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setReprogramTarget(null)} className="px-4 py-2 font-bold text-zinc-500">
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => handleOriginDepartmentResponse(reprogramTarget, 'NO', reprogramNote, reprogramDate)}
                  className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-black rounded-xl"
                >
                  Confirmar NO y Enviar Nueva Fecha
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 4: CALIFICAR DESEMPEÑO Y ESTANCIA POR EL DEPARTAMENTO ASIGNADO
         ===================================================================== */}
      {evaluatingItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-zinc-200">
            <div className="bg-zinc-900 text-white p-5 flex justify-between items-center">
              <h3 className="font-black text-sm uppercase text-amber-400">
                Calificar Desempeño en Departamento Asignado
              </h3>
              <button onClick={() => setEvaluatingItem(null)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEvaluation} className="p-6 space-y-4 text-xs">
              <div>
                <p className="font-black text-sm text-zinc-900">{evaluatingItem.nombre_completo}</p>
                <p className="text-zinc-500">
                  Puesto asignado: <strong>{evaluatingItem.puesto_asignado}</strong> en{' '}
                  <strong>{evaluatingItem.departamento_asignado}</strong>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-black uppercase text-zinc-600 mb-1">Calificación (1 a 10)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={1}
                    max={10}
                    required
                    value={evalForm.calificacion}
                    onChange={(e) => setEvalForm({ ...evalForm, calificacion: Number(e.target.value) })}
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-mono font-black text-base"
                  />
                </div>
                <div>
                  <label className="block font-black uppercase text-zinc-600 mb-1">Fecha Corte / Término</label>
                  <input
                    type="date"
                    value={evalForm.fecha_fin}
                    onChange={(e) => setEvalForm({ ...evalForm, fecha_fin: e.target.value })}
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">Dictamen del Departamento</label>
                <select
                  value={evalForm.dictamen}
                  onChange={(e) => setEvalForm({ ...evalForm, dictamen: e.target.value })}
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                >
                  <option value="En Periodo de Prueba / Capacitación">En Periodo de Prueba / Capacitación</option>
                  <option value="Aprobado Definitivo en el Puesto">✓ Aprobado Definitivo en el Puesto (Titularidad)</option>
                  <option value="Regresado a Puesto Anterior">↩ Regresado a Puesto Anterior (No acreditó / Libera vacante)</option>
                  <option value="Promovido a Siguiente Categoría">⬆ Promovido a Siguiente Categoría</option>
                </select>
              </div>

              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">Comentarios de Desempeño</label>
                <textarea
                  rows={2}
                  value={evalForm.comentarios_desempeno}
                  onChange={(e) => setEvalForm({ ...evalForm, comentarios_desempeno: e.target.value })}
                  placeholder="Observaciones del jefe de área sobre seguridad, operación y aprendizaje..."
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-100">
                <button type="button" onClick={() => setEvaluatingItem(null)} className="px-4 py-2 font-bold text-zinc-500">
                  Cancelar
                </button>
                <button type="submit" className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-black font-black rounded-xl shadow">
                  Guardar Calificación
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 5: AGREGAR ENCARGADO ÚNICO MULTI-SUBDEPARTAMENTO
         ===================================================================== */}
      {showEncargadoModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-zinc-200">
            <div className="bg-zinc-900 text-white p-5 flex justify-between items-center">
              <h3 className="font-black text-sm uppercase text-amber-400">
                Vincular Encargado a Varios Sub-departamentos
              </h3>
              <button onClick={() => setShowEncargadoModal(false)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEncargado} className="p-6 space-y-3.5 text-xs">
              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">Nombre del Encargado / Jefe</label>
                <input
                  required
                  value={encargadoForm.nombre_encargado}
                  onChange={(e) => setEncargadoForm({ ...encargadoForm, nombre_encargado: e.target.value })}
                  placeholder="Ej. Ing. Roberto Salazar"
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                />
              </div>
              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">Correo Electrónico (Recibirá los avisos)</label>
                <input
                  type="email"
                  required
                  value={encargadoForm.correo_encargado}
                  onChange={(e) => setEncargadoForm({ ...encargadoForm, correo_encargado: e.target.value })}
                  placeholder="correo.real@grupobacis.com"
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">Departamento Principal</label>
                <input
                  required
                  value={encargadoForm.departamento_principal}
                  onChange={(e) => setEncargadoForm({ ...encargadoForm, departamento_principal: e.target.value })}
                  placeholder="Ej. Planta de Beneficio"
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2 font-bold"
                />
              </div>
              <div>
                <label className="block font-black uppercase text-zinc-600 mb-1">
                  Sub-departamentos bajo su cargo (Separados por coma)
                </label>
                <textarea
                  rows={2}
                  required
                  value={encargadoForm.sub_departamentos_csv}
                  onChange={(e) => setEncargadoForm({ ...encargadoForm, sub_departamentos_csv: e.target.value })}
                  placeholder="Ej. Trituración, Molienda, Flotación, Espesadores, Jales"
                  className="w-full border border-zinc-300 rounded-xl px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-100">
                <button type="button" onClick={() => setShowEncargadoModal(false)} className="px-4 py-2 font-bold text-zinc-500">
                  Cancelar
                </button>
                <button type="submit" className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-black font-black rounded-xl">
                  Guardar Encargado
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 6: CREDENCIALES SINCRONIZADAS DE AUTORIZADORES OFICIALES
         ===================================================================== */}
      {seededAuthModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full overflow-hidden shadow-2xl border border-zinc-200">
            <div className="bg-zinc-950 text-white p-5 flex justify-between items-center border-b-4 border-amber-500">
              <div>
                <span className="text-[10px] font-mono uppercase text-amber-400 block">GRUPO MINERO BACÍS • ESCALAFÓN</span>
                <h3 className="font-black text-sm uppercase">
                  Cuentas de Autorizadores Oficiales Sincronizadas
                </h3>
              </div>
              <button onClick={() => setSeededAuthModal(null)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <p className="text-zinc-600">
                Cada titular puede iniciar sesión con su propio usuario para recibir alertas, aprobar su etapa con candado activo y consultar el simulador:
              </p>
              <div className="space-y-2.5">
                {seededAuthModal.map((acc: any, idx: number) => (
                  <div key={idx} className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-black uppercase bg-zinc-900 text-amber-400 px-2 py-0.5 rounded">
                        {acc.rol}
                      </span>
                      <p className="font-black text-zinc-900 mt-1">{acc.nombre}</p>
                      <p className="font-mono text-zinc-700">
                        Correo: <strong>{acc.email}</strong> • Clave: <strong>{acc.password}</strong>
                      </p>
                    </div>
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-1 rounded-lg">
                      {acc.status}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => {
                    const text = seededAuthModal
                      .map((a: any) => `${a.rol} (${a.nombre}): ${a.email} / ${a.password}`)
                      .join('\n')
                    navigator.clipboard?.writeText(text)
                    alert('📋 Credenciales copiadas al portapapeles.')
                  }}
                  className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 font-black rounded-xl inline-flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar Todas</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSeededAuthModal(null)}
                  className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-black font-black rounded-xl"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* =====================================================================
          MODAL 7: DECISIÓN DE VACANTE LIBERADA AL ACREDITAR LOS 25 DÍAS DE PRUEBA
          (¿ACREDITABLE PARA NUEVA POSTULACIÓN O VACANTE DE PEÓN / CIERRE DE CICLO?)
         ===================================================================== */}
      {dominoCycleDecisionModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border-2 border-emerald-400">
            <div className="bg-zinc-950 text-white p-5 flex justify-between items-center border-b-4 border-emerald-500">
              <div>
                <span className="text-[10px] font-mono uppercase text-emerald-400 block">
                  PASO 6 • PRUEBA DE 25 DÍAS ACREDITADA • AVISO A RH LOCAL Y DIRECCIÓN DE RH
                </span>
                <h3 className="font-black text-sm uppercase">
                  Liberación Automática de Vacante Anterior: ¿Nueva Postulación o Cierre de Ciclo?
                </h3>
              </div>
              <button onClick={() => setDominoCycleDecisionModal(null)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-1">
                <p className="font-black text-sm">
                  ✅ {dominoCycleDecisionModal.histItem?.nombre_completo} fue aceptado tras sus 25 días de prueba en{' '}
                  {dominoCycleDecisionModal.histItem?.puesto_asignado}.
                </p>
                <p>
                  En automático queda libre su puesto anterior de{' '}
                  <strong>{dominoCycleDecisionModal.puestoLiberado}</strong> en el departamento de{' '}
                  <strong>{dominoCycleDecisionModal.deptoLiberado}</strong>.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200 space-y-1.5">
                <span className="text-[10px] font-black uppercase text-zinc-500 block">
                  Diagnóstico Automático para RH Local ({reglas.jefe_rh_unidad_nombre}) y Dirección de RH ({reglas.supt_rh_corporativo_nombre}):
                </span>
                {dominoCycleDecisionModal.esVacantePeonBase ? (
                  <p className="text-zinc-800 font-bold">
                    🏁 El puesto liberado (<strong>{dominoCycleDecisionModal.puestoLiberado}</strong>) es de categoría base (<strong>Peón / Ayudante General</strong>). Ya puedes <strong>cerrar el ciclo de escalafón</strong> (o abrir convocatoria si deseas concursarlo).
                  </p>
                ) : (
                  <p className="text-zinc-800 font-bold">
                    🔄 El puesto liberado (<strong>{dominoCycleDecisionModal.puestoLiberado}</strong>) es una categoría escalafonable. Es <strong>acreditable para una nueva postulación</strong> (pasa a autorización de Dirección de RH para publicarse).
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => handleConfirmDominoCycleDecision('ABRIR_POSTULACION')}
                  className="w-full py-3 px-4 rounded-2xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs flex items-center justify-between cursor-pointer shadow"
                >
                  <span>🔄 1. Sí es Acreditable para Postulación — Abrir Nueva Vacante de Escalafón</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => handleConfirmDominoCycleDecision('CERRAR_CICLO_PEON')}
                  className="w-full py-3 px-4 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-emerald-400 font-black text-xs flex items-center justify-between cursor-pointer shadow"
                >
                  <span>🏁 2. Es Vacante de Peón / Base — Cerrar el Ciclo de Escalafón</span>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
