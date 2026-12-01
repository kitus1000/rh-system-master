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
])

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

async function callGeminiText(apiKey: string, systemInstruction: string, userPrompt: string, maxOutputTokens = 380) {
  if (!apiKey) return { ok: false as const, error: 'Sin GEMINI_API_KEY' }
  let lastErr = ''
  for (const model of GEMINI_MODELS) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 8000)
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.35, maxOutputTokens },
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

async function handlePersonLookup(supabase: SupabaseClient, userProfile: WhatsAppUserProfile, rawQuery: string): Promise<string> {
  const tokens = extractSearchTokens(rawQuery)
  if (tokens.length === 0) return `🔍 Dime el nombre o ficha del trabajador que buscas.`

  const { data: emps } = await supabase
    .from('empleados')
    .select('id_empleado, numero_empleado, nombre, apellido_paterno, apellido_materno, departamento, puesto, estado_empleado')

  const scored = (emps || [])
    .map((emp: any) => {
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
      if (matchedTokens === tokens.length && tokens.length > 0) score += 40
      return { emp, fullName, score, matchedTokens }
    })
    .filter((x) => x.matchedTokens > 0 && (tokens.length === 1 ? x.score >= 15 : x.matchedTokens >= Math.min(2, tokens.length)))
    .sort((a, b) => b.score - a.score)

  if (scored.length === 0) return `🔎 No encontré ningún trabajador que coincida con *"${tokens.join(' ')}"*.`

  const visibleScored =
    userProfile.rol === 'JEFE_DEPARTAMENTO'
      ? scored.filter((s) => matchesDepartmentScope(userProfile, s.emp.departamento))
      : scored

  if (visibleScored.length === 0 && userProfile.rol === 'JEFE_DEPARTAMENTO') {
    return `🔒 *Consulta fuera de tu departamento:* Las coincidencias pertenecen a otra área distinta a *${userProfile.departamento}*.`
  }

  const top = visibleScored[0]
  if (visibleScored[1] && visibleScored[1].score >= top.score - 5 && visibleScored.length > 1) {
    const list = visibleScored
      .slice(0, 5)
      .map((s, i) => `${i + 1}. *${s.fullName}* (Ficha #${s.emp.numero_empleado || 'S/N'} — ${s.emp.departamento || 'Sin depto'})`)
      .join('\n')
    return `🔎 Encontré varias personas parecidas:\n\n${list}\n\n_Escribe el nombre completo o su número de ficha._`
  }

  const emp = top.emp
  const [pasesAll, consRes, camasRes] = await Promise.all([
    fetchPasesWithRelations(supabase),
    supabase.from('consultas_medicas').select('fecha, creado_el').eq('id_empleado', emp.id_empleado).order('fecha', { ascending: false }).limit(1),
    supabase.from('campamento_camas').select('numero, campamento_cuartos(nombre, campamentos(nombre))').eq('id_empleado', emp.id_empleado).limit(1),
  ])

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
    `🔎 *UBICACIÓN Y ESTATUS MÉDICO*`,
    `👷 *${top.fullName}* (Ficha #${emp.numero_empleado || 'S/N'})`,
    `🏢 Área: *${emp.departamento || 'Sin asignar'}* — ${emp.puesto || 'General'}`,
    `📌 Estado: *${emp.estado_empleado || 'Activo'}*`,
    ``,
  ]

  if (activePass) {
    const tipo = classifyPase(activePass)
    const destino = activePass.clinica_destino?.nombre || activePass.unidad_se_refiere || 'Atención médica externa'
    lines.push(`🚨 *ESTATUS ACTUAL HOY: CON ${tipo.toUpperCase()} VIGENTE*`)
    lines.push(`• Folio: \`${activePass.folio || String(activePass.id_pase).slice(0, 8)}\``)
    lines.push(`• Salida: *${formatFechaDMY(activePass.fecha_salida || activePass.fecha_salida_unidad || activePass.creado_el)}*`)
    lines.push(`• Retorno estimado: *${formatFechaDMY(activePass.fecha_retorno)}*`)
    lines.push(`• Destino: *${destino}*`)
  } else {
    lines.push(`✅ *ESTATUS MÉDICO HOY (${formatFechaDMY(new Date().toISOString().split('T')[0])}): SIN PASE MÉDICO ACTIVO*`)
    lines.push(`_(Disponible en su departamento, sin ausencia médica vigente)._`)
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

  return lines.join('\n')
}

export async function processServerWhatsAppMessage(senderPhone: string, rawText: string) {
  const supabase = getServiceSupabase()
  const userProfile = await resolveWhatsAppUser(supabase, senderPhone)

  if (!userProfile.authorized) {
    return { userProfile, ignored: true, reply: null as string | null, aiUsed: false }
  }

  const text = String(rawText || '').trim()
  const norm = normalizeText(text)
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim()

  const buildMenu = () =>
    [
      `👋 *¡Hola, ${userProfile.nombre}!*`,
      `🏥 *Plataforma Integral Médica — Grupo Minero Bacís*`,
      ``,
      `Puedes preguntarme de forma natural o escribir:`,
      `*1* — 🏥 Pases médicos vigentes hoy`,
      `*2* — 🔍 Ubicar a un trabajador (ej. _"donde esta ruben castro"_)`,
      userProfile.rol === 'ADMIN_MEDICO' ? `*3* — 💊 Medicamentos con stock bajo` : `*3* — 📊 Pases de mi área (${userProfile.departamento})`,
    ].join('\n')

  const finalize = async (factual: string, skipAI = false) => {
    if (!geminiKey || skipAI) return { userProfile, ignored: false, reply: factual, aiUsed: false }
    const hoyStr = new Date().toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' })
    const sys = `Eres el Asistente Oficial de la Clínica Médica y Recursos Humanos de Grupo Minero Bacís por WhatsApp. Hoy es ${hoyStr}.
Habla en español de México amable, claro y conciso.
REGLAS ESTRICTAS:
1. Usa ÚNICAMENTE los datos reales proporcionados. NUNCA inventes nada.
2. PRIVACIDAD CLÍNICA TOTAL: NUNCA menciones motivos médicos, síntomas ni diagnósticos (para ningún rol).
3. Si los datos dicen "SIN PASE MÉDICO ACTIVO", afirma claramente que HOY NO tiene pase vigente.`
    const ai = await callGeminiText(
      geminiKey,
      sys,
      `Usuario: ${userProfile.nombre} (${userProfile.rolOriginal || userProfile.rol})\nMensaje: "${text}"\n\nDATOS REALES:\n${factual}`
    )
    if (ai.ok) return { userProfile, ignored: false, reply: ai.text, aiUsed: true, aiModel: ai.model }
    return { userProfile, ignored: false, reply: factual, aiUsed: false }
  }

  if (!norm || norm === 'menu' || norm === 'hola' || norm === 'ayuda' || norm === '0') {
    return { userProfile, ignored: false, reply: buildMenu(), aiUsed: false }
  }
  if (norm === '1') return finalize(await handlePasesVigentes(supabase, userProfile))
  if (norm === '3') {
    return finalize(
      userProfile.rol === 'ADMIN_MEDICO'
        ? await handlePharmacyQuery(supabase, userProfile, 'stock bajo')
        : await handlePasesVigentes(supabase, userProfile)
    )
  }

  if (geminiKey) {
    const intentRes = await callGeminiText(
      geminiKey,
      `Responde SOLO JSON válido: {"accion":"BUSCAR_PERSONA|PASES_HOY|FARMACIA|STOCK_BAJO|MENU|CONVERSACION","busqueda":"nombre o medicamento si aplica"}`,
      `Mensaje: "${text}"`,
      100
    )
    if (intentRes.ok) {
      try {
        const m = intentRes.text.replace(/```json|```/gi, '').match(/\{[\s\S]*\}/)
        const parsed = m ? JSON.parse(m[0]) : null
        if (parsed?.accion === 'PASES_HOY') return finalize(await handlePasesVigentes(supabase, userProfile))
        if (parsed?.accion === 'STOCK_BAJO') return finalize(await handlePharmacyQuery(supabase, userProfile, 'stock bajo'))
        if (parsed?.accion === 'FARMACIA') return finalize(await handlePharmacyQuery(supabase, userProfile, parsed.busqueda || text))
        if (parsed?.accion === 'BUSCAR_PERSONA' && parsed.busqueda) return finalize(await handlePersonLookup(supabase, userProfile, parsed.busqueda))
        if (parsed?.accion === 'MENU') return { userProfile, ignored: false, reply: buildMenu(), aiUsed: false }
        if (parsed?.accion === 'CONVERSACION') {
          return finalize(`El usuario envió un mensaje cordial ("${text}"). Contesta amable y breve recordando que quedas a sus órdenes.`)
        }
      } catch {}
    }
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

  return { userProfile, ignored: false, reply: buildMenu(), aiUsed: false }
}
