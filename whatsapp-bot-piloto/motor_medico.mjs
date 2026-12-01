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
  'tiene', 'tienen', 'saco', 'salio', 'fue', 'vino', 'vino', 'esta', 'hoy', 'ahora', 'actualmente', 'estatus',
  'pase', 'pases', 'medico', 'medicos', 'medica', 'clinica', 'doctor', 'hospital', 'consulta', 'consultas',
  'acompanante', 'reposo', 'incapacidad', 'si', 'no', 'o', 'y', 'para', 'sobre', 'como', 'cuanto', 'cuantos',
  'hay', 'queda', 'quedan', 'tenemos', 'existe', 'stock', 'inventario', 'farmacia', 'medicina', 'medicamento', 'medicamentos'
])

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
    `🏥 *Plataforma Integral Médica — Grupo Minero Bacís*`,
    `🔐 Nivel: _${rolLabel}_`,
    ``,
    `Puedes escribirme *como hablas normalmente* o elegir una opción:`,
    `*1* — 🏥 Ver pases médicos vigentes hoy`,
    `*2* — 🔍 Buscar dónde está un trabajador (ej: _"donde esta jose zacarias arana"_)`,
  ]
  if (userProfile.rol === 'ADMIN_MEDICO') {
    lines.push(`*3* — 💊 Revisar medicamentos con stock bajo`)
    lines.push(`*4* — 🩺 Resumen de clínica hoy (pases y consultas)`)
    lines.push(``)
    lines.push(`💡 *Ejemplos que puedes preguntar:*`)
    lines.push(`• _"¿Dónde está José Zacarías Arana?"_`)
    lines.push(`• _"¿Quién tiene pase médico hoy?"_`)
    lines.push(`• _"¿Cuánto paracetamol queda?"_`)
    lines.push(`• _"Stock bajo"_`)
  } else {
    lines.push(`*3* — 📊 Resumen de personal en pase de mi departamento (${userProfile.departamento})`)
    lines.push(``)
    lines.push(`💡 *Ejemplos que puedes preguntar:*`)
    lines.push(`• _"¿Dónde está José Zacarías Arana?"_`)
    lines.push(`• _"¿Quién de mi área tiene pase médico hoy?"_`)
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
    const destino = p.clinica_destino?.nombre || p.hospital_destino || p.motivo || 'Atención médica'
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

  const { data: emps } = await supabase
    .from('empleados')
    .select('id_empleado, numero_empleado, nombre, apellido_paterno, apellido_materno, departamento, puesto, telefono, estado_empleado')

  const scored = (emps || [])
    .map((emp) => {
      const fullName = getEmpFullName(emp)
      const normName = normalizeText(fullName)
      const numStr = String(emp.numero_empleado || '').trim()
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

      // Bonus si todos los tokens coinciden
      if (matchedTokens === tokens.length && tokens.length > 0) score += 40
      return { emp, fullName, score, matchedTokens }
    })
    .filter((x) => x.matchedTokens > 0 && (tokens.length === 1 ? x.score >= 15 : x.matchedTokens >= Math.min(2, tokens.length)))
    .sort((a, b) => b.score - a.score)

  if (scored.length === 0) {
    return [
      `🔎 No encontré ningún trabajador que coincida con *"${tokens.join(' ')}"* en el padrón.`,
      ``,
      `Intenta escribir al menos un nombre y apellido (ej: _"donde esta zeferino nevarez"_ o el número de ficha).`,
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

async function buildSingleEmployeeReport(supabase, userProfile, emp) {
  const empName = getEmpFullName(emp)
  const [pasesAll, consRes, camasRes] = await Promise.all([
    fetchPasesWithRelations(supabase),
    supabase
      .from('consultas_medicas')
      .select('*')
      .eq('id_empleado', emp.id_empleado)
      .order('fecha', { ascending: false })
      .limit(3),
    supabase
      .from('campamento_camas')
      .select('numero, campamento_cuartos(nombre, campamentos(nombre, zona))')
      .eq('id_empleado', emp.id_empleado)
      .limit(2),
  ])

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
    `🔎 *UBICACIÓN Y ESTATUS MÉDICO*`,
    `👷 *${empName}* (Ficha #${emp.numero_empleado || 'S/N'})`,
    `🏢 Área: *${emp.departamento || 'Sin asignar'}* — ${emp.puesto || 'General'}`,
    `📌 Estado en Padrón: *${emp.estado_empleado || 'Activo'}*`,
    ``,
  ]

  if (activePass) {
    const tipo = classifyPase(activePass)
    const destino = activePass.clinica_destino?.nombre || activePass.unidad_se_refiere || activePass.hospital_destino || 'Atención externa / Hospital'
    const pacienteNombre = activePass.pacientes?.nombre_completo || ''
    lines.push(`🚨 *ESTATUS ACTUAL HOY: CON ${tipo.toUpperCase()} VIGENTE*`)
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
    if (userProfile.rol === 'ADMIN_MEDICO' && (activePass.motivo || activePass.padecimiento_actual)) {
      lines.push(`• Motivo clínico: ${activePass.motivo || activePass.padecimiento_actual}`)
    }
  } else {
    lines.push(`✅ *ESTATUS MÉDICO HOY (${formatFechaDMY(new Date().toISOString().split('T')[0])}): SIN PASE MÉDICO ACTIVO*`)
    lines.push(`_(No tiene ningún pase médico ni ausencia médica vigente hoy — disponible en su departamento)._`)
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
    if (userProfile.rol === 'ADMIN_MEDICO') {
      lines.push(``)
      lines.push(`🩺 *Última Consulta Clínica (${fechaC}):*`)
      lines.push(`• Diagnóstico: ${latestCons.diagnostico || latestCons.motivo_consulta || 'Registrada en expediente'}`)
      if (latestCons.medico) lines.push(`• Atendió: ${latestCons.medico}`)
    } else {
      lines.push(`• 🩺 Última visita a clínica registrada: ${fechaC} _(diagnóstico reservado al médico)_`)
    }
  }

  if (cama) {
    const campNom = cama.campamento_cuartos?.campamentos?.nombre || 'Campamento'
    const cuartoNom = cama.campamento_cuartos?.nombre || ''
    lines.push(`• 🛏️ Campamento asignado: *${campNom}* — Cuarto ${cuartoNom}, Cama #${cama.numero}`)
  }

  return lines.join('\n')
}

export async function processMedicalMessage(supabase, senderPhone, rawText, configPath) {
  const cfg = loadContactsConfig(configPath)
  const userProfile = await resolveSenderProfile(supabase, senderPhone, configPath)

  if (!userProfile.authorized) {
    // Modo silencioso por defecto: si no tiene celular registrado, NO contesta absolutamente nada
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

  const text = String(rawText || '').trim()
  const norm = normalizeText(text)
  const activeGeminiKey = (cfg.gemini_api_key_custom || process.env.GEMINI_API_KEY || '').trim()
  const useAI = Boolean(cfg.usar_ia_gemini !== false && activeGeminiKey)

  const finalizeReply = async (factualReply, skipHumanize = false) => {
    if (!useAI || skipHumanize) {
      return { userProfile, reply: factualReply, aiUsed: false }
    }
    const aiRes = await humanizeWhatsAppReplyWithGemini(activeGeminiKey, userProfile, text, factualReply)
    if (aiRes?.text) {
      return { userProfile, reply: aiRes.text, aiUsed: true, aiModel: aiRes.model }
    }
    return { userProfile, reply: factualReply, aiUsed: false }
  }

  // 1. Opciones numéricas rápidas (respuesta inmediata sin necesidad de reescritura pesada)
  if (!norm || norm === 'menu' || norm === 'ayuda' || norm === 'inicio' || norm === '0') {
    return { userProfile, reply: buildMenuMessage(userProfile), aiUsed: false }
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
      reply: `🔍 Escribe el nombre o ficha de la persona que quieres ubicar.\n_Ejemplo: "Dónde está José Zacarías Arana"_`,
      aiUsed: false,
    }
  }
  if (norm === '3') {
    if (userProfile.rol === 'ADMIN_MEDICO') {
      return finalizeReply(await handlePharmacyQuery(supabase, userProfile, 'stock bajo'))
    }
    return finalizeReply(await handlePasesVigentes(supabase, userProfile))
  }
  if (norm === '4') {
    return finalizeReply(await handleClinicSummary(supabase, userProfile))
  }

  // 2. Si Gemini IA está activo, clasificar primero la intención natural del lenguaje humano
  if (useAI) {
    const intent = await extractNaturalIntentWithGemini(activeGeminiKey, text, userProfile)
    if (intent?.accion) {
      if (intent.accion === 'MENU') {
        return finalizeReply(buildMenuMessage(userProfile), false)
      }
      if (intent.accion === 'CONVERSACION') {
        return finalizeReply(
          `El usuario envió un mensaje cordial o de cierre ("${text}"). Respóndele de forma breve, amable y natural recordándole que quedas a la orden para consultar pases médicos, ubicación de personal o farmacia.`,
          false
        )
      }
      if (intent.accion === 'PASES_HOY') {
        return finalizeReply(await handlePasesVigentes(supabase, userProfile))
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
      if (intent.accion === 'BUSCAR_PERSONA' && intent.busqueda) {
        return finalizeReply(await handlePersonLookup(supabase, userProfile, intent.busqueda))
      }
    }
  }

  // 3. Fallback determinístico (Nivel 1): si Gemini no está activo o no respondió
  if (norm === 'hola' || norm === 'buenas' || norm === 'buenos dias' || norm === 'buenas tardes') {
    return { userProfile, reply: buildMenuMessage(userProfile), aiUsed: false }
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
    norm.includes('cuanto ') ||
    norm.includes('cuantos ') ||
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
    tokensLeft.length <= 1 &&
    !tokensLeft.some((t) => t.length >= 4 && !['quien', 'quienes', 'lista', 'todos', 'cuales', 'vigentes', 'activos', 'area', 'depto', 'departamento', 'gente', 'personal'].includes(t))
  ) {
    return finalizeReply(await handlePasesVigentes(supabase, userProfile))
  }

  if (tokensLeft.length > 0) {
    return finalizeReply(await handlePersonLookup(supabase, userProfile, text))
  }

  return finalizeReply(`🤔 No entendí del todo tu mensaje.\n\n` + buildMenuMessage(userProfile))
}
