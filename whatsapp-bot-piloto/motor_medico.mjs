import fs from 'fs'
import path from 'path'
import { extractNaturalIntentWithGemini, humanizeWhatsAppReplyWithGemini } from './ia_gemini.mjs'

export function normalizeText(str = '') {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function cleanPhoneDigits(raw = '') {
  return String(raw || '').replace(/@.*$/, '').replace(/\D/g, '')
}

export function phoneMatches(phoneA = '', phoneB = '') {
  const a = cleanPhoneDigits(phoneA)
  const b = cleanPhoneDigits(phoneB)
  if (!a || !b) return false
  if (a === b) return true
  const tailA = a.length >= 10 ? a.slice(-10) : a
  const tailB = b.length >= 10 ? b.slice(-10) : b
  return tailA.length === 10 && tailA === tailB
}

export function formatFechaDMY(dateStr) {
  if (!dateStr) return 'Pendiente'
  const s = String(dateStr).split('T')[0]
  const parts = s.split('-')
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`
  return s
}

export function classifyPase(p) {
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

export function isPaseVigente(p) {
  const todayStr = new Date().toISOString().split('T')[0]
  const est = String(p?.estatus || '').toUpperCase().trim()
  if (est === 'CERRADO' || est === 'CONCLUIDO' || est === 'RETORNADO' || est === 'CANCELADO') return false

  const cleanDate = (d) => (d ? String(d).split('T')[0] : '')
  const retorno = cleanDate(p?.fecha_retorno)
  if (retorno) {
    return retorno >= todayStr
  }

  // Si fecha_retorno viene vacía (null), revisar la fecha más reciente del pase (cita, consulta, salida o creación).
  // Si ya pasaron más de 10 días desde esa fecha sin fecha_retorno, es un pase histórico/vencido (NO vigente hoy).
  const refDate =
    cleanDate(p?.fecha_cita) ||
    cleanDate(p?.fecha_consulta) ||
    cleanDate(p?.fecha_salida) ||
    cleanDate(p?.fecha_salida_unidad) ||
    cleanDate(p?.creado_el)

  if (!refDate) return false
  const diffDays = Math.floor((new Date(todayStr + 'T12:00:00').getTime() - new Date(refDate + 'T12:00:00').getTime()) / 86400000)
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
  'seguro', 'derechohabiente', 'derechohabientes', 'registrado', 'registrada', 'registrados', 'registradas', 'quienes'
])

function isRealBeneficiaryRow(pac, empFullName = '') {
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

function dedupeBeneficiaries(rows = [], empFullName = '') {
  const seen = new Set()
  const out = []
  for (const r of rows) {
    if (!isRealBeneficiaryRow(r, empFullName)) continue
    const key = normalizeText(r.nombre_completo || '')
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(r)
  }
  return out
}

// Memoria conversacional en RAM por número de celular (expira tras 25 min sin actividad)
const conversationMemory = new Map()
const MEMORY_TTL_MS = 25 * 60 * 1000

function getConversationSession(senderPhone) {
  const key = cleanPhoneDigits(senderPhone).slice(-10) || cleanPhoneDigits(senderPhone)
  const existing = conversationMemory.get(key)
  if (!existing || Date.now() - existing.updatedAt > MEMORY_TTL_MS) {
    const fresh = { key, updatedAt: Date.now(), lastPersonName: '', turns: [] }
    conversationMemory.set(key, fresh)
    return fresh
  }
  return existing
}

function recordConversationTurn(session, userText, replyText, lastPersonName) {
  if (!session) return
  session.updatedAt = Date.now()
  if (lastPersonName) session.lastPersonName = lastPersonName
  session.turns.push({ role: 'user', text: String(userText || '').slice(0, 300) })
  session.turns.push({ role: 'model', text: String(replyText || '').slice(0, 450) })
  if (session.turns.length > 8) {
    session.turns = session.turns.slice(-8)
  }
}

export function parseRolPattern(rolTipo) {
  const raw = String(rolTipo || '').trim()
  const match = raw.match(/(\d+)\s*[xX×\/-]\s*(\d+)/)
  if (!match) return null
  const wt = Number(match[1])
  const rd = Number(match[2])
  if (wt <= 0 || rd <= 0) return null
  return { dias_trabajo: wt, dias_descanso: rd, tipo_rol: `${wt}x${rd}` }
}

export function isQuincenalEmployee(emp) {
  const rawNomina = String(emp?.tipo_nomina || '').toUpperCase().trim()
  if (rawNomina.includes('QUINCENAL')) return true
  if (rawNomina.includes('SEMANAL')) return false
  const combined = `${emp?.puesto || ''} ${emp?.departamento || ''} ${emp?.empleado_adscripciones?.[0]?.cat_puestos?.puesto || ''} ${emp?.empleado_adscripciones?.[0]?.cat_departamentos?.departamento || ''}`.toUpperCase()
  const staffKeywords = [
    'SUPERINTENDENTE', 'GERENTE', 'DIRECTOR', 'SUBDIRECTOR', 'JEFE',
    'INGENIERO', 'COORDINADOR', 'SUPERVISOR', 'CONTADOR', 'MEDICO',
    'MÉDICO', 'ENCARGADO', 'AUXILIAR R.H.', 'ANALISTA', 'SISTEMAS', 'ADMINISTRADOR'
  ]
  return staffKeywords.some((k) => combined.includes(k))
}

function addDaysToYMD(ymd, days) {
  const d = new Date(ymd + 'T12:00:00')
  d.setDate(d.getDate() + days)
  return d.toISOString().split('T')[0]
}

function diffDaysYMD(laterYMD, earlierYMD) {
  const a = new Date(laterYMD + 'T12:00:00').getTime()
  const b = new Date(earlierYMD + 'T12:00:00').getTime()
  return Math.round((a - b) / 86400000)
}

export function computeEmployeeScheduleToday(emp) {
  const todayStr = new Date().toISOString().split('T')[0]

  // 1. Prioridad: Incidencia activa hoy (Vacaciones, Incapacidad, Permiso, Falta)
  const incidents = Array.isArray(emp?.empleado_incidencias) ? emp.empleado_incidencias : []
  const activeInc = incidents.find((inc) => {
    const s = inc.fecha_inicio ? String(inc.fecha_inicio).split('T')[0] : ''
    const e = inc.fecha_fin ? String(inc.fecha_fin).split('T')[0] : ''
    return s && e && todayStr >= s && todayStr <= e
  })

  if (activeInc) {
    const tipoInc = activeInc.cat_tipos_incidencia?.tipo_incidencia || 'Incidencia'
    const endStr = String(activeInc.fecha_fin).split('T')[0]
    const returnStr = addDaysToYMD(endStr, 1)
    return {
      status: 'Incidencia',
      esquemaLabel: tipoInc,
      hasSchedule: true,
      nextTransitionDate: returnStr,
      nextTransitionLabel: `Regresa tras ${tipoInc.toLowerCase()} el ${formatFechaDMY(returnStr)}`,
    }
  }

  // 2. Resolver rol o turno más reciente
  const roles = [...(emp?.empleado_roles || [])].sort(
    (a, b) => new Date(b.fecha_inicio).getTime() - new Date(a.fecha_inicio).getTime()
  )
  const turnos = [...(emp?.empleado_turnos || [])].sort(
    (a, b) => new Date(b.fecha_inicio).getTime() - new Date(a.fecha_inicio).getTime()
  )

  let activeRole = roles[0] || null
  let activeTurno = turnos[0] || null
  let mode = null
  if (activeRole && activeTurno) {
    mode = new Date(activeRole.fecha_inicio) >= new Date(activeTurno.fecha_inicio) ? 'rol' : 'turno'
  } else if (activeRole) {
    mode = 'rol'
  } else if (activeTurno) {
    mode = 'turno'
  } else if (emp?.rol_tipo && emp?.fecha_inicio_rol) {
    const parsed = parseRolPattern(emp.rol_tipo)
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
        status: 'Sin Rol',
        esquemaLabel: `${tipoRol} (${wt}x${rd})`,
        hasSchedule: true,
        nextTransitionDate: startStr,
        nextTransitionLabel: `Inicia su rol el ${formatFechaDMY(startStr)}`,
      }
    }

    if (cycle > 0 && wt > 0) {
      const dayInCycle = elapsed % cycle
      if (dayInCycle < wt) {
        const leftWork = wt - dayInCycle
        const restDate = addDaysToYMD(todayStr, leftWork)
        return {
          status: 'Laborando',
          esquemaLabel: `${tipoRol} (${wt}x${rd})`,
          hasSchedule: true,
          dayInPhase: dayInCycle + 1,
          phaseTotal: wt,
          nextTransitionDate: restDate,
          nextTransitionLabel: `Sale a descanso el ${formatFechaDMY(restDate)}`,
        }
      } else {
        const dayInRest = dayInCycle - wt
        const leftRest = rd - dayInRest
        const workDate = addDaysToYMD(todayStr, leftRest)
        return {
          status: 'Descanso',
          esquemaLabel: `${tipoRol} (${wt}x${rd})`,
          hasSchedule: true,
          dayInPhase: dayInRest + 1,
          phaseTotal: rd,
          nextTransitionDate: workDate,
          nextTransitionLabel: `Regresa a trabajar el ${formatFechaDMY(workDate)}`,
        }
      }
    }
  }

  if (mode === 'turno' && activeTurno) {
    const tName = activeTurno.turnos?.nombre || 'Turno Fijo'
    const dow = new Date(todayStr + 'T12:00:00').getDay()
    const daysToNext = dow === 0 ? 1 : 7 - dow
    const nextDate = addDaysToYMD(todayStr, daysToNext)
    return {
      status: dow === 0 ? 'Descanso' : 'Laborando',
      esquemaLabel: `Turno: ${tName}`,
      hasSchedule: true,
      nextTransitionDate: nextDate,
      nextTransitionLabel:
        dow === 0
          ? `Regresa a trabajar el ${formatFechaDMY(nextDate)}`
          : `Descansa el domingo ${formatFechaDMY(nextDate)}`,
    }
  }

  return {
    status: 'Sin Rol',
    esquemaLabel: emp?.rol_tipo ? `${emp.rol_tipo} (falta fecha de inicio en Calendario)` : 'Sin rol asignado en Calendario',
    hasSchedule: false,
    nextTransitionDate: null,
    nextTransitionLabel: 'Sin fecha de inicio de rol capturada en /calendario',
  }
}

export function extractSearchTokens(text = '') {
  return normalizeText(text)
    .split(' ')
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t))
}

export function loadContactsConfig(configPath) {
  try {
    const raw = fs.readFileSync(configPath, 'utf8')
    return JSON.parse(raw)
  } catch {
    return { modo_prueba_abierta: true, contactos: [] }
  }
}

export function saveContactsConfig(configPath, cfg) {
  fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2), 'utf8')
}

export async function resolveSenderProfile(supabase, senderPhone, configPath) {
  const cfg = loadContactsConfig(configPath)
  const digits = cleanPhoneDigits(senderPhone)

  // 1. Buscar primero en la tabla `perfiles` (pantalla "Usuarios" de la App Web)
  if (digits.length >= 10) {
    const last10 = digits.slice(-10)
    const [perfRes, deptRes] = await Promise.all([
      supabase
        .from('perfiles')
        .select('id, nombre_completo, rol, id_departamento, departamentos_autorizados, telefono_consultorio, cat_departamentos(departamento)'),
      supabase.from('cat_departamentos').select('id_departamento, departamento'),
    ])

    const deptNameById = new Map((deptRes.data || []).map((d) => [String(d.id_departamento), d.departamento]))
    const matchedPerfil = (perfRes.data || []).find((u) => phoneMatches(u.telefono_consultorio || '', last10))

    if (matchedPerfil) {
      const rolRaw = String(matchedPerfil.rol || '').toUpperCase()
      let botRole = 'JEFE_DEPARTAMENTO'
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

      const deptNames = new Set()
      if (matchedPerfil.cat_departamentos?.departamento) {
        deptNames.add(String(matchedPerfil.cat_departamentos.departamento).toUpperCase())
      }
      if (matchedPerfil.id_departamento && deptNameById.has(String(matchedPerfil.id_departamento))) {
        deptNames.add(String(deptNameById.get(String(matchedPerfil.id_departamento))).toUpperCase())
      }
      if (Array.isArray(matchedPerfil.departamentos_autorizados)) {
        matchedPerfil.departamentos_autorizados.forEach((dId) => {
          const name = deptNameById.get(String(dId))
          if (name) deptNames.add(String(name).toUpperCase())
        })
      }

      const deptoScope =
        botRole === 'ADMIN_MEDICO'
          ? 'TODOS'
          : deptNames.size > 0
          ? Array.from(deptNames).join(', ')
          : 'TODOS'

      return {
        authorized: true,
        source: 'USUARIOS_APP_WEB',
        nombre: matchedPerfil.nombre_completo || 'Usuario Sistema',
        rol: botRole,
        rolOriginal: matchedPerfil.rol || botRole,
        departamento: deptoScope,
        telefono: digits,
        empleado: null,
      }
    }
  }

  // 2. Buscar en contactos autorizados del panel local del bot (http://localhost:3099)
  const matchedContact = (cfg.contactos || []).find(
    (c) => c.activo !== false && phoneMatches(c.telefono, digits)
  )
  if (matchedContact) {
    return {
      authorized: true,
      source: 'DIRECTORIO_BOT',
      nombre: matchedContact.nombre,
      rol: String(matchedContact.rol || 'JEFE_DEPARTAMENTO').toUpperCase(),
      departamento: String(matchedContact.departamento || 'TODOS').toUpperCase(),
      telefono: digits,
      empleado: null,
    }
  }

  // 3. Opcional: buscar en tabla `empleados` SOLO si se activó `permitir_tabla_empleados`
  if (cfg.permitir_tabla_empleados && digits.length >= 10) {
    const last10 = digits.slice(-10)
    const { data: emps } = await supabase
      .from('empleados')
      .select('id_empleado, numero_empleado, nombre, apellido_paterno, apellido_materno, departamento, puesto, telefono, estado_empleado')
      .not('telefono', 'is', null)

    const empMatch = (emps || []).find((e) => phoneMatches(e.telefono, last10))
    if (empMatch) {
      const fullName = `${empMatch.nombre || ''} ${empMatch.apellido_paterno || ''} ${empMatch.apellido_materno || ''}`.trim()
      const puestoUp = String(empMatch.puesto || '').toUpperCase()
      const deptoUp = String(empMatch.departamento || '').toUpperCase()
      let rol = 'TRABAJADOR'
      if (puestoUp.includes('MEDICO') || puestoUp.includes('MÉDICO') || puestoUp.includes('DOCTOR') || deptoUp.includes('CLINICA') || deptoUp.includes('MEDICO')) {
        rol = 'ADMIN_MEDICO'
      } else if (puestoUp.includes('JEFE') || puestoUp.includes('SUPERINTENDENTE') || puestoUp.includes('SUPERVISOR')) {
        rol = 'JEFE_DEPARTAMENTO'
      }
      return {
        authorized: true,
        source: 'TABLA_EMPLEADOS',
        nombre: fullName,
        rol,
        departamento: deptoUp || 'GENERAL',
        telefono: digits,
        empleado: empMatch,
      }
    }
  }

  // 4. Si el modo prueba abierta está activo, permitir probar como ADMIN_MEDICO
  if (cfg.modo_prueba_abierta) {
    return {
      authorized: true,
      source: 'MODO_PRUEBA_ABIERTA',
      nombre: `Usuario Piloto (${digits.slice(-4) || 'Test'})`,
      rol: 'ADMIN_MEDICO',
      departamento: 'TODOS',
      telefono: digits,
      empleado: null,
    }
  }

  return {
    authorized: false,
    source: 'NO_REGISTRADO',
    nombre: 'No registrado',
    rol: 'BLOQUEADO',
    departamento: '',
    telefono: digits,
    empleado: null,
  }
}

function getEmpFullName(emp) {
  if (!emp) return ''
  return `${emp.nombre || ''} ${emp.apellido_paterno || ''} ${emp.apellido_materno || ''}`.replace(/\s+/g, ' ').trim()
}

function matchesDepartmentScope(userProfile, empDept) {
  if (userProfile.rol === 'ADMIN_MEDICO' || userProfile.departamento === 'TODOS') return true
  const target = normalizeText(empDept || '')
  const allowedList = String(userProfile.departamento || '')
    .split(',')
    .map((d) => normalizeText(d))
    .filter(Boolean)
  if (allowedList.length === 0) return true
  return allowedList.some((a) => target.includes(a) || a.includes(target))
}

function buildMenuMessage(userProfile) {
  const rolLabel =
    userProfile.rol === 'ADMIN_MEDICO'
      ? 'Médico / RH (Acceso Total Clínica)'
      : userProfile.rol === 'JEFE_DEPARTAMENTO'
      ? `Jefe de Departamento (${userProfile.departamento})`
      : 'Trabajador (Solo consulta personal)'

  if (userProfile.rol === 'TRABAJADOR') {
    return [
      `👋 *¡Hola, ${userProfile.nombre}!*`,
      `🏥 *Asistente Médico — Grupo Minero Bacís*`,
      `🔐 Nivel: _${rolLabel}_`,
      ``,
      `Escribe un número o pregunta directamente:`,
      `*1* — 📋 Ver estatus de mi Pase Médico`,
      `*2* — 🛏️ Ver mi cama en campamento`,
      ``,
      `_Ejemplo: "Estatus de mi pase"_`,
    ].join('\n')
  }

  const lines = [
    `👋 *¡Hola, ${userProfile.nombre}!*`,
    `🏥 *Plataforma Integral RH y Clínica — Grupo Minero Bacís*`,
    `🔐 Nivel: _${rolLabel}_`,
    ``,
    `Puedes escribirme *como hablas normalmente* o elegir una opción:`,
    `*1* — 🏥 Ver pases médicos vigentes hoy`,
    `*2* — 🔍 Ubicar a un trabajador o beneficiario (beneficiarios, pase, calendario, regreso y cama)`,
  ]
  if (userProfile.rol === 'ADMIN_MEDICO') {
    lines.push(`*3* — 💊 Medicamentos con stock bajo`)
    lines.push(`*4* — 📆 Personal quincenal (quién trabaja, quién descansa y cuándo regresa)`)
    lines.push(`*5* — 🔀 Vacantes abiertas de escalafón`)
    lines.push(``)
    lines.push(`💡 *Escríbeme natural como plática normal, por ejemplo:*`)
    lines.push(`• _"¿Dónde está Alberto Damián Quiñones, está trabajando hoy?"_`)
    lines.push(`• _"¿Qué beneficiarios tiene [nombre del trabajador]?"_`)
    lines.push(`• _"¿[Nombre de familiar] es beneficiaria?"_`)
    lines.push(`• _"¿Y cuándo regresa o cuándo descansa?"_ _(recuerda el contexto)_`)
    lines.push(`• _"¿Quiénes de los quincenales están descansando hoy?"_`)
    lines.push(`• _"¿Quién tiene pase médico hoy?"_`)
  } else {
    lines.push(`*3* — 📆 Calendario de quincenales / rol en mi área (${userProfile.departamento})`)
    lines.push(`*4* — 🔀 Vacantes abiertas de escalafón`)
    lines.push(``)
    lines.push(`💡 *Escríbeme natural, por ejemplo:*`)
    lines.push(`• _"¿Quién de mi área está descansando hoy?"_`)
    lines.push(`• _"¿Dónde está [nombre de tu área]?"_`)
  }
  return lines.join('\n')
}

async function fetchPasesWithRelations(supabase) {
  let res = await supabase
    .from('pases_medicos')
    .select(`
      *,
      empleados (id_empleado, numero_empleado, nombre, apellido_paterno, apellido_materno, puesto, departamento),
      pacientes (nombre_completo, parentesco),
      clinica_origen:cat_clinicas!pases_medicos_id_clinica_origen_fkey (nombre),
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

async function handlePasesVigentes(supabase, userProfile) {
  const allPases = await fetchPasesWithRelations(supabase)
  let vigentes = allPases.filter((p) => isPaseVigente(p))

  if (userProfile.rol === 'TRABAJADOR' && userProfile.empleado) {
    vigentes = vigentes.filter((p) => String(p.id_empleado) === String(userProfile.empleado.id_empleado))
  } else if (userProfile.rol === 'JEFE_DEPARTAMENTO') {
    vigentes = vigentes.filter(
      (p) =>
        p.compartido_departamentos !== false &&
        matchesDepartmentScope(userProfile, p.empleados?.departamento || p.departamento_pasajero || '')
    )
  }

  if (vigentes.length === 0) {
    const scopeTxt =
      userProfile.rol === 'JEFE_DEPARTAMENTO'
        ? `en *${userProfile.departamento}*`
        : userProfile.rol === 'TRABAJADOR'
        ? `a tu nombre`
        : `en la unidad`
    return `✅ No hay pases médicos vigentes activos en este momento ${scopeTxt}.`
  }

  const lines = [
    `🏥 *PASES MÉDICOS VIGENTES HOY (${vigentes.length})*`,
    userProfile.rol === 'JEFE_DEPARTAMENTO' ? `🏢 Área filtrada: *${userProfile.departamento}*` : `🌐 Vista general de Clínica`,
    ``,
  ]

  vigentes.slice(0, 12).forEach((p, idx) => {
    const empName = p.empleados ? getEmpFullName(p.empleados) : p.pacientes?.nombre_completo || 'Trabajador'
    const depto = p.empleados?.departamento || p.departamento_pasajero || 'Sin depto'
    const tipo = classifyPase(p)
    const destino = p.clinica_destino?.nombre || p.unidad_se_refiere || p.hospital_destino || 'Atención médica externa'
    const salida = formatFechaDMY(p.fecha_salida || p.fecha_salida_unidad || p.creado_el)
    const retorno = formatFechaDMY(p.fecha_retorno)
    lines.push(
      `*${idx + 1}. ${empName}* (${depto})\n` +
        `   • Tipo: *${tipo}* | Folio: \`${p.folio || String(p.id_pase).slice(0, 8)}\`\n` +
        `   • Salida: ${salida} | Retorno: ${retorno}\n` +
        `   • Destino: ${destino}`
    )
  })

  if (vigentes.length > 12) {
    lines.push(``)
    lines.push(`_...y ${vigentes.length - 12} pase(s) más. Pregunta por un nombre específico para ver el detalle._`)
  }
  return lines.join('\n')
}

async function handlePharmacyQuery(supabase, userProfile, queryText) {
  if (userProfile.rol !== 'ADMIN_MEDICO') {
    return `🔒 *Acceso Restringido:* La consulta de inventario de farmacia solo está habilitada para personal de *Clínica Médica y Dirección de RH*.`
  }

  const [medsRes, invRes, clinRes] = await Promise.all([
    supabase.from('cat_medicamentos').select('*').order('nombre'),
    supabase.from('inventario_clinicas').select('*'),
    supabase.from('cat_clinicas').select('id_clinica, nombre'),
  ])

  const meds = medsRes.data || []
  const inv = invRes.data || []
  const clinMap = new Map((clinRes.data || []).map((c) => [String(c.id_clinica), c.nombre]))

  const stockByMed = new Map()
  inv.forEach((row) => {
    const k = String(row.id_medicamento || '')
    const cur = stockByMed.get(k) || { total: 0, byClinic: [] }
    const qty = Math.max(0, Number(row.cantidad || 0))
    cur.total += qty
    cur.byClinic.push(`${clinMap.get(String(row.id_clinica)) || 'Clínica'}: *${qty}*`)
    stockByMed.set(k, cur)
  })

  const normQ = normalizeText(queryText)
  const isLowStockAsk =
    normQ === '3' ||
    normQ.includes('bajo') ||
    normQ.includes('agotad') ||
    normQ.includes('faltan') ||
    normQ.includes('alerta') ||
    normQ.includes('menos')

  if (isLowStockAsk) {
    const low = meds
      .map((m) => ({ med: m, stock: stockByMed.get(String(m.id_medicamento)) || { total: 0, byClinic: [] } }))
      .filter((x) => x.stock.total <= 10)
      .sort((a, b) => a.stock.total - b.stock.total)

    if (low.length === 0) {
      return `✅ *Farmacia al día:* Todos los ${meds.length} medicamentos tienen más de 10 unidades en existencia.`
    }

    const lines = [
      `⚠️ *MEDICAMENTOS CON STOCK BAJO (≤ 10 piezas)*`,
      `Se encontraron *${low.length}* de ${meds.length} claves:`,
      ``,
    ]
    low.slice(0, 15).forEach((item, i) => {
      const icon = item.stock.total === 0 ? '🔴' : '🟡'
      lines.push(
        `${icon} *${i + 1}. ${item.med.nombre}* ${item.med.presentacion ? `(${item.med.presentacion})` : ''} — Total: *${item.stock.total} pzas*`
      )
    })
    return lines.join('\n')
  }

  const tokens = extractSearchTokens(queryText).filter((t) => t !== 'bajo' && t !== 'alerta')
  if (tokens.length === 0) {
    return `💊 Hay *${meds.length}* medicamentos registrados en farmacia.\nEscribe el nombre del medicamento (ej: _"cuanto paracetamol hay"_) o escribe *"stock bajo"* para ver alertas.`
  }

  const matches = meds.filter((m) => {
    const hay = normalizeText(`${m.nombre || ''} ${m.sustancia_activa || ''} ${m.presentacion || ''}`)
    return tokens.some((t) => hay.includes(t))
  })

  if (matches.length === 0) {
    return `💊 No encontré ningún medicamento con *"${tokens.join(' ')}"* en el catálogo de farmacia.`
  }

  const lines = [`💊 *EXISTENCIA EN FARMACIA (${matches.length} coincidencia(s)):*`, ``]
  matches.slice(0, 8).forEach((m) => {
    const st = stockByMed.get(String(m.id_medicamento)) || { total: 0, byClinic: [] }
    const detail = st.byClinic.length > 0 ? st.byClinic.join(' | ') : 'Sin existencias registradas'
    lines.push(
      `• *${m.nombre}* ${m.presentacion ? `(${m.presentacion})` : ''}\n` +
        `   Total: *${st.total} unidad(es)* (${detail})`
    )
  })
  return lines.join('\n')
}

async function handleClinicSummary(supabase, userProfile) {
  if (userProfile.rol !== 'ADMIN_MEDICO') {
    return handlePasesVigentes(supabase, userProfile)
  }

  const today = new Date().toISOString().split('T')[0]
  const [pases, consRes, pacRes, medsRes, invRes] = await Promise.all([
    fetchPasesWithRelations(supabase),
    supabase.from('consultas_medicas').select('id_consulta, fecha, creado_el').order('fecha', { ascending: false }).limit(100),
    supabase.from('pacientes').select('id_paciente', { count: 'exact', head: true }),
    supabase.from('cat_medicamentos').select('id_medicamento'),
    supabase.from('inventario_clinicas').select('id_medicamento, cantidad'),
  ])

  const pasesVigentes = pases.filter((p) => isPaseVigente(p))
  const consultas = consRes.data || []
  const consultasHoy = consultas.filter((c) => String(c.fecha || c.creado_el || '').startsWith(today)).length

  const stockTotals = new Map()
  ;(invRes.data || []).forEach((r) => {
    const k = String(r.id_medicamento)
    stockTotals.set(k, (stockTotals.get(k) || 0) + Math.max(0, Number(r.cantidad || 0)))
  })
  const lowStockCount = (medsRes.data || []).filter((m) => (stockTotals.get(String(m.id_medicamento)) || 0) <= 10).length

  return [
    `🩺 *RESUMEN CLÍNICO EN VIVO — UNIDAD EL HERRERO*`,
    `📅 Fecha: *${formatFechaDMY(today)}*`,
    ``,
    `• 🏥 Pases Médicos Vigentes hoy: *${pasesVigentes.length}*`,
    `• 🩺 Consultas registradas hoy: *${consultasHoy}* (Total recientes: ${consultas.length})`,
    `• 👨‍👩‍👧‍👦 Padrón de pacientes / beneficiarios: *${pacRes.count || 0}*`,
    `• 💊 Medicamentos con stock bajo (≤10): *${lowStockCount}*`,
    ``,
    `_Escribe *1* para ver el detalle de pases vigentes o *3* para ver medicamentos con stock bajo._`,
  ].join('\n')
}

async function handlePersonLookup(supabase, userProfile, rawQuery) {
  if (userProfile.rol === 'TRABAJADOR') {
    if (!userProfile.empleado) {
      return `🔒 Solo puedes consultar tu propia información. Acude a RH para vincular tu número.`
    }
    return buildSingleEmployeeReport(supabase, userProfile, userProfile.empleado)
  }

  const tokens = extractSearchTokens(rawQuery)
  if (tokens.length === 0) {
    return `🔍 Dime el nombre o ficha del trabajador que buscas.\n_Ejemplo: "Dónde está José Zacarías Arana"_`
  }

  const [empsRes, pacsRes] = await Promise.all([
    supabase.from('empleados').select('*'),
    supabase
      .from('pacientes')
      .select('id_paciente, nombre_completo, parentesco, id_empleado, es_poblacion_general')
      .order('nombre_completo'),
  ])

  const emps = empsRes.data || []
  const allPacientes = pacsRes.data || []
  const empById = new Map(emps.map((e) => [String(e.id_empleado), e]))

  const scoreTextMatch = (targetText, numStr = '') => {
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
    .map((emp) => {
      const fullName = getEmpFullName(emp)
      const numStr = String(emp.numero_empleado || '').trim()
      const { score, matchedTokens } = scoreTextMatch(fullName, numStr)
      return { emp, fullName, score, matchedTokens }
    })
    .filter((x) => x.matchedTokens > 0 && (tokens.length === 1 ? x.score >= 15 : x.matchedTokens >= Math.min(2, tokens.length)))
    .sort((a, b) => b.score - a.score)

  // También buscar coincidencia directa por nombre de Beneficiario (esposa, hijos, familiares)
  const scoredBenefs = allPacientes
    .filter((p) => {
      const linkedEmp = p.id_empleado ? empById.get(String(p.id_empleado)) : null
      return isRealBeneficiaryRow(p, linkedEmp ? getEmpFullName(linkedEmp) : '')
    })
    .map((pac) => {
      const { score, matchedTokens } = scoreTextMatch(pac.nombre_completo || '')
      const linkedEmp = pac.id_empleado ? empById.get(String(pac.id_empleado)) : null
      return { pac, linkedEmp, score, matchedTokens }
    })
    .filter((x) => x.matchedTokens > 0 && (tokens.length === 1 ? x.score >= 15 : x.matchedTokens >= Math.min(2, tokens.length)))
    .sort((a, b) => b.score - a.score)

  const bestEmpScore = scored[0]?.score || 0
  const bestBenef = scoredBenefs[0]

  if (bestBenef && bestBenef.score > bestEmpScore) {
    const titular = bestBenef.linkedEmp
    if (titular && userProfile.rol === 'JEFE_DEPARTAMENTO' && !matchesDepartmentScope(userProfile, titular.departamento)) {
      return [
        `🔒 *Consulta fuera de tu departamento*`,
        `El beneficiario *${bestBenef.pac.nombre_completo}* está vinculado a un trabajador de otra área (*${titular.departamento || 'Otro departamento'}*).`,
        `Tu nivel (*Jefe de ${userProfile.departamento}*) solo permite consultar personal de tu departamento.`,
      ].join('\n')
    }

    const pasesAll = await fetchPasesWithRelations(supabase)
    const benefPases = pasesAll.filter(
      (p) =>
        String(p.id_paciente) === String(bestBenef.pac.id_paciente) ||
        normalizeText(p.pacientes?.nombre_completo || '') === normalizeText(bestBenef.pac.nombre_completo || '')
    )
    const activeBenefPass = benefPases.find((p) => isPaseVigente(p))
    const titularName = titular ? getEmpFullName(titular) : ''
    const isTitularActivo = titular && String(titular.estado_empleado || 'Activo').toLowerCase() === 'activo'
    const otrosBenefs = titular
      ? dedupeBeneficiaries(
          allPacientes.filter((p) => String(p.id_empleado) === String(titular.id_empleado)),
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
      const destino = activeBenefPass.clinica_destino?.nombre || activeBenefPass.unidad_se_refiere || activeBenefPass.hospital_destino || 'Atención médica externa'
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
      otrosBenefs.forEach((b, i) => {
        lines.push(`• ${i + 1}. *${b.nombre_completo}* — Parentesco: *${b.parentesco || 'Beneficiario'}*`)
      })
    }

    return { report: lines.join('\n'), matchedPersonName: titularName || bestBenef.pac.nombre_completo }
  }

  if (scored.length === 0) {
    return [
      `🔎 No encontré ningún trabajador ni beneficiario que coincida con *"${tokens.join(' ')}"* en el padrón.`,
      ``,
      `Intenta escribir al menos un nombre y apellido (ej: _"beneficiarios de zeferino nevarez"_ o el número de ficha).`,
    ].join('\n')
  }

  // Si es Jefe de Departamento, filtrar candidatos a su área para no exponer personal de otros departamentos
  const visibleScored =
    userProfile.rol === 'JEFE_DEPARTAMENTO'
      ? scored.filter((s) => matchesDepartmentScope(userProfile, s.emp.departamento))
      : scored

  if (visibleScored.length === 0 && scored.length > 0 && userProfile.rol === 'JEFE_DEPARTAMENTO') {
    const firstOut = scored[0]
    return [
      `🔒 *Consulta fuera de tu departamento*`,
      `Las coincidencias para *"${tokens.join(' ')}"* (ej. *${firstOut.fullName}*) pertenecen a otra área (*${firstOut.emp.departamento || 'Otro departamento'}*).`,
      `Tu nivel (*Jefe de ${userProfile.departamento}*) solo permite consultar personal de tu departamento.`,
    ].join('\n')
  }

  // Si hay varios muy empatados, mostrar opciones claras
  const top = visibleScored[0]
  const runnerUp = visibleScored[1]
  if (runnerUp && runnerUp.score >= top.score - 5 && visibleScored.length > 1) {
    const list = visibleScored
      .slice(0, 5)
      .map((s, i) => `${i + 1}. *${s.fullName}* (Ficha #${s.emp.numero_empleado || 'S/N'} — ${s.emp.departamento || 'Sin depto'})`)
      .join('\n')
    return `🔎 Encontré varias personas parecidas a *"${tokens.join(' ')}"*:\n\n${list}\n\n_Escribe el nombre más completo o su número de ficha._`
  }

  const targetEmp = top.emp

  // Validar jerarquía por departamento
  if (!matchesDepartmentScope(userProfile, targetEmp.departamento)) {
    return [
      `🔒 *Consulta fuera de tu departamento*`,
      `El trabajador *${top.fullName}* pertenece al área de *${targetEmp.departamento || 'Otra área'}*.`,
      `Tu nivel registrado (*${userProfile.rol} — ${userProfile.departamento}*) solo permite consultar personal de tu departamento.`,
    ].join('\n')
  }

  return buildSingleEmployeeReport(supabase, userProfile, targetEmp)
}

async function handleCalendarioQuincenales(supabase, userProfile, filtroModo = 'TODOS') {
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

  if (error) {
    return `⚠️ No pude leer el calendario en este momento (${error.message}).`
  }

  let list = (emps || []).filter((e) => {
    const isQ = isQuincenalEmployee(e)
    const hasCustomRole = Array.isArray(e.empleado_roles) && e.empleado_roles.length > 0
    return isQ || hasCustomRole
  })

  if (userProfile.rol === 'JEFE_DEPARTAMENTO') {
    list = list.filter((e) =>
      matchesDepartmentScope(
        userProfile,
        e.departamento || e.empleado_adscripciones?.[0]?.cat_departamentos?.departamento || ''
      )
    )
  }

  if (userProfile.rol === 'TRABAJADOR' && userProfile.empleado) {
    list = list.filter((e) => String(e.id_empleado) === String(userProfile.empleado.id_empleado))
  }

  const enriched = list.map((e) => ({
    emp: e,
    name: getEmpFullName(e),
    depto: e.departamento || e.empleado_adscripciones?.[0]?.cat_departamentos?.departamento || 'General',
    puesto: e.puesto || e.empleado_adscripciones?.[0]?.cat_puestos?.puesto || 'Staff',
    sched: computeEmployeeScheduleToday(e),
  }))

  const laborando = enriched.filter((x) => x.sched.status === 'Laborando')
  const descansando = enriched.filter((x) => x.sched.status === 'Descanso')
  const incidencias = enriched.filter((x) => x.sched.status === 'Incidencia')
  const sinRol = enriched.filter((x) => x.sched.status === 'Sin Rol')

  const lines = [
    `📆 *CALENDARIO DE PERSONAL QUINCENAL / CON ROL (${formatFechaDMY(new Date().toISOString().split('T')[0])})*`,
    `• 🟢 Trabajando hoy: *${laborando.length}* | 🏖️ En descanso hoy: *${descansando.length}* | 📋 Incidencia: *${incidencias.length}* | ⚙️ Sin fecha de rol: *${sinRol.length}*`,
    ``,
  ]

  if (filtroModo !== 'TRABAJANDO') {
    lines.push(`🏖️ *EN DESCANSO HOY Y CUÁNDO REGRESAN (${descansando.length}):*`)
    if (descansando.length === 0) {
      lines.push(`• Ninguno con fecha de descanso activa hoy.`)
    } else {
      descansando.slice(0, 10).forEach((x) => {
        lines.push(`• *${x.name}* (${x.depto}) — Rol ${x.sched.esquemaLabel} (Día ${x.sched.dayInPhase || '?'}/${x.sched.phaseTotal || '?'}) → *${x.sched.nextTransitionLabel}*`)
      })
    }
    lines.push(``)
  }

  if (filtroModo !== 'DESCANSO') {
    lines.push(`🟢 *TRABAJANDO HOY EN UNIDAD (${laborando.length}):*`)
    if (laborando.length === 0) {
      lines.push(`• Ninguno con guardia activa calculada hoy.`)
    } else {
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
    lines.push(``)
  }

  if (sinRol.length > 0) {
    lines.push(`_Nota: Hay ${sinRol.length} persona(s) quincenales sin fecha de inicio de rol capturada aún en /calendario._`)
  }

  return lines.join('\n')
}

async function handleEscalafonVacantes(supabase) {
  const { data: vacs, error } = await supabase
    .from('movimientos_vacantes')
    .select('id_vacante, folio_convocatoria, puesto_vacante, departamento_destino, plazas_totales, plazas_ocupadas, fecha_cierre_inscripcion, estatus_vacante')
    .order('fecha_apertura', { ascending: false })
    .limit(20)

  if (error) {
    return `⚠️ No pude consultar las vacantes de escalafón en este momento.`
  }

  const abiertas = (vacs || []).filter((v) => Math.max(0, Number(v.plazas_totales || 1) - Number(v.plazas_ocupadas || 0)) > 0)
  if (abiertas.length === 0) {
    return `📋 No hay vacantes de escalafón abiertas con plazas disponibles en este momento.`
  }

  const lines = [`🔀 *VACANTES DE ESCALAFÓN ABIERTAS (${abiertas.length}):*`, ``]
  abiertas.slice(0, 8).forEach((v, idx) => {
    const libres = Math.max(0, Number(v.plazas_totales || 1) - Number(v.plazas_ocupadas || 0))
    lines.push(
      `*${idx + 1}. ${v.puesto_vacante}* (${v.departamento_destino})\n` +
        `   • Folio: \`${v.folio_convocatoria}\` | Libres: *${libres}* | Cierre: ${formatFechaDMY(v.fecha_cierre_inscripcion)}`
    )
  })
  return lines.join('\n')
}

async function buildSingleEmployeeReport(supabase, userProfile, emp) {
  const empName = getEmpFullName(emp)
  const [pasesAll, consRes, camasRes, empSchedRes, benefRes] = await Promise.all([
    fetchPasesWithRelations(supabase),
    supabase
      .from('consultas_medicas')
      .select('fecha, creado_el')
      .eq('id_empleado', emp.id_empleado)
      .order('fecha', { ascending: false })
      .limit(1),
    supabase
      .from('campamento_camas')
      .select('numero, campamento_cuartos(nombre, campamentos(nombre, zona))')
      .eq('id_empleado', emp.id_empleado)
      .limit(1),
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
    supabase
      .from('pacientes')
      .select('id_paciente, nombre_completo, parentesco, es_poblacion_general')
      .eq('id_empleado', emp.id_empleado)
      .order('nombre_completo'),
  ])

  const empBeneficiarios = dedupeBeneficiaries(benefRes.data || [], empName)

  const fullEmp = empSchedRes.data || emp
  const sched = computeEmployeeScheduleToday(fullEmp)
  const regimenTxt = isQuincenalEmployee(fullEmp) ? 'Personal Quincenal / Staff' : 'Personal Semanal / Operativo'

  const empPases = pasesAll.filter((p) => {
    if (String(p.id_empleado) === String(emp.id_empleado)) return true
    const pName = normalizeText(p.pacientes?.nombre_completo || '')
    const acompName = normalizeText(p.acompanante || '')
    const targetNorm = normalizeText(empName)
    return (pName && pName === targetNorm) || (acompName && acompName.includes(targetNorm))
  })

  // Filtrar privacidad para Jefes de Departamento
  const visiblePases =
    userProfile.rol === 'ADMIN_MEDICO'
      ? empPases
      : empPases.filter((p) => p.compartido_departamentos !== false)

  const activePass = visiblePases.find((p) => isPaseVigente(p))
  const latestPass = visiblePases[0]
  const latestCons = (consRes.data || [])[0]
  const cama = (camasRes.data || [])[0]

  const lines = [
    `🔎 *FICHA OPERATIVA Y CALENDARIO*`,
    `👷 *${empName}* (Ficha #${emp.numero_empleado || 'S/N'})`,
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
    const destino = activePass.clinica_destino?.nombre || activePass.unidad_se_refiere || activePass.hospital_destino || 'Atención externa / Hospital'
    const pacienteNombre = activePass.pacientes?.nombre_completo || ''
    lines.push(`🚨 *ESTATUS MÉDICO HOY: CON ${tipo.toUpperCase()} VIGENTE*`)
    lines.push(`• Folio: \`${activePass.folio || String(activePass.id_pase).slice(0, 8)}\``)
    if (tipo.includes('Acompañante') && pacienteNombre) {
      lines.push(`• Acompaña a familiar: *${pacienteNombre}* (${activePass.parentesco || activePass.pacientes?.parentesco || 'Familiar'})`)
    }
    lines.push(`• Salida: *${formatFechaDMY(activePass.fecha_salida || activePass.fecha_salida_unidad || activePass.creado_el)}*`)
    lines.push(`• Retorno estimado: *${formatFechaDMY(activePass.fecha_retorno)}*`)
    lines.push(`• Destino: *${destino}*`)
    if (activePass.acompanante && String(activePass.acompanante).toUpperCase() !== 'NO' && String(activePass.acompanante).toUpperCase() !== 'NO REQUIERE') {
      lines.push(`• Acompañante registrado: ${activePass.acompanante}`)
    }
  } else {
    lines.push(`✅ *ESTATUS MÉDICO HOY: SIN PASE MÉDICO ACTIVO*`)
    lines.push(`_(No tiene ningún pase médico ni ausencia médica vigente hoy)._`)
    if (latestPass) {
      const tipoHist = classifyPase(latestPass)
      const pacHist = latestPass.pacientes?.nombre_completo
      const fechaHist = formatFechaDMY(latestPass.fecha_retorno || latestPass.fecha_salida || latestPass.fecha_salida_unidad || latestPass.creado_el)
      lines.push(
        `• 📜 Único registro histórico pasado (YA VENCIDO): \`${latestPass.folio || 'S/F'}\` (${tipoHist}${
          tipoHist.includes('Acompañante') && pacHist ? ` de ${pacHist}` : ''
        }) del ${fechaHist} — ya no está vigente hoy.`
      )
    }
  }

  if (latestCons) {
    const fechaC = formatFechaDMY(latestCons.fecha || latestCons.creado_el)
    lines.push(`• 🩺 Última atención en clínica: ${fechaC} _(motivo y diagnóstico reservados exclusivamente al expediente clínico)_`)
  }

  if (cama) {
    const campNom = cama.campamento_cuartos?.campamentos?.nombre || 'Campamento'
    const cuartoNom = cama.campamento_cuartos?.nombre || ''
    lines.push(`• 🛏️ Campamento asignado: *${campNom}* — Cuarto ${cuartoNom}, Cama #${cama.numero}`)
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
    empBeneficiarios.forEach((b, i) => {
      lines.push(`• ${i + 1}. *${b.nombre_completo}* — Parentesco: *${b.parentesco || 'Beneficiario'}*`)
    })
  }

  return { report: lines.join('\n'), matchedPersonName: empName }
}

export async function processMedicalMessage(supabase, senderPhone, rawText, configPath) {
  const cfg = loadContactsConfig(configPath)
  const userProfile = await resolveSenderProfile(supabase, senderPhone, configPath)

  if (!userProfile.authorized) {
    if (cfg.silenciar_no_registrados !== false) {
      return {
        userProfile,
        ignored: true,
        reply: null,
      }
    }
    return {
      userProfile,
      ignored: false,
      reply: [
        `🔒 *Acceso Restringido — Grupo Minero Bacís*`,
        ``,
        `El número *${userProfile.telefono}* no está registrado en la red autorizada del Asistente Médico/RH.`,
        `Si eres jefe de departamento, médico o colaborador, solicita a Recursos Humanos dar de alta tu celular.`,
      ].join('\n'),
    }
  }

  const session = getConversationSession(senderPhone)
  const text = String(rawText || '').trim()
  const norm = normalizeText(text)
  const activeGeminiKey = (cfg.gemini_api_key_custom || process.env.GEMINI_API_KEY || '').trim()
  const useAI = Boolean(cfg.usar_ia_gemini !== false && activeGeminiKey)

  const finalizeReply = async (factualOrObj, skipHumanize = false) => {
    const factualReply = typeof factualOrObj === 'string' ? factualOrObj : factualOrObj.report
    const matchedName = typeof factualOrObj === 'object' ? factualOrObj.matchedPersonName : ''

    if (!useAI || skipHumanize) {
      recordConversationTurn(session, text, factualReply, matchedName)
      return { userProfile, reply: factualReply, aiUsed: false }
    }
    const aiRes = await humanizeWhatsAppReplyWithGemini(
      activeGeminiKey,
      userProfile,
      text,
      factualReply,
      session.turns
    )
    const finalText = aiRes?.text || factualReply
    recordConversationTurn(session, text, finalText, matchedName)
    return {
      userProfile,
      reply: finalText,
      aiUsed: Boolean(aiRes?.text),
      aiModel: aiRes?.model,
    }
  }

  // 1. Opciones numéricas rápidas
  if (!norm || norm === 'menu' || norm === 'ayuda' || norm === 'inicio' || norm === '0') {
    const menu = buildMenuMessage(userProfile)
    recordConversationTurn(session, text, menu)
    return { userProfile, reply: menu, aiUsed: false }
  }
  if (norm === '1') {
    return finalizeReply(await handlePasesVigentes(supabase, userProfile))
  }
  if (norm === '2') {
    if (userProfile.rol === 'TRABAJADOR') {
      return finalizeReply(await handlePersonLookup(supabase, userProfile, ''))
    }
    return {
      userProfile,
      reply: `🔍 Dime el nombre o ficha de la persona (ej: _"¿Dónde está Alberto Damián Quiñones?"_).`,
      aiUsed: false,
    }
  }
  if (norm === '3') {
    if (userProfile.rol === 'ADMIN_MEDICO') {
      return finalizeReply(await handlePharmacyQuery(supabase, userProfile, 'stock bajo'))
    }
    return finalizeReply(await handleCalendarioQuincenales(supabase, userProfile, 'TODOS'))
  }
  if (norm === '4') {
    if (userProfile.rol === 'ADMIN_MEDICO') {
      return finalizeReply(await handleCalendarioQuincenales(supabase, userProfile, 'TODOS'))
    }
    return finalizeReply(await handleEscalafonVacantes(supabase))
  }
  if (norm === '5') {
    return finalizeReply(await handleEscalafonVacantes(supabase))
  }

  // 2. Clasificación fluida con memoria conversacional usando Gemini IA
  if (useAI) {
    const intent = await extractNaturalIntentWithGemini(
      activeGeminiKey,
      text,
      userProfile,
      session.turns,
      session.lastPersonName
    )
    if (intent?.accion) {
      if (intent.accion === 'MENU') {
        return finalizeReply(buildMenuMessage(userProfile), false)
      }
      if (intent.accion === 'CONVERSACION') {
        return finalizeReply(
          `El usuario envió un mensaje cordial o de seguimiento ("${text}"). Contesta con calidez, naturalidad y brevedad como compañero de RH/Clínica, manteniendo el hilo de la conversación.`,
          false
        )
      }
      if (intent.accion === 'PASES_HOY') {
        return finalizeReply(await handlePasesVigentes(supabase, userProfile))
      }
      if (intent.accion === 'CALENDARIO_DESCANSO') {
        return finalizeReply(await handleCalendarioQuincenales(supabase, userProfile, 'DESCANSO'))
      }
      if (intent.accion === 'CALENDARIO_TRABAJANDO') {
        return finalizeReply(await handleCalendarioQuincenales(supabase, userProfile, 'TRABAJANDO'))
      }
      if (intent.accion === 'CALENDARIO_QUINCENALES') {
        return finalizeReply(await handleCalendarioQuincenales(supabase, userProfile, 'TODOS'))
      }
      if (intent.accion === 'ESCALAFON_VACANTES') {
        return finalizeReply(await handleEscalafonVacantes(supabase))
      }
      if (intent.accion === 'STOCK_BAJO') {
        return finalizeReply(await handlePharmacyQuery(supabase, userProfile, 'stock bajo'))
      }
      if (intent.accion === 'FARMACIA') {
        return finalizeReply(await handlePharmacyQuery(supabase, userProfile, intent.busqueda || text))
      }
      if (intent.accion === 'RESUMEN_CLINICA') {
        return finalizeReply(await handleClinicSummary(supabase, userProfile))
      }
      if (intent.accion === 'BUSCAR_PERSONA') {
        const queryPerson = (intent.busqueda || session.lastPersonName || '').trim()
        if (queryPerson) {
          return finalizeReply(await handlePersonLookup(supabase, userProfile, queryPerson))
        }
      }
    }
  }

  // 3. Respaldo determinístico si Gemini no respondió
  if (norm === 'hola' || norm === 'buenas' || norm === 'buenos dias' || norm === 'buenas tardes') {
    const menu = buildMenuMessage(userProfile)
    recordConversationTurn(session, text, menu)
    return { userProfile, reply: menu, aiUsed: false }
  }

  if (norm.includes('quincenal') || norm.includes('descansando') || norm.includes('calendario') || (norm.includes('quien') && (norm.includes('regresa') || norm.includes('trabajando')))) {
    const mode = norm.includes('descans') || norm.includes('regresa') ? 'DESCANSO' : norm.includes('trabaj') ? 'TRABAJANDO' : 'TODOS'
    return finalizeReply(await handleCalendarioQuincenales(supabase, userProfile, mode))
  }

  if (norm.includes('vacante') || norm.includes('escalafon') || norm.includes('convocatoria')) {
    return finalizeReply(await handleEscalafonVacantes(supabase))
  }

  if (norm.includes('resumen') || norm.includes('reporte clinico') || norm.includes('consultas hoy') || norm.includes('cuantas consultas')) {
    return finalizeReply(await handleClinicSummary(supabase, userProfile))
  }

  if (
    norm.includes('stock') ||
    norm.includes('inventario') ||
    norm.includes('farmacia') ||
    norm.includes('medicamento') ||
    norm.includes('medicina') ||
    norm.includes('paracetamol') ||
    norm.includes('ibuprofeno') ||
    norm.includes('ketorolaco') ||
    norm.includes('amoxicilina') ||
    norm.includes('omeprazol') ||
    norm.includes('naproxeno') ||
    norm.includes('diclofenaco') ||
    norm.includes('cafeaspirina') ||
    norm.includes('agotado')
  ) {
    return finalizeReply(await handlePharmacyQuery(supabase, userProfile, text))
  }

  const tokensLeft = extractSearchTokens(text)
  if (
    (norm.includes('quien') || norm.includes('quienes') || norm.includes('lista') || norm.includes('cuales') || norm.includes('todos') || norm.includes('pases')) &&
    (norm.includes('pase') || norm.includes('medico') || norm.includes('clinica') || norm.includes('traslado') || norm.includes('hospital')) &&
    tokensLeft.length <= 1
  ) {
    return finalizeReply(await handlePasesVigentes(supabase, userProfile))
  }

  if (tokensLeft.length > 0) {
    return finalizeReply(await handlePersonLookup(supabase, userProfile, text))
  }

  // Si pregunta "¿cuándo regresa?" o "¿y qué beneficiarios tiene?" sin nombrar a nadie, usar la última persona consultada
  if (session.lastPersonName && (norm.includes('regresa') || norm.includes('descans') || norm.includes('cama') || norm.includes('pase') || norm.includes('rol') || norm.includes('trabaja') || norm.includes('beneficiari') || norm.includes('familiar') || norm.includes('espos') || norm.includes('hij') || norm.includes('seguro'))) {
    return finalizeReply(await handlePersonLookup(supabase, userProfile, session.lastPersonName))
  }

  return finalizeReply(`No logré ubicar qué dato necesitas revisar.\n\n` + buildMenuMessage(userProfile))
}
