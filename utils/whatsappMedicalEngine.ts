import { createClient, SupabaseClient } from '@supabase/supabase-js'

const GEMINI_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
  'gemini-2.5-flash-lite',
  'gemini-3-flash-preview',
]

export interface WhatsAppUserProfile {
  authorized: boolean
  source: 'USUARIOS_APP_WEB' | 'NO_REGISTRADO'
  nombre: string
  rol: 'ADMIN_MEDICO' | 'JEFE_DEPARTAMENTO' | 'TRABAJADOR' | 'BLOQUEADO'
  rolOriginal?: string
  departamento: string
  telefono: string
}

type MemoryTurn = { role: 'user' | 'model'; text: string }
type MemorySession = { updatedAt: number; lastPersonName: string; turns: MemoryTurn[] }
const conversationMemory = new Map<string, MemorySession>()
const MEMORY_TTL_MS = 25 * 60 * 1000

function getSession(senderPhone: string): MemorySession {
  const key = cleanPhoneDigits(senderPhone).slice(-10) || cleanPhoneDigits(senderPhone)
  const existing = conversationMemory.get(key)
  if (!existing || Date.now() - existing.updatedAt > MEMORY_TTL_MS) {
    const fresh: MemorySession = { updatedAt: Date.now(), lastPersonName: '', turns: [] }
    conversationMemory.set(key, fresh)
    return fresh
  }
  return existing
}

function recordTurn(session: MemorySession, userText: string, replyText: string, matchedPersonName?: string) {
  session.updatedAt = Date.now()
  if (matchedPersonName) session.lastPersonName = matchedPersonName
  session.turns.push({ role: 'user', text: String(userText || '').slice(0, 300) })
  session.turns.push({ role: 'model', text: String(replyText || '').slice(0, 450) })
  if (session.turns.length > 8) session.turns = session.turns.slice(-8)
}

export function getServiceSupabase(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export function normalizeText(str = ''): string {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function cleanPhoneDigits(raw = ''): string {
  return String(raw || '').replace(/@.*$/, '').replace(/\D/g, '')
}

export function phoneMatches(phoneA = '', phoneB = ''): boolean {
  const a = cleanPhoneDigits(phoneA)
  const b = cleanPhoneDigits(phoneB)
  if (!a || !b) return false
  if (a === b) return true
  const tailA = a.length >= 10 ? a.slice(-10) : a
  const tailB = b.length >= 10 ? b.slice(-10) : b
  return tailA.length === 10 && tailA === tailB
}

export function formatFechaDMY(dateStr?: string | null): string {
  if (!dateStr) return 'Pendiente'
  const s = String(dateStr).split('T')[0]
  const parts = s.split('-')
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`
  return s
}

function classifyPase(p: any): string {
  const parentesco = String(p?.parentesco || p?.pacientes?.parentesco || '').toUpperCase().trim()
  const acomp = String(p?.acompanante || '').toUpperCase().trim()
  const isTitular =
    !parentesco ||
    parentesco === 'TITULAR' ||
    parentesco.includes('TITULAR') ||
    parentesco.includes('ELLA MISMA') ||
    parentesco.includes('EL MISMO') ||
    parentesco.includes('MISMO TRABAJADOR') ||
    parentesco === 'TRABAJADOR'

  const isFamiliar =
    parentesco.includes('HIJ') ||
    parentesco.includes('ESPOS') ||
    parentesco.includes('MADRE') ||
    parentesco.includes('PADRE') ||
    parentesco.includes('CONCUBIN') ||
    parentesco.includes('FAMILIAR') ||
    (parentesco.includes('ACOMPAÑANTE') && !parentesco.includes('EL MISMO') && !parentesco.includes('ELLA MISMA'))

  const isAcompanante =
    !isTitular &&
    (Boolean(p?.es_acompanante) ||
      isFamiliar ||
      (acomp && acomp !== 'NO' && acomp !== 'NO REQUIERE' && !acomp.includes('EL MISMO') && !acomp.includes('ELLA MISMA')))

  return isAcompanante ? 'Acompañante Médico' : 'Pase Médico (Titular)'
}

function isPaseVigente(p: any): boolean {
  const todayStr = new Date().toISOString().split('T')[0]
  const est = String(p?.estatus || '').toUpperCase().trim()
  if (est === 'CERRADO' || est === 'CONCLUIDO' || est === 'RETORNADO' || est === 'CANCELADO') return false

  const cleanDate = (d: any) => (d ? String(d).split('T')[0] : '')
  const retorno = cleanDate(p?.fecha_retorno)
  if (retorno) return retorno >= todayStr

  const refDate =
    cleanDate(p?.fecha_cita) ||
    cleanDate(p?.fecha_consulta) ||
    cleanDate(p?.fecha_salida) ||
    cleanDate(p?.fecha_salida_unidad) ||
    cleanDate(p?.creado_el)

  if (!refDate) return false
  const diffDays = Math.floor(
    (new Date(todayStr + 'T12:00:00').getTime() - new Date(refDate + 'T12:00:00').getTime()) / 86400000
  )
  return diffDays <= 10
}

const STOPWORDS = new Set([
  'hola', 'buenas', 'buenos', 'dias', 'tardes', 'noches', 'oye', 'disculpa', 'por', 'favor', 'porfa',
  'donde', 'esta', 'estan', 'anda', 'ando', 'se', 'encuentra', 'ubica', 'ubicacion',
  'que', 'paso', 'pasa', 'con', 'del', 'de', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas',
  'al', 'a', 'en', 'mi', 'mis', 'su', 'sus', 'tu', 'tus', 'me', 'puedes', 'puede', 'decir', 'dime',
  'buscar', 'busca', 'buscame', 'checa', 'checame', 'revisa', 'ver', 'quiero', 'saber', 'info', 'informacion',
  'trabajador', 'empleado', 'persona', 'compa', 'companero', 'paciente', 'senor', 'sr', 'ing', 'lic', 'dr', 'doc',
  'tiene', 'tienen', 'saco', 'salio', 'fue', 'vino', 'hoy', 'ahora', 'actualmente', 'estatus',
  'pase', 'pases', 'medico', 'medicos', 'medica', 'clinica', 'doctor', 'hospital', 'consulta', 'consultas',
  'acompanante', 'reposo', 'incapacidad', 'si', 'no', 'o', 'y', 'para', 'sobre', 'como', 'cuanto', 'cuantos',
  'hay', 'queda', 'quedan', 'tenemos', 'existe', 'stock', 'inventario', 'farmacia', 'medicina', 'medicamento', 'medicamentos',
  'quincenal', 'quincenales', 'semanal', 'semanales', 'calendario', 'rol', 'roles', 'turno', 'turnos',
  'trabaja', 'trabajando', 'laborando', 'descanso', 'descansando', 'regresa', 'regresan', 'vuelve', 'toca', 'cuando',
  'vacante', 'vacantes', 'escalafon', 'convocatoria', 'puesto', 'cama', 'cuarto', 'campamento',
  'beneficiario', 'beneficiarios', 'beneficiaria', 'beneficiarias', 'familiar', 'familiares', 'familia',
  'esposa', 'esposo', 'conyuge', 'hijo', 'hija', 'hijos', 'hijas', 'madre', 'padre', 'parentesco',
  'seguro', 'derechohabiente', 'derechohabientes', 'registrado', 'registrada', 'registrados', 'registradas', 'quienes',
])

function isRealBeneficiaryRow(pac: any, empFullName = ''): boolean {
  if (!pac || !pac.nombre_completo) return false
  const par = normalizeText(pac.parentesco || '')
  if (
    par === 'titular' ||
    par === 'titular trabajador' ||
    par === 'trabajador' ||
    par === 'ella misma' ||
    par === 'el mismo' ||
    par === 'ello mismo' ||
    par === 'mismo trabajador'
  ) {
    return false
  }
  if (!par && empFullName) {
    const pNorm = normalizeText(pac.nombre_completo)
    const eNorm = normalizeText(empFullName)
    if (pNorm && pNorm === eNorm) return false
  }
  return true
}

function dedupeBeneficiaries(rows: any[], empFullName = ''): any[] {
  const seen = new Set<string>()
  const out: any[] = []
  for (const r of rows) {
    if (!isRealBeneficiaryRow(r, empFullName)) continue
    const key = normalizeText(r.nombre_completo || '')
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(r)
  }
  return out
}

function extractSearchTokens(text = ''): string[] {
  return normalizeText(text)
    .split(' ')
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t))
}

function getEmpFullName(emp: any): string {
  if (!emp) return ''
  return `${emp.nombre || ''} ${emp.apellido_paterno || ''} ${emp.apellido_materno || ''}`.replace(/\s+/g, ' ').trim()
}

function matchesDepartmentScope(userProfile: WhatsAppUserProfile, empDept?: string | null): boolean {
  if (userProfile.rol === 'ADMIN_MEDICO' || userProfile.departamento === 'TODOS') return true
  const target = normalizeText(empDept || '')
  const allowedList = String(userProfile.departamento || '')
    .split(',')
    .map((d) => normalizeText(d))
    .filter(Boolean)
  if (allowedList.length === 0) return true
  return allowedList.some((a) => target.includes(a) || a.includes(target))
}

function parseRolPatternLocal(rolTipo?: string | null) {
  const raw = String(rolTipo || '').trim()
  const match = raw.match(/(\d+)\s*[xX×\/-]\s*(\d+)/)
  if (!match) return null
  const wt = Number(match[1])
  const rd = Number(match[2])
  if (wt <= 0 || rd <= 0) return null
  return { dias_trabajo: wt, dias_descanso: rd, tipo_rol: `${wt}x${rd}` }
}

function isQuincenalEmp(emp: any): boolean {
  const rawNomina = String(emp?.tipo_nomina || '').toUpperCase().trim()
  if (rawNomina.includes('QUINCENAL')) return true
  if (rawNomina.includes('SEMANAL')) return false
  const combined = `${emp?.puesto || ''} ${emp?.departamento || ''} ${emp?.empleado_adscripciones?.[0]?.cat_puestos?.puesto || ''} ${emp?.empleado_adscripciones?.[0]?.cat_departamentos?.departamento || ''}`.toUpperCase()
  const staffKeywords = [
    'SUPERINTENDENTE', 'GERENTE', 'DIRECTOR', 'SUBDIRECTOR', 'JEFE',
    'INGENIERO', 'COORDINADOR', 'SUPERVISOR', 'CONTADOR', 'MEDICO',
    'MÉDICO', 'ENCARGADO', 'AUXILIAR R.H.', 'ANALISTA', 'SISTEMAS', 'ADMINISTRADOR',
  ]
  return staffKeywords.some((k) => combined.includes(k))
}

function addDaysYMD(ymd: string, days: number): string {
  const d = new Date(ymd + 'T12:00:00')
  d.setDate(d.getDate() + days)
  return d.toISOString().split('T')[0]
}

function diffDaysYMD(laterYMD: string, earlierYMD: string): number {
  const a = new Date(laterYMD + 'T12:00:00').getTime()
  const b = new Date(earlierYMD + 'T12:00:00').getTime()
  return Math.round((a - b) / 86400000)
}

function computeEmployeeScheduleToday(emp: any) {
  const todayStr = new Date().toISOString().split('T')[0]
  const incidents = Array.isArray(emp?.empleado_incidencias) ? emp.empleado_incidencias : []
  const activeInc = incidents.find((inc: any) => {
    const s = inc.fecha_inicio ? String(inc.fecha_inicio).split('T')[0] : ''
    const e = inc.fecha_fin ? String(inc.fecha_fin).split('T')[0] : ''
    return s && e && todayStr >= s && todayStr <= e
  })

  if (activeInc) {
    const tipoInc = activeInc.cat_tipos_incidencia?.tipo_incidencia || 'Incidencia'
    const endStr = String(activeInc.fecha_fin).split('T')[0]
    const returnStr = addDaysYMD(endStr, 1)
    return {
      status: 'Incidencia' as const,
      esquemaLabel: tipoInc,
      dayInPhase: undefined as number | undefined,
      phaseTotal: undefined as number | undefined,
      nextTransitionLabel: `Regresa tras ${tipoInc.toLowerCase()} el ${formatFechaDMY(returnStr)}`,
    }
  }

  const roles = [...(emp?.empleado_roles || [])].sort(
    (a: any, b: any) => new Date(b.fecha_inicio).getTime() - new Date(a.fecha_inicio).getTime()
  )
  const turnos = [...(emp?.empleado_turnos || [])].sort(
    (a: any, b: any) => new Date(b.fecha_inicio).getTime() - new Date(a.fecha_inicio).getTime()
  )

  let activeRole = roles[0] || null
  const activeTurno = turnos[0] || null
  let mode: 'rol' | 'turno' | null = null
  if (activeRole && activeTurno) {
    mode = new Date(activeRole.fecha_inicio) >= new Date(activeTurno.fecha_inicio) ? 'rol' : 'turno'
  } else if (activeRole) {
    mode = 'rol'
  } else if (activeTurno) {
    mode = 'turno'
  } else if (emp?.rol_tipo && emp?.fecha_inicio_rol) {
    const parsed = parseRolPatternLocal(emp.rol_tipo)
    if (parsed) {
      activeRole = { fecha_inicio: emp.fecha_inicio_rol, cat_tipos_rol: parsed }
      mode = 'rol'
    }
  }

  if (mode === 'rol' && activeRole?.cat_tipos_rol && activeRole?.fecha_inicio) {
    const wt = Number(activeRole.cat_tipos_rol.dias_trabajo || 0)
    const rd = Number(activeRole.cat_tipos_rol.dias_descanso || 0)
    const tipoRol = activeRole.cat_tipos_rol.tipo_rol || `${wt}x${rd}`
    const startStr = String(activeRole.fecha_inicio).split('T')[0]
    const elapsed = diffDaysYMD(todayStr, startStr)
    const cycle = wt + rd

    if (elapsed < 0) {
      return {
        status: 'Sin Rol' as const,
        esquemaLabel: `${tipoRol} (${wt}x${rd})`,
        dayInPhase: undefined,
        phaseTotal: undefined,
        nextTransitionLabel: `Inicia su rol el ${formatFechaDMY(startStr)}`,
      }
    }

    if (cycle > 0 && wt > 0) {
      const dayInCycle = elapsed % cycle
      if (dayInCycle < wt) {
        const restDate = addDaysYMD(todayStr, wt - dayInCycle)
        return {
          status: 'Laborando' as const,
          esquemaLabel: `${tipoRol} (${wt}x${rd})`,
          dayInPhase: dayInCycle + 1,
          phaseTotal: wt,
          nextTransitionLabel: `Sale a descanso el ${formatFechaDMY(restDate)}`,
        }
      } else {
        const dayInRest = dayInCycle - wt
        const workDate = addDaysYMD(todayStr, rd - dayInRest)
        return {
          status: 'Descanso' as const,
          esquemaLabel: `${tipoRol} (${wt}x${rd})`,
          dayInPhase: dayInRest + 1,
          phaseTotal: rd,
          nextTransitionLabel: `Regresa a trabajar el ${formatFechaDMY(workDate)}`,
        }
      }
    }
  }

  if (mode === 'turno' && activeTurno) {
    const tName = activeTurno.turnos?.nombre || 'Turno Fijo'
    const dow = new Date(todayStr + 'T12:00:00').getDay()
    const nextDate = addDaysYMD(todayStr, dow === 0 ? 1 : 7 - dow)
    return {
      status: (dow === 0 ? 'Descanso' : 'Laborando') as 'Descanso' | 'Laborando',
      esquemaLabel: `Turno: ${tName}`,
      dayInPhase: undefined,
      phaseTotal: undefined,
      nextTransitionLabel: dow === 0 ? `Regresa a trabajar el ${formatFechaDMY(nextDate)}` : `Descansa el domingo ${formatFechaDMY(nextDate)}`,
    }
  }

  return {
    status: 'Sin Rol' as const,
    esquemaLabel: emp?.rol_tipo ? `${emp.rol_tipo} (falta fecha de inicio en Calendario)` : 'Sin rol asignado en Calendario',
    dayInPhase: undefined,
    phaseTotal: undefined,
    nextTransitionLabel: 'Sin fecha de inicio de rol capturada en /calendario',
  }
}

async function callGeminiText(apiKey: string, systemInstruction: string, userPrompt: string, maxOutputTokens = 440) {
  if (!apiKey) return { ok: false as const, error: 'Sin GEMINI_API_KEY' }
  let lastErr = ''
  for (const model of GEMINI_MODELS) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 8500)
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.45, maxOutputTokens },
        }),
      })
      clearTimeout(timer)
      const json: any = await res.json().catch(() => ({}))
      if (res.ok) {
        const text = (json?.candidates?.[0]?.content?.parts || [])
          .map((p: any) => p.text || '')
          .join('')
          .trim()
        if (text) return { ok: true as const, model, text }
      }
      lastErr = `${model} (${res.status})`
    } catch (e: any) {
      lastErr = `${model}: ${e?.message || 'timeout'}`
    }
  }
  return { ok: false as const, error: lastErr }
}

export async function resolveWhatsAppUser(
  supabase: SupabaseClient,
  senderPhone: string
): Promise<WhatsAppUserProfile> {
  const digits = cleanPhoneDigits(senderPhone)
  if (digits.length >= 10) {
    const last10 = digits.slice(-10)
    const [perfRes, deptRes] = await Promise.all([
      supabase
        .from('perfiles')
        .select('id, nombre_completo, rol, id_departamento, departamentos_autorizados, telefono_consultorio, cat_departamentos(departamento)'),
      supabase.from('cat_departamentos').select('id_departamento, departamento'),
    ])

    const deptNameById = new Map((deptRes.data || []).map((d: any) => [String(d.id_departamento), d.departamento]))
    const matched = (perfRes.data || []).find((u: any) => phoneMatches(u.telefono_consultorio || '', last10))

    if (matched) {
      const rolRaw = String(matched.rol || '').toUpperCase()
      let botRole: WhatsAppUserProfile['rol'] = 'JEFE_DEPARTAMENTO'
      if (
        rolRaw.includes('ADMIN') ||
        rolRaw.includes('RECURSOS HUMANOS') ||
        rolRaw.includes('RH') ||
        rolRaw.includes('MEDICO') ||
        rolRaw.includes('MÉDICO')
      ) {
        botRole = 'ADMIN_MEDICO'
      } else if (
        rolRaw.includes('JEFE') ||
        rolRaw.includes('SUPERINTENDENTE') ||
        rolRaw.includes('SUPERVISOR')
      ) {
        botRole = 'JEFE_DEPARTAMENTO'
      } else {
        botRole = 'TRABAJADOR'
      }

      const deptNames = new Set<string>()
      const catDep: any = matched.cat_departamentos
      const directDep = Array.isArray(catDep) ? catDep[0]?.departamento : catDep?.departamento
      if (directDep) deptNames.add(String(directDep).toUpperCase())
      if (matched.id_departamento && deptNameById.has(String(matched.id_departamento))) {
        deptNames.add(String(deptNameById.get(String(matched.id_departamento))).toUpperCase())
      }
      if (Array.isArray(matched.departamentos_autorizados)) {
        matched.departamentos_autorizados.forEach((dId: any) => {
          const name = deptNameById.get(String(dId))
          if (name) deptNames.add(String(name).toUpperCase())
        })
      }

      return {
        authorized: true,
        source: 'USUARIOS_APP_WEB',
        nombre: matched.nombre_completo || 'Usuario Sistema',
        rol: botRole,
        rolOriginal: matched.rol || botRole,
        departamento: botRole === 'ADMIN_MEDICO' ? 'TODOS' : deptNames.size > 0 ? Array.from(deptNames).join(', ') : 'TODOS',
        telefono: digits,
      }
    }
  }

  return {
    authorized: false,
    source: 'NO_REGISTRADO',
    nombre: 'No registrado',
    rol: 'BLOQUEADO',
    departamento: '',
    telefono: digits,
  }
}

async function fetchPasesWithRelations(supabase: SupabaseClient) {
  let res = await supabase
    .from('pases_medicos')
    .select(`
      *,
      empleados (id_empleado, numero_empleado, nombre, apellido_paterno, apellido_materno, puesto, departamento),
      pacientes (nombre_completo, parentesco),
      clinica_destino:cat_clinicas!pases_medicos_id_clinica_destino_fkey (nombre)
    `)
    .order('creado_el', { ascending: false })
    .limit(200)

  if (res.error) {
    res = await supabase
      .from('pases_medicos')
      .select(`
        *,
        empleados (id_empleado, numero_empleado, nombre, apellido_paterno, apellido_materno, puesto, departamento),
        pacientes (nombre_completo, parentesco)
      `)
      .order('creado_el', { ascending: false })
      .limit(200)
  }
  return res.data || []
}

async function handlePasesVigentes(supabase: SupabaseClient, userProfile: WhatsAppUserProfile): Promise<string> {
  const allPases = await fetchPasesWithRelations(supabase)
  let vigentes = allPases.filter((p: any) => isPaseVigente(p))

  if (userProfile.rol === 'JEFE_DEPARTAMENTO') {
    vigentes = vigentes.filter(
      (p: any) =>
        p.compartido_departamentos !== false &&
        matchesDepartmentScope(userProfile, p.empleados?.departamento || '')
    )
  }

  if (vigentes.length === 0) {
    const scopeTxt = userProfile.rol === 'JEFE_DEPARTAMENTO' ? `en *${userProfile.departamento}*` : `en la unidad`
    return `✅ No hay pases médicos vigentes activos hoy ${scopeTxt}.`
  }

  const lines = [
    `🏥 *PASES MÉDICOS VIGENTES HOY (${vigentes.length})*`,
    userProfile.rol === 'JEFE_DEPARTAMENTO' ? `🏢 Área: *${userProfile.departamento}*` : `🌐 Vista general de Clínica`,
    ``,
  ]

  vigentes.slice(0, 12).forEach((p: any, idx: number) => {
    const empName = p.empleados ? getEmpFullName(p.empleados) : p.pacientes?.nombre_completo || 'Trabajador'
    const depto = p.empleados?.departamento || 'Sin depto'
    const tipo = classifyPase(p)
    const destino = p.clinica_destino?.nombre || p.unidad_se_refiere || 'Atención médica externa'
    const salida = formatFechaDMY(p.fecha_salida || p.fecha_salida_unidad || p.creado_el)
    const retorno = formatFechaDMY(p.fecha_retorno)
    lines.push(
      `*${idx + 1}. ${empName}* (${depto})\n` +
        `   • Tipo: *${tipo}* | Folio: \`${p.folio || String(p.id_pase).slice(0, 8)}\`\n` +
        `   • Salida: ${salida} | Retorno: ${retorno}\n` +
        `   • Destino: ${destino}`
    )
  })
  return lines.join('\n')
}

async function handleCalendarioQuincenales(
  supabase: SupabaseClient,
  userProfile: WhatsAppUserProfile,
  filtroModo: 'TODOS' | 'TRABAJANDO' | 'DESCANSO' = 'TODOS'
): Promise<string> {
  const { data: emps, error } = await supabase
    .from('empleados')
    .select(`
      *,
      empleado_roles(fecha_inicio, cat_tipos_rol(tipo_rol, dias_trabajo, dias_descanso)),
      empleado_turnos(fecha_inicio, turnos(nombre)),
      empleado_incidencias(fecha_inicio, fecha_fin, cat_tipos_incidencia(tipo_incidencia)),
      empleado_adscripciones(cat_departamentos(departamento), cat_puestos(puesto))
    `)
    .eq('estado_empleado', 'Activo')
    .order('apellido_paterno')

  if (error) return `⚠️ No pude consultar el calendario (${error.message}).`

  let list = (emps || []).filter((e: any) => isQuincenalEmp(e) || (Array.isArray(e.empleado_roles) && e.empleado_roles.length > 0))
  if (userProfile.rol === 'JEFE_DEPARTAMENTO') {
    list = list.filter((e: any) =>
      matchesDepartmentScope(userProfile, e.departamento || e.empleado_adscripciones?.[0]?.cat_departamentos?.departamento || '')
    )
  }

  const enriched = list.map((e: any) => ({
    name: getEmpFullName(e),
    depto: e.departamento || e.empleado_adscripciones?.[0]?.cat_departamentos?.departamento || 'General',
    sched: computeEmployeeScheduleToday(e),
  }))

  const laborando = enriched.filter((x) => x.sched.status === 'Laborando')
  const descansando = enriched.filter((x) => x.sched.status === 'Descanso')
  const incidencias = enriched.filter((x) => x.sched.status === 'Incidencia')
  const sinRol = enriched.filter((x) => x.sched.status === 'Sin Rol')

  const lines = [
    `📆 *CALENDARIO QUINCENALES / ROLES (${formatFechaDMY(new Date().toISOString().split('T')[0])})*`,
    `• 🟢 Trabajando: *${laborando.length}* | 🏖️ En descanso: *${descansando.length}* | 📋 Incidencia: *${incidencias.length}* | ⚙️ Sin fecha de rol: *${sinRol.length}*`,
    ``,
  ]

  if (filtroModo !== 'TRABAJANDO') {
    lines.push(`🏖️ *EN DESCANSO HOY Y CUÁNDO REGRESAN (${descansando.length}):*`)
    if (descansando.length === 0) lines.push(`• Ninguno con fecha de descanso activa hoy.`)
    else {
      descansando.slice(0, 10).forEach((x) => {
        lines.push(`• *${x.name}* (${x.depto}) — Rol ${x.sched.esquemaLabel} (Día ${x.sched.dayInPhase || '?'}/${x.sched.phaseTotal || '?'}) → *${x.sched.nextTransitionLabel}*`)
      })
    }
    lines.push(``)
  }

  if (filtroModo !== 'DESCANSO') {
    lines.push(`🟢 *TRABAJANDO HOY EN UNIDAD (${laborando.length}):*`)
    if (laborando.length === 0) lines.push(`• Ninguno con guardia activa calculada hoy.`)
    else {
      laborando.slice(0, 10).forEach((x) => {
        lines.push(`• *${x.name}* (${x.depto}) — Rol ${x.sched.esquemaLabel} (Día ${x.sched.dayInPhase || '?'}/${x.sched.phaseTotal || '?'}) → ${x.sched.nextTransitionLabel}`)
      })
    }
    lines.push(``)
  }

  if (incidencias.length > 0) {
    lines.push(`📋 *VACACIONES / INCIDENCIAS HOY (${incidencias.length}):*`)
    incidencias.slice(0, 6).forEach((x) => {
      lines.push(`• *${x.name}* (${x.depto}) — ${x.sched.esquemaLabel} → ${x.sched.nextTransitionLabel}`)
    })
  }

  if (sinRol.length > 0) {
    lines.push(`_Hay ${sinRol.length} persona(s) quincenales sin fecha de inicio de rol capturada aún en /calendario._`)
  }
  return lines.join('\n')
}

async function handleEscalafonVacantes(supabase: SupabaseClient): Promise<string> {
  const { data: vacs, error } = await supabase
    .from('movimientos_vacantes')
    .select('folio_convocatoria, puesto_vacante, departamento_destino, plazas_totales, plazas_ocupadas, fecha_cierre_inscripcion')
    .order('fecha_apertura', { ascending: false })
    .limit(20)
  if (error) return `⚠️ No pude consultar las vacantes de escalafón.`

  const abiertas = (vacs || []).filter((v: any) => Math.max(0, Number(v.plazas_totales || 1) - Number(v.plazas_ocupadas || 0)) > 0)
  if (abiertas.length === 0) return `📋 No hay vacantes de escalafón abiertas en este momento.`

  const lines = [`🔀 *VACANTES DE ESCALAFÓN ABIERTAS (${abiertas.length}):*`, ``]
  abiertas.slice(0, 8).forEach((v: any, idx: number) => {
    const libres = Math.max(0, Number(v.plazas_totales || 1) - Number(v.plazas_ocupadas || 0))
    lines.push(`*${idx + 1}. ${v.puesto_vacante}* (${v.departamento_destino}) — Libres: *${libres}* | Folio \`${v.folio_convocatoria}\` | Cierre: ${formatFechaDMY(v.fecha_cierre_inscripcion)}`)
  })
  return lines.join('\n')
}

async function handlePharmacyQuery(supabase: SupabaseClient, userProfile: WhatsAppUserProfile, queryText: string): Promise<string> {
  if (userProfile.rol !== 'ADMIN_MEDICO') {
    return `🔒 *Acceso Restringido:* La consulta de inventario de farmacia solo está habilitada para personal de *Clínica Médica y RH*.`
  }

  const [medsRes, invRes, clinRes] = await Promise.all([
    supabase.from('cat_medicamentos').select('*').order('nombre'),
    supabase.from('inventario_clinicas').select('*'),
    supabase.from('cat_clinicas').select('id_clinica, nombre'),
  ])
  const meds = medsRes.data || []
  const inv = invRes.data || []
  const clinMap = new Map((clinRes.data || []).map((c: any) => [String(c.id_clinica), c.nombre]))

  const stockByMed = new Map<string, { total: number; byClinic: string[] }>()
  inv.forEach((row: any) => {
    const k = String(row.id_medicamento || '')
    const cur = stockByMed.get(k) || { total: 0, byClinic: [] }
    const qty = Math.max(0, Number(row.cantidad || 0))
    cur.total += qty
    cur.byClinic.push(`${clinMap.get(String(row.id_clinica)) || 'Clínica'}: *${qty}*`)
    stockByMed.set(k, cur)
  })

  const normQ = normalizeText(queryText)
  if (normQ === '3' || normQ.includes('bajo') || normQ.includes('agotad') || normQ.includes('faltan') || normQ.includes('alerta')) {
    const low = meds
      .map((m: any) => ({ med: m, stock: stockByMed.get(String(m.id_medicamento)) || { total: 0, byClinic: [] } }))
      .filter((x) => x.stock.total <= 10)
      .sort((a, b) => a.stock.total - b.stock.total)

    if (low.length === 0) return `✅ Todos los ${meds.length} medicamentos tienen más de 10 unidades en existencia.`
    const lines = [`⚠️ *MEDICAMENTOS CON STOCK BAJO (≤ 10 piezas):*`, ``]
    low.slice(0, 15).forEach((item, i) => {
      const icon = item.stock.total === 0 ? '🔴' : '🟡'
      lines.push(`${icon} *${i + 1}. ${item.med.nombre}* — Total: *${item.stock.total} pzas*`)
    })
    return lines.join('\n')
  }

  const tokens = extractSearchTokens(queryText)
  const matches = meds.filter((m: any) => {
    const hay = normalizeText(`${m.nombre || ''} ${m.sustancia_activa || ''} ${m.presentacion || ''}`)
    return tokens.some((t) => hay.includes(t))
  })
  if (matches.length === 0) return `💊 No encontré medicamentos con "${tokens.join(' ')}".`
  return matches
    .slice(0, 8)
    .map((m: any) => {
      const st = stockByMed.get(String(m.id_medicamento)) || { total: 0, byClinic: [] }
      return `• *${m.nombre}*: *${st.total} unidad(es)* (${st.byClinic.join(' | ') || 'Sin existencias'})`
    })
    .join('\n')
}

async function handlePersonLookup(
  supabase: SupabaseClient,
  userProfile: WhatsAppUserProfile,
  rawQuery: string
): Promise<{ report: string; matchedPersonName?: string }> {
  const tokens = extractSearchTokens(rawQuery)
  if (tokens.length === 0) return { report: `🔍 Dime el nombre o ficha del trabajador que buscas.` }

  const [empsRes, pacsRes] = await Promise.all([
    supabase.from('empleados').select('*'),
    supabase
      .from('pacientes')
      .select('id_paciente, nombre_completo, parentesco, id_empleado, es_poblacion_general')
      .order('nombre_completo'),
  ])

  const emps = empsRes.data || []
  const allPacientes = pacsRes.data || []
  const empById = new Map<string, any>(emps.map((e: any) => [String(e.id_empleado), e]))

  const scoreTextMatch = (targetText: string, numStr = '') => {
    const normName = normalizeText(targetText)
    const nameWords = normName.split(' ').filter(Boolean)
    let score = 0
    let matchedTokens = 0
    for (const tok of tokens) {
      if (numStr && tok === numStr) {
        score += 100
        matchedTokens++
      } else if (nameWords.includes(tok)) {
        score += 30
        matchedTokens++
      } else if (tok.length >= 3 && normName.includes(tok)) {
        score += 15
        matchedTokens++
      }
    }
    if (matchedTokens === tokens.length && tokens.length > 0) score += 40
    return { score, matchedTokens }
  }

  const scored = emps
    .map((emp: any) => {
      const fullName = getEmpFullName(emp)
      const numStr = String(emp.numero_empleado || '').trim()
      const { score, matchedTokens } = scoreTextMatch(fullName, numStr)
      return { emp, fullName, score, matchedTokens }
    })
    .filter((x) => x.matchedTokens > 0 && (tokens.length === 1 ? x.score >= 15 : x.matchedTokens >= Math.min(2, tokens.length)))
    .sort((a, b) => b.score - a.score)

  // También buscar coincidencia directa en Beneficiarios (esposa, hijos, familiares)
  const scoredBenefs = allPacientes
    .filter((p: any) => {
      const linkedEmp = p.id_empleado ? empById.get(String(p.id_empleado)) : null
      return isRealBeneficiaryRow(p, linkedEmp ? getEmpFullName(linkedEmp) : '')
    })
    .map((pac: any) => {
      const { score, matchedTokens } = scoreTextMatch(pac.nombre_completo || '')
      const linkedEmp = pac.id_empleado ? empById.get(String(pac.id_empleado)) : null
      return { pac, linkedEmp, score, matchedTokens }
    })
    .filter((x) => x.matchedTokens > 0 && (tokens.length === 1 ? x.score >= 15 : x.matchedTokens >= Math.min(2, tokens.length)))
    .sort((a, b) => b.score - a.score)

  const bestEmpScore = scored[0]?.score || 0
  const bestBenef = scoredBenefs[0]

  // Si la búsqueda coincide con un BENEFICIARIO (y mejor o sin trabajador coincidente)
  if (bestBenef && bestBenef.score > bestEmpScore) {
    const titular = bestBenef.linkedEmp
    if (titular && userProfile.rol === 'JEFE_DEPARTAMENTO' && !matchesDepartmentScope(userProfile, titular.departamento)) {
      return {
        report: `🔒 *Consulta fuera de tu departamento:* El beneficiario *${bestBenef.pac.nombre_completo}* está vinculado a un trabajador de otra área distinta a *${userProfile.departamento}*.`,
      }
    }

    const pasesAll = await fetchPasesWithRelations(supabase)
    const benefPases = pasesAll.filter(
      (p: any) =>
        String(p.id_paciente) === String(bestBenef.pac.id_paciente) ||
        normalizeText(p.pacientes?.nombre_completo || '') === normalizeText(bestBenef.pac.nombre_completo || '')
    )
    const activeBenefPass = benefPases.find((p: any) => isPaseVigente(p))

    const titularName = titular ? getEmpFullName(titular) : ''
    const isTitularActivo = titular && String(titular.estado_empleado || 'Activo').toLowerCase() === 'activo'
    const otrosBenefs = titular
      ? dedupeBeneficiaries(
          allPacientes.filter((p: any) => String(p.id_empleado) === String(titular.id_empleado)),
          titularName
        )
      : []

    const lines = [
      `👨‍👩‍👧‍👦 *FICHA DE BENEFICIARIO / FAMILIAR*`,
      `🧑 *${bestBenef.pac.nombre_completo}*`,
      `🏷️ Parentesco: *${bestBenef.pac.parentesco || (bestBenef.pac.es_poblacion_general ? 'Población General' : 'Beneficiario')}*`,
      ``,
    ]

    if (titular) {
      lines.push(`👷 *Trabajador Titular Vinculado:* ${titularName} (Ficha #${titular.numero_empleado || 'S/N'})`)
      lines.push(`🏢 Área del Titular: *${titular.departamento || 'Sin asignar'}* — ${titular.puesto || 'General'}`)
      lines.push(
        `🛡️ Seguro Médico Mina: *${
          isTitularActivo
            ? '✅ VIGENTE (Titular Activo — Atención y medicamento cubiertos)'
            : `⛔ SIN COBERTURA VIGENTE (Titular en estado: ${titular.estado_empleado || 'Baja'})`
        }*`
      )
    } else {
      lines.push(`ℹ️ *Tipo:* ${bestBenef.pac.es_poblacion_general ? 'Población General (sin titular de mina)' : 'Sin trabajador titular vinculado aún'}`)
    }

    if (activeBenefPass) {
      const destino = activeBenefPass.clinica_destino?.nombre || activeBenefPass.unidad_se_refiere || 'Atención médica externa'
      lines.push(``)
      lines.push(`🚨 *PASE MÉDICO VIGENTE HOY:* Folio \`${activeBenefPass.folio || String(activeBenefPass.id_pase).slice(0, 8)}\``)
      lines.push(`• Salida: *${formatFechaDMY(activeBenefPass.fecha_salida || activeBenefPass.fecha_salida_unidad || activeBenefPass.creado_el)}* | Retorno: *${formatFechaDMY(activeBenefPass.fecha_retorno)}*`)
      lines.push(`• Destino: *${destino}*`)
    } else {
      lines.push(`• Estatus pase médico hoy: ✅ Sin pase médico vigente hoy.`)
    }

    if (otrosBenefs.length > 0) {
      lines.push(``)
      lines.push(`👨‍👩‍👧‍👦 *TODOS LOS BENEFICIARIOS DE ${titularName.toUpperCase()} (${otrosBenefs.length}):*`)
      otrosBenefs.forEach((b: any) => {
        lines.push(`• *${b.nombre_completo}* — ${b.parentesco || 'Beneficiario'}`)
      })
    }

    return { report: lines.join('\n'), matchedPersonName: titularName || bestBenef.pac.nombre_completo }
  }

  if (scored.length === 0) return { report: `🔎 No encontré ningún trabajador ni beneficiario que coincida con *"${tokens.join(' ')}"*.` }

  const visibleScored =
    userProfile.rol === 'JEFE_DEPARTAMENTO'
      ? scored.filter((s) => matchesDepartmentScope(userProfile, s.emp.departamento))
      : scored

  if (visibleScored.length === 0 && userProfile.rol === 'JEFE_DEPARTAMENTO') {
    return { report: `🔒 *Consulta fuera de tu departamento:* Las coincidencias pertenecen a otra área distinta a *${userProfile.departamento}*.` }
  }

  const top = visibleScored[0]
  if (visibleScored[1] && visibleScored[1].score >= top.score - 5 && visibleScored.length > 1) {
    const list = visibleScored
      .slice(0, 5)
      .map((s, i) => `${i + 1}. *${s.fullName}* (Ficha #${s.emp.numero_empleado || 'S/N'} — ${s.emp.departamento || 'Sin depto'})`)
      .join('\n')
    return { report: `🔎 Encontré varias personas parecidas:\n\n${list}\n\n_Escribe el nombre completo o su número de ficha._` }
  }

  const emp = top.emp
  const empBeneficiarios = dedupeBeneficiaries(
    allPacientes.filter((p: any) => String(p.id_empleado) === String(emp.id_empleado)),
    top.fullName
  )
  const [pasesAll, consRes, camasRes, empSchedRes] = await Promise.all([
    fetchPasesWithRelations(supabase),
    supabase.from('consultas_medicas').select('fecha, creado_el').eq('id_empleado', emp.id_empleado).order('fecha', { ascending: false }).limit(1),
    supabase.from('campamento_camas').select('numero, campamento_cuartos(nombre, campamentos(nombre))').eq('id_empleado', emp.id_empleado).limit(1),
    supabase
      .from('empleados')
      .select(`
        *,
        empleado_roles(fecha_inicio, cat_tipos_rol(tipo_rol, dias_trabajo, dias_descanso)),
        empleado_turnos(fecha_inicio, turnos(nombre)),
        empleado_incidencias(fecha_inicio, fecha_fin, cat_tipos_incidencia(tipo_incidencia)),
        empleado_adscripciones(cat_departamentos(departamento), cat_puestos(puesto))
      `)
      .eq('id_empleado', emp.id_empleado)
      .maybeSingle(),
  ])

  const fullEmp = empSchedRes.data || emp
  const sched = computeEmployeeScheduleToday(fullEmp)
  const regimenTxt = isQuincenalEmp(fullEmp) ? 'Personal Quincenal / Staff' : 'Personal Semanal / Operativo'

  const empPases = pasesAll.filter((p: any) => {
    if (String(p.id_empleado) === String(emp.id_empleado)) return true
    const targetNorm = normalizeText(top.fullName)
    return normalizeText(p.pacientes?.nombre_completo || '') === targetNorm || normalizeText(p.acompanante || '').includes(targetNorm)
  })
  const visiblePases = userProfile.rol === 'ADMIN_MEDICO' ? empPases : empPases.filter((p: any) => p.compartido_departamentos !== false)
  const activePass = visiblePases.find((p: any) => isPaseVigente(p))
  const latestPass = visiblePases[0]
  const latestCons = (consRes.data || [])[0]
  const cama: any = (camasRes.data || [])[0]

  const lines = [
    `🔎 *FICHA OPERATIVA Y CALENDARIO*`,
    `👷 *${top.fullName}* (Ficha #${emp.numero_empleado || 'S/N'})`,
    `🏢 Área: *${emp.departamento || 'Sin asignar'}* — ${emp.puesto || 'General'} (${regimenTxt})`,
    `📌 Estado en Padrón: *${emp.estado_empleado || 'Activo'}*`,
    ``,
    `📅 *CALENDARIO Y GUARDIA HOY (${formatFechaDMY(new Date().toISOString().split('T')[0])}):*`,
    `• Estatus de Rol: *${
      sched.status === 'Laborando'
        ? `🟢 TRABAJANDO HOY${sched.dayInPhase ? ` (Día ${sched.dayInPhase} de ${sched.phaseTotal})` : ''}`
        : sched.status === 'Descanso'
        ? `🏖️ EN DESCANSO HOY${sched.dayInPhase ? ` (Día ${sched.dayInPhase} de ${sched.phaseTotal})` : ''}`
        : sched.status === 'Incidencia'
        ? `📋 ${sched.esquemaLabel}`
        : `⚙️ ${sched.esquemaLabel}`
    }*`,
    `• Esquema: ${sched.esquemaLabel}`,
    `• Próximo cambio / regreso: *${sched.nextTransitionLabel}*`,
    ``,
  ]

  if (activePass) {
    const tipo = classifyPase(activePass)
    const destino = activePass.clinica_destino?.nombre || activePass.unidad_se_refiere || 'Atención médica externa'
    lines.push(`🚨 *ESTATUS MÉDICO HOY: CON ${tipo.toUpperCase()} VIGENTE*`)
    lines.push(`• Folio: \`${activePass.folio || String(activePass.id_pase).slice(0, 8)}\``)
    lines.push(`• Salida: *${formatFechaDMY(activePass.fecha_salida || activePass.fecha_salida_unidad || activePass.creado_el)}*`)
    lines.push(`• Retorno estimado: *${formatFechaDMY(activePass.fecha_retorno)}*`)
    lines.push(`• Destino: *${destino}*`)
  } else {
    lines.push(`✅ *ESTATUS MÉDICO HOY: SIN PASE MÉDICO ACTIVO*`)
    lines.push(`_(No tiene ausencia médica vigente hoy)._`)
    if (latestPass) {
      const fechaHist = formatFechaDMY(latestPass.fecha_retorno || latestPass.fecha_salida || latestPass.fecha_salida_unidad || latestPass.creado_el)
      lines.push(`• 📜 Registro histórico pasado (YA VENCIDO): \`${latestPass.folio || 'S/F'}\` (${classifyPase(latestPass)}) del ${fechaHist}.`)
    }
  }

  if (latestCons) {
    lines.push(`• 🩺 Última atención en clínica: ${formatFechaDMY(latestCons.fecha || latestCons.creado_el)} _(motivo y diagnóstico reservados al expediente clínico)_`)
  }
  if (cama) {
    const cuarto = Array.isArray(cama.campamento_cuartos) ? cama.campamento_cuartos[0] : cama.campamento_cuartos
    const camp = Array.isArray(cuarto?.campamentos) ? cuarto?.campamentos[0] : cuarto?.campamentos
    lines.push(`• 🛏️ Campamento: *${camp?.nombre || 'Campamento'}* — Cuarto ${cuarto?.nombre || ''}, Cama #${cama.numero}`)
  }

  // Beneficiarios familiares registrados vinculados al trabajador
  const seguroActivo = String(emp.estado_empleado || 'Activo').toLowerCase() === 'activo'
  lines.push(``)
  lines.push(`👨‍👩‍👧‍👦 *BENEFICIARIOS REGISTRADOS (${empBeneficiarios.length}):*`)
  if (empBeneficiarios.length === 0) {
    lines.push(`• Sin beneficiarios familiares registrados en el padrón médico.`)
  } else {
    lines.push(
      `• Seguro Médico Familiar: *${seguroActivo ? '✅ Vigente (Titular Activo)' : `⛔ Sin cobertura (${emp.estado_empleado || 'Baja'})`}*`
    )
    empBeneficiarios.forEach((b: any, i: number) => {
      lines.push(`• ${i + 1}. *${b.nombre_completo}* — Parentesco: *${b.parentesco || 'Beneficiario'}*`)
    })
  }

  return { report: lines.join('\n'), matchedPersonName: top.fullName }
}

export async function processServerWhatsAppMessage(senderPhone: string, rawText: string) {
  const supabase = getServiceSupabase()
  const userProfile = await resolveWhatsAppUser(supabase, senderPhone)

  if (!userProfile.authorized) {
    return { userProfile, ignored: true, reply: null as string | null, aiUsed: false }
  }

  const session = getSession(senderPhone)
  const text = String(rawText || '').trim()
  const norm = normalizeText(text)
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim()

  const buildMenu = () =>
    [
      `👋 *¡Hola, ${userProfile.nombre}!*`,
      `🏥 *Plataforma Integral RH y Clínica — Grupo Minero Bacís*`,
      ``,
      `Puedes preguntarme de forma muy fluida o escribir un número:`,
      `*1* — 🏥 Pases médicos vigentes hoy`,
      `*2* — 🔍 Ubicar a un trabajador o beneficiario (beneficiarios, pase, rol/regreso y cama)`,
      userProfile.rol === 'ADMIN_MEDICO' ? `*3* — 💊 Medicamentos con stock bajo` : `*3* — 📆 Calendario de quincenales en mi área`,
      `*4* — 📆 Personal quincenal (trabajando / descansando / cuándo regresan)`,
      `*5* — 🔀 Vacantes abiertas de escalafón`,
    ].join('\n')

  const finalize = async (factualOrObj: string | { report: string; matchedPersonName?: string }, skipAI = false) => {
    const factual = typeof factualOrObj === 'string' ? factualOrObj : factualOrObj.report
    const matchedName = typeof factualOrObj === 'object' ? factualOrObj.matchedPersonName : ''

    if (!geminiKey || skipAI) {
      recordTurn(session, text, factual, matchedName)
      return { userProfile, ignored: false, reply: factual, aiUsed: false }
    }

    const hoyStr = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })
    const hasPrior = session.turns.length >= 2
    const histTxt = session.turns.slice(-6).map((t) => `- ${t.role === 'model' ? 'Asistente' : 'Usuario'}: ${t.text}`).join('\n')
    const sys = `Eres el Asistente Oficial de RH, Clínica y Operación de Grupo Minero Bacís por WhatsApp. Hoy es ${hoyStr}.
Habla en español de México fluido, cálido y directo.
${hasPrior ? 'Como ya vienen platicando, NO repitas el saludo "¡Hola [Nombre]!" ni introducciones largas.' : 'Saluda brevemente con calidez y ve directo al punto.'}
REGLAS ESTRICTAS:
1. Usa ÚNICAMENTE los datos reales proporcionados. NUNCA inventes nada.
2. PRIVACIDAD CLÍNICA TOTAL: NUNCA menciones motivos médicos, síntomas ni diagnósticos (para ningún rol).
3. Si los datos dicen "SIN PASE MÉDICO ACTIVO", afirma claramente que HOY NO tiene pase vigente.
4. BENEFICIARIOS: Siempre incluye de forma clara la lista de *Beneficiarios registrados* (nombre completo y parentesco, o indicar que no tiene registrados) cuando aparezcan en DATOS REALES, sin omitir ninguno.`

    const ai = await callGeminiText(
      geminiKey,
      sys,
      `${histTxt ? 'Hilo previo:\n' + histTxt + '\n\n' : ''}Usuario: ${userProfile.nombre} (${userProfile.rolOriginal || userProfile.rol})\nMensaje actual: "${text}"\n\nDATOS REALES:\n${factual}`
    )
    const finalText = ai.ok ? ai.text : factual
    recordTurn(session, text, finalText, matchedName)
    return { userProfile, ignored: false, reply: finalText, aiUsed: ai.ok, aiModel: ai.ok ? ai.model : undefined }
  }

  if (!norm || norm === 'menu' || norm === 'ayuda' || norm === '0') {
    const menu = buildMenu()
    recordTurn(session, text, menu)
    return { userProfile, ignored: false, reply: menu, aiUsed: false }
  }
  if (norm === '1') return finalize(await handlePasesVigentes(supabase, userProfile))
  if (norm === '3') {
    return finalize(
      userProfile.rol === 'ADMIN_MEDICO'
        ? await handlePharmacyQuery(supabase, userProfile, 'stock bajo')
        : await handleCalendarioQuincenales(supabase, userProfile, 'TODOS')
    )
  }
  if (norm === '4') return finalize(await handleCalendarioQuincenales(supabase, userProfile, 'TODOS'))
  if (norm === '5') return finalize(await handleEscalafonVacantes(supabase))

  if (geminiKey) {
    const histCtx = `${session.lastPersonName ? `Última persona: ${session.lastPersonName}\n` : ''}${session.turns.slice(-4).map((t) => `${t.role}: ${t.text}`).join('\n')}`
    const intentRes = await callGeminiText(
      geminiKey,
      `Responde SOLO JSON válido: {"accion":"BUSCAR_PERSONA|PASES_HOY|CALENDARIO_QUINCENALES|CALENDARIO_TRABAJANDO|CALENDARIO_DESCANSO|ESCALAFON_VACANTES|FARMACIA|STOCK_BAJO|MENU|CONVERSACION","busqueda":"nombre o medicamento si aplica"}. Si pregunta por beneficiarios, esposa, hijos, familiares o seguro de alguien (o pregunta "y sus beneficiarios?" siguiendo la plática), usa accion "BUSCAR_PERSONA" con el nombre de la persona (o la última persona consultada).`,
      `${histCtx ? histCtx + '\n' : ''}Mensaje actual: "${text}"`,
      120
    )
    if (intentRes.ok) {
      try {
        const m = intentRes.text.replace(/```json|```/gi, '').match(/\{[\s\S]*\}/)
        const parsed = m ? JSON.parse(m[0]) : null
        if (parsed?.accion === 'PASES_HOY') return finalize(await handlePasesVigentes(supabase, userProfile))
        if (parsed?.accion === 'CALENDARIO_DESCANSO') return finalize(await handleCalendarioQuincenales(supabase, userProfile, 'DESCANSO'))
        if (parsed?.accion === 'CALENDARIO_TRABAJANDO') return finalize(await handleCalendarioQuincenales(supabase, userProfile, 'TRABAJANDO'))
        if (parsed?.accion === 'CALENDARIO_QUINCENALES') return finalize(await handleCalendarioQuincenales(supabase, userProfile, 'TODOS'))
        if (parsed?.accion === 'ESCALAFON_VACANTES') return finalize(await handleEscalafonVacantes(supabase))
        if (parsed?.accion === 'STOCK_BAJO') return finalize(await handlePharmacyQuery(supabase, userProfile, 'stock bajo'))
        if (parsed?.accion === 'FARMACIA') return finalize(await handlePharmacyQuery(supabase, userProfile, parsed.busqueda || text))
        if (parsed?.accion === 'BUSCAR_PERSONA') {
          const target = (parsed.busqueda || session.lastPersonName || '').trim()
          if (target) return finalize(await handlePersonLookup(supabase, userProfile, target))
        }
        if (parsed?.accion === 'MENU') return finalize(buildMenu())
        if (parsed?.accion === 'CONVERSACION') {
          return finalize(`El usuario envió un mensaje cordial o de cierre ("${text}"). Contesta amable, fluido y breve manteniendo el hilo.`)
        }
      } catch {}
    }
  }

  if (norm.includes('quincenal') || norm.includes('descansando') || norm.includes('calendario')) {
    const mode = norm.includes('descans') || norm.includes('regresa') ? 'DESCANSO' : norm.includes('trabaj') ? 'TRABAJANDO' : 'TODOS'
    return finalize(await handleCalendarioQuincenales(supabase, userProfile, mode))
  }
  if (norm.includes('vacante') || norm.includes('escalafon')) {
    return finalize(await handleEscalafonVacantes(supabase))
  }
  if (norm.includes('stock') || norm.includes('farmacia') || norm.includes('medicamento') || norm.includes('cafeaspirina')) {
    return finalize(await handlePharmacyQuery(supabase, userProfile, text))
  }
  if (norm.includes('quien') && norm.includes('pase')) {
    return finalize(await handlePasesVigentes(supabase, userProfile))
  }
  if (extractSearchTokens(text).length > 0) {
    return finalize(await handlePersonLookup(supabase, userProfile, text))
  }
  if (session.lastPersonName) {
    return finalize(await handlePersonLookup(supabase, userProfile, session.lastPersonName))
  }

  return finalize(buildMenu())
}
