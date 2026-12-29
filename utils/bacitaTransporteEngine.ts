import { SupabaseClient } from '@supabase/supabase-js'
import { GoogleGenAI } from '@google/genai'
import {
  buildPassengerAuthorizedMessage,
  generateFolio,
  getServiceSupabase,
  notifyRhAdmins,
  sendBacitaWhatsApp,
} from '@/utils/whatsappSender'
import { formatFechaCorta, formatHoraCorta, normalizePhone, toWhatsAppMxPhone } from '@/utils/viajesPortal'
import { generateSeatingProposal } from '@/app/api/viajes-portal/bacita-acomodo/route'

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash-lite']

export interface BacitaWhatsAppResult {
  handled: boolean
  reply?: string
  ignored?: boolean
  aiUsed?: boolean
  userProfile?: {
    nombre: string
    rol: string
    source: string
  }
}

function phoneLast10(phone: string): string {
  const d = normalizePhone(phone)
  return d.length > 10 ? d.slice(-10) : d
}

/**
 * Determina si un mensaje pertenece al dominio de Bacita Viajes/Transporte
 * (para compartir el mismo número de WhatsApp Meta sin chocar con consultas médicas clínicas).
 */
export function isTransporteIntent(text: string): boolean {
  const s = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const medicalClinicalKeywords = [
    'stock',
    'farmacia',
    'medicamento',
    'receta',
    'consulta medica',
    'incapacidad',
    'expediente',
    'alergia',
    'diagnostico',
    'signos vitales',
    'doctor',
    'enfermeria',
  ]
  if (medicalClinicalKeywords.some((k) => s.includes(k))) return false

  const transportKeywords = [
    'bacita',
    'viaje',
    'viajar',
    'camion',
    'autobus',
    'camioneta',
    'avioneta',
    'vuelo',
    'volar',
    'reservar',
    'reservacion',
    'reserva',
    'boleto',
    'folio',
    'bac-',
    'raite',
    'raith',
    'rai ',
    'acomoda',
    'acomodo',
    'asiento',
    'autoriza',
    'rechaza',
    'chofer',
    'piloto',
    'programa',
    'salida',
    'salidas',
    'horario',
    'horarios',
    'cancelar',
    'pases medicos',
    'pase medico',
    'acompanante',
    'avisa',
    'avisale',
    'confirmacion',
  ]
  return transportKeywords.some((k) => s.includes(k))
}

async function callGeminiJson(prompt: string): Promise<any | null> {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) return null
  try {
    const ai = new GoogleGenAI({ apiKey })
    for (const model of GEMINI_MODELS) {
      try {
        const res = await ai.models.generateContent({ model, contents: prompt })
        const raw = res?.text?.trim()
        if (!raw) continue
        const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim()
        return JSON.parse(cleaned)
      } catch {
        // next model
      }
    }
  } catch {
    return null
  }
  return null
}

async function callGeminiHumanText(prompt: string, fallback: string): Promise<{ text: string; aiUsed: boolean }> {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) return { text: fallback, aiUsed: false }
  try {
    const ai = new GoogleGenAI({ apiKey })
    for (const model of GEMINI_MODELS) {
      try {
        const res = await ai.models.generateContent({ model, contents: prompt })
        const out = res?.text?.trim()
        if (out) return { text: out, aiUsed: true }
      } catch {
        // next model
      }
    }
  } catch {
    // fallback
  }
  return { text: fallback, aiUsed: false }
}

async function saveState(supabase: SupabaseClient, waPhone: string, estado: string, payload: any) {
  await supabase
    .from('viajes_whatsapp_estado')
    .upsert(
      [{ telefono: waPhone, estado, payload, actualizado_el: new Date().toISOString() }],
      { onConflict: 'telefono' }
    )
    .then(() => {})
}

async function clearState(supabase: SupabaseClient, waPhone: string) {
  await supabase.from('viajes_whatsapp_estado').delete().eq('telefono', waPhone).then(() => {})
}

async function findUpcomingTrips(supabase: SupabaseClient) {
  const today = new Date().toISOString().split('T')[0]
  const [{ data: viajes }, { data: asientos }] = await Promise.all([
    supabase
      .from('transporte_personal_viajes')
      .select('*')
      .gte('fecha', today)
      .neq('estado', 'Cancelado')
      .order('fecha', { ascending: true })
      .order('hora', { ascending: true })
      .limit(20),
    supabase.from('transporte_personal_asientos').select('id_viaje'),
  ])

  const occ = new Map<string, number>()
  for (const a of asientos || []) {
    occ.set(a.id_viaje, (occ.get(a.id_viaje) || 0) + 1)
  }

  return (viajes || []).map((v: any) => {
    const cap = String(v.tipo_vehiculo || '').toLowerCase().includes('avion') ? 4 : Number(v.capacidad_total || 37)
    const ocupados = occ.get(v.id_viaje) || 0
    return { ...v, capacidad_total: cap, ocupados, libres: Math.max(0, cap - ocupados) }
  })
}

/**
 * Motor principal de Bacita Transporte por WhatsApp (Meta Cloud API + Bot Render).
 */
export async function processBacitaTransporteWhatsApp(
  fromPhoneRaw: string,
  textRaw: string
): Promise<BacitaWhatsAppResult> {
  const supabase = getServiceSupabase()
  if (!supabase) return { handled: false }

  const text = String(textRaw || '').trim()
  const lower = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const waPhone = toWhatsAppMxPhone(fromPhoneRaw)
  const last10 = phoneLast10(fromPhoneRaw)

  if (!last10 || !text) return { handled: false }

  // 1. Check active conversation state first (e.g. replying "SÍ" / "NO")
  const { data: stateRow } = await supabase
    .from('viajes_whatsapp_estado')
    .select('*')
    .eq('telefono', waPhone)
    .maybeSingle()

  // 2. Identify sender: RH Admin vs Viajes Usuario vs Unknown
  const [{ data: rhAdmins }, { data: viajeUsers }, { data: perfilesRh }] = await Promise.all([
    supabase.from('viajes_rh_admins').select('*').eq('activo', true),
    supabase.from('viajes_usuarios').select('*'),
    supabase
      .from('perfiles')
      .select('id, nombre_completo, rol, telefono_consultorio')
      .not('telefono_consultorio', 'is', null),
  ])

  const rhMatch =
    (rhAdmins || []).find((r: any) => phoneLast10(r.telefono) === last10) ||
    (perfilesRh || []).find(
      (p: any) =>
        phoneLast10(p.telefono_consultorio) === last10 &&
        /admin|recursos|rh|transporte|jefe/i.test(String(p.rol || ''))
    )

  const isRh = Boolean(rhMatch)
  const userMatch = (viajeUsers || []).find((u: any) => phoneLast10(u.telefono) === last10)

  // Only take over if there's an active travel state OR the message is clearly about travel/Bacita
  if (!stateRow && !isTransporteIntent(text)) {
    return { handled: false }
  }

  const senderName = rhMatch?.nombre || rhMatch?.nombre_completo || userMatch?.nombre_completo || 'Compañero'
  const senderFirst = senderName.trim().split(' ')[0]

  // =========================================================================
  // A. HANDLE PENDING CONVERSATIONAL STATE (SI / NO confirmations!)
  // =========================================================================
  if (stateRow) {
    const isYes = /^(si|sí|ok|dale|confirmo|adelante|va|simon|claro)\b/i.test(text)
    const isNo = /^(no|cancelar|cancela|nel|nop|no puedo)\b/i.test(text)

    // 1) Employee replying to 2-3h attendance check
    if (stateRow.estado === 'esperando_confirmacion_abordaje' && (isYes || isNo)) {
      const p = stateRow.payload || {}
      await clearState(supabase, waPhone)

      if (isYes) {
        await supabase
          .from('transporte_personal_solicitudes')
          .update({ confirmacion_abordaje: 'Confirmado' })
          .eq('id_solicitud', p.id_solicitud)
          .then(() => {})

        return {
          handled: true,
          userProfile: { nombre: senderName, rol: 'PASAJERO', source: 'viajes_usuarios' },
          reply: `¡Perfecto, ${senderFirst}! 😊 Quedó confirmada tu asistencia para *${p.tipo_vehiculo} — ${p.ruta}* (${formatFechaCorta(p.fecha)} ${formatHoraCorta(p.hora)} hrs). ¡Te esperamos puntual y que tengas excelente viaje! 🌟`,
        }
      }

      // Passenger said NO -> free seat + alert RH + propose Avioneta waitlist!
      if (p.id_viaje && p.numero_asiento) {
        await supabase
          .from('transporte_personal_asientos')
          .delete()
          .eq('id_viaje', p.id_viaje)
          .eq('numero_asiento', p.numero_asiento)
      }
      await supabase
        .from('transporte_personal_solicitudes')
        .update({
          estatus: 'Cancelado',
          confirmacion_abordaje: 'Cancelado',
          numero_asiento: null,
        })
        .eq('id_solicitud', p.id_solicitud)
        .then(() => {})

      let waitlistNote = ''
      if (String(p.tipo_vehiculo || '').toLowerCase().includes('avion')) {
        const { data: waiting } = await supabase
          .from('transporte_personal_solicitudes')
          .select('nombre_completo, departamento, folio')
          .eq('fecha_sugerida', p.fecha)
          .eq('estatus', 'Lista de Espera')
          .order('creado_el', { ascending: true })
          .limit(1)
        if (waiting && waiting[0]) {
          waitlistNote = `\n✈️ *Siguiente en Lista de Espera:* ${waiting[0].nombre_completo} (${waiting[0].departamento}) — Folio ${waiting[0].folio || ''}. Responde *AUTORIZAR ${waiting[0].folio || ''}* para asignarle el lugar.`
        }
      }

      await notifyRhAdmins(
        supabase,
        `⚠️ *Aviso de Cancelación — Bacita*\n${p.nombre || senderName} avisó que *NO podrá abordar* hoy su ${p.tipo_vehiculo} (${p.ruta} ${formatHoraCorta(p.hora)}). Su lugar ya fue liberado.${waitlistNote}`,
        'alerta_rh',
        p.id_viaje
      )

      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'PASAJERO', source: 'viajes_usuarios' },
        reply: `¡Muchas gracias por avisarme con tiempo, ${senderFirst}! 😊 Ya liberé tu lugar y le avisé a RH para que puedan apoyar a otro compañero. ¡Cuídate mucho!`,
      }
    }

    // 2) RH confirming trip creation
    if (isRh && stateRow.estado === 'rh_confirmar_viaje' && (isYes || isNo)) {
      const p = stateRow.payload || {}
      await clearState(supabase, waPhone)
      if (isNo) {
        return {
          handled: true,
          userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
          reply: `Sin problema, ${senderFirst} 😊 Cancelé ese registro. Dime cuando quieras volver a programarlo.`,
        }
      }

      const cap = String(p.tipo_vehiculo || '').toLowerCase().includes('avion') ? 4 : Number(p.capacidad_total || 37)
      const { data: created, error } = await supabase
        .from('transporte_personal_viajes')
        .insert([
          {
            tipo_vehiculo: p.tipo_vehiculo,
            nombre_ruta: p.nombre_ruta,
            fecha: p.fecha,
            hora: p.hora,
            capacidad_total: cap,
            estado: 'Programado',
          },
        ])
        .select('id_viaje')
        .single()

      if (error) {
        return {
          handled: true,
          userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
          reply: `Ay, tuve un pequeño detalle al guardar el viaje: ${error.message}`,
        }
      }

      if (created?.id_viaje && p.chofer_nombre) {
        await supabase
          .from('transporte_personal_viajes')
          .update({ chofer_nombre: p.chofer_nombre })
          .eq('id_viaje', created.id_viaje)
          .then(() => {})
      }

      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
        reply: `¡Listo, ${senderFirst}! ✅ Ya quedó programado el viaje:\n• *Unidad:* ${p.tipo_vehiculo} (${cap} lugares)\n• *Ruta:* ${p.nombre_ruta}\n• *Fecha y hora:* ${formatFechaCorta(p.fecha)} a las ${formatHoraCorta(p.hora)} hrs\n• *Chofer/Piloto:* ${p.chofer_nombre || 'Por definir'}\n\nYa aparece disponible en el portal y los muros 😊`,
      }
    }

    // 3) RH confirming AI seat arrangement (ONLY previewed to RH, then saved & optionally notifies passengers WITHOUT seat numbers!)
    if (isRh && stateRow.estado === 'rh_confirmar_acomodo' && (isYes || isNo)) {
      const p = stateRow.payload || {}
      await clearState(supabase, waPhone)
      if (isNo) {
        return {
          handled: true,
          userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
          reply: `Entendido, ${senderFirst} 😊 No guardé cambios. Dime cómo prefieres reacomodarlos y con gusto armo otra propuesta.`,
        }
      }

      const assignments = Array.isArray(p.assignments) ? p.assignments : []
      await supabase.from('transporte_personal_asientos').delete().eq('id_viaje', p.id_viaje)
      if (assignments.length > 0) {
        await supabase.from('transporte_personal_asientos').insert(
          assignments.map((a: any) => ({
            id_viaje: p.id_viaje,
            numero_asiento: a.numero_asiento,
            nombre_pasajero: a.nombre_completo,
            departamento_pasajero: a.departamento || 'General',
          }))
        )
        for (const a of assignments) {
          await supabase
            .from('transporte_personal_solicitudes')
            .update({
              estatus: 'Asignado',
              id_viaje: p.id_viaje,
              numero_asiento: a.numero_asiento,
              chofer_nombre: p.chofer_nombre || null,
            })
            .eq('id_solicitud', a.id_solicitud)
        }
      }

      await saveState(supabase, waPhone, 'rh_confirmar_notificar_pasajeros', {
        id_viaje: p.id_viaje,
        chofer_nombre: p.chofer_nombre,
        ruta: p.ruta,
        tipo_vehiculo: p.tipo_vehiculo,
        fecha: p.fecha,
        hora: p.hora,
      })

      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
        reply: `¡Perfecto, ${senderFirst}! ✅ Ya guardé el acomodo interno de *${assignments.length}* pasajero(s) para el manifiesto de RH y del chofer.\n\n¿Quieres que ya les envíe su WhatsApp de *viaje autorizado* (solo unidad, ruta, hora y chofer — *sin decirles asiento* y omitiendo pases médicos)? Respóndeme *SÍ* o *NO* 😊`,
      }
    }

    // 4) RH confirming sending passenger notifications (NO seat numbers, NO medical passes)
    if (isRh && stateRow.estado === 'rh_confirmar_notificar_pasajeros' && (isYes || isNo)) {
      const p = stateRow.payload || {}
      await clearState(supabase, waPhone)
      if (isNo) {
        return {
          handled: true,
          userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
          reply: `Perfecto, ${senderFirst} 😊 Quedó guardado sin enviar mensajes todavía. Cuando gustes puedes avisarles desde /transporte.`,
        }
      }

      const { data: assigned } = await supabase
        .from('transporte_personal_solicitudes')
        .select('*')
        .eq('id_viaje', p.id_viaje)
        .eq('estatus', 'Asignado')

      let sent = 0
      let skippedMed = 0
      for (const s of assigned || []) {
        if (s.es_pase_medico || s.notificar_whatsapp === false) {
          skippedMed++
          continue
        }
        const ph = normalizePhone(s.celular_whatsapp || '')
        if (ph.length < 10) continue
        const msg = buildPassengerAuthorizedMessage({
          nombre: s.nombre_completo,
          tipoVehiculo: p.tipo_vehiculo,
          ruta: p.ruta,
          fecha: p.fecha,
          hora: p.hora,
          chofer: s.chofer_nombre || p.chofer_nombre,
          folio: s.folio || s.clave_confirmacion,
        })
        const r = await sendBacitaWhatsApp({
          supabase,
          phone: ph,
          nombreDestino: s.nombre_completo,
          mensaje: msg,
          tipoMensaje: 'confirmacion_viaje',
          idViaje: p.id_viaje,
        })
        if (r.ok) sent++
      }

      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
        reply: `¡Listo, ${senderFirst}! 📨 Envié/encolé *${sent}* mensaje(s) de viaje autorizado (sin número de asiento)${skippedMed > 0 ? ` y respeté en silencio *${skippedMed}* pase(s) médico(s)` : ''}. ¡Todo bajo control! 🌟`,
      }
    }

    // 5) RH confirming mass announcement
    if (isRh && stateRow.estado === 'rh_confirmar_aviso_masivo' && (isYes || isNo)) {
      const p = stateRow.payload || {}
      await clearState(supabase, waPhone)
      if (isNo) {
        return {
          handled: true,
          userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
          reply: `De acuerdo, ${senderFirst}, no envié el aviso masivo 😊`,
        }
      }

      const { data: pasajeros } = await supabase
        .from('transporte_personal_solicitudes')
        .select('*')
        .eq('id_viaje', p.id_viaje)
        .in('estatus', ['Asignado', 'Autorizado'])

      let sent = 0
      for (const s of pasajeros || []) {
        if (s.es_pase_medico || s.notificar_whatsapp === false) continue
        const ph = normalizePhone(s.celular_whatsapp || '')
        if (ph.length < 10) continue
        const first = String(s.nombre_completo || 'Compañero').trim().split(' ')[0]
        const msg = `¡Hola ${first}! 📢 Soy *Bacita* con un aviso de tu viaje (*${p.tipo_vehiculo} — ${p.ruta}* ${formatFechaCorta(p.fecha)} ${formatHoraCorta(p.hora)}):\n\n${p.mensaje}\n\n¡Cualquier cosa aquí estoy para apoyarte! 😊`
        const r = await sendBacitaWhatsApp({
          supabase,
          phone: ph,
          nombreDestino: s.nombre_completo,
          mensaje: msg,
          tipoMensaje: 'aviso_masivo',
          idViaje: p.id_viaje,
        })
        if (r.ok) sent++
      }

      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
        reply: `¡Listo, ${senderFirst}! 📢 Aviso enviado/encolado a *${sent}* pasajero(s) de ${p.ruta}.`,
      }
    }
  }

  // =========================================================================
  // B. RH ADMIN COMMANDS VIA WHATSAPP
  // =========================================================================
  if (isRh) {
    // 1) Quick Authorize / Reject by Folio: "autoriza BAC-1234" / "rechaza BAC-1234"
    const authMatch = text.match(/\b(autoriza|autorizar|aprueba|aprobar|rechaza|rechazar)\s+(bac-\d+|\d{4,6})\b/i)
    if (authMatch) {
      const verb = authMatch[1].toLowerCase()
      const folioCode = authMatch[2].toUpperCase().startsWith('BAC-') ? authMatch[2].toUpperCase() : `BAC-${authMatch[2]}`
      const approving = verb.startsWith('auto') || verb.startsWith('apru')

      const { data: sol } = await supabase
        .from('transporte_personal_solicitudes')
        .select('*')
        .or(`folio.eq.${folioCode},clave_confirmacion.eq.${folioCode}`)
        .maybeSingle()

      if (!sol) {
        return {
          handled: true,
          userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
          reply: `No encontré ninguna solicitud con folio *${folioCode}*, ${senderFirst} 🤔 Verifica el número por favor.`,
        }
      }

      const nextStatus = approving ? 'Autorizado' : 'Rechazado'
      await supabase
        .from('transporte_personal_solicitudes')
        .update({ estatus: nextStatus })
        .eq('id_solicitud', sol.id_solicitud)

      // Notify employee gently WITHOUT seat number
      const empPhone = normalizePhone(sol.celular_whatsapp || '')
      if (empPhone.length >= 10 && !sol.es_pase_medico && sol.notificar_whatsapp !== false) {
        const empFirst = String(sol.nombre_completo || '').trim().split(' ')[0]
        const empMsg = approving
          ? `¡Hola ${empFirst}! 😊 Soy *Bacita*. Te cuento con gusto que RH ya *AUTORIZÓ* tu solicitud *${folioCode}* (${sol.tipo_vehiculo} para el ${formatFechaCorta(sol.fecha_sugerida)}) ✅.\nEn cuanto se cierre la lista te confirmo la unidad, hora y chofer. ¡Un saludo!`
          : `Hola ${empFirst} 😊 Soy *Bacita*. RH revisó tu solicitud *${folioCode}* y por esta ocasión no fue posible autorizarla. Si necesitas revisar otra fecha u opción, por favor acércate con RH.`
        await sendBacitaWhatsApp({
          supabase,
          phone: empPhone,
          nombreDestino: sol.nombre_completo,
          mensaje: empMsg,
          tipoMensaje: 'autorizacion_preliminar',
        })
      }

      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
        reply: approving
          ? `¡Hecho, ${senderFirst}! ✅ Solicitud *${folioCode}* de *${sol.nombre_completo}* quedó *AUTORIZADA* (sin asignar asiento aún). Ya le avisé suavemente que está autorizada y que luego le confirmamos unidad y chofer.`
          : `Listo, ${senderFirst}. Solicitud *${folioCode}* de *${sol.nombre_completo}* quedó marcada como *Rechazada*.`,
      }
    }

    const upcoming = await findUpcomingTrips(supabase)
    const todayIso = new Date().toISOString().split('T')[0]

    // Use Gemini intent parser for rich natural RH instructions!
    const rhIntent = await callGeminiJson(`Eres el cerebro estructurado de Bacita (RH Transporte Grupo Bacís).
Fecha de hoy: ${todayIso}.
Viajes próximos existentes:
${JSON.stringify(upcoming.map((v) => ({ id_viaje: v.id_viaje, tipo: v.tipo_vehiculo, ruta: v.nombre_ruta, fecha: v.fecha, hora: v.hora, libres: v.libres, chofer: v.chofer_nombre })))}

Analiza el mensaje de RH y devuelve SOLO JSON válido con una de estas acciones:
1) "programar_viaje": si pide crear un viaje/vuelo/camión/camioneta. Campos: { "action":"programar_viaje", "tipo_vehiculo":"Autobús"|"Avioneta"|"Camioneta", "nombre_ruta":"...", "fecha":"YYYY-MM-DD", "hora":"HH:MM", "capacidad_total": 37|4, "chofer_nombre":"..." } (Avioneta SIEMPRE capacidad_total: 4).
2) "poner_raite": si pide agregar un raite ("pon un raite / raith / rai para X en lugar Y"). Campos: { "action":"poner_raite", "id_viaje":"...", "nombre_completo":"...", "numero_asiento": number|null, "departamento":"Raite" }
3) "pases_medicos": si pega nombres de pases médicos y acompañantes para apartar silenciosamente. Campos: { "action":"pases_medicos", "id_viaje":"...", "rows":[{"pase_medico":"...", "acompanante":"..."|null}] }
4) "acomodar": si pide acomodar asientos de un viaje ("acomoda el camión...", "primero mujeres..."). Campos: { "action":"acomodar", "id_viaje":"...", "instruccion":"..." }
5) "aviso_masivo": si pide avisar a todos los pasajeros de un viaje. Campos: { "action":"aviso_masivo", "id_viaje":"...", "mensaje":"..." }
6) "consulta": cualquier otra pregunta general de RH. Campos: { "action":"consulta" }

Mensaje de RH:
"${text.replace(/"/g, '\\"')}"`)

    // B1) Programar viaje (with 2-step confirmation)
    if (rhIntent?.action === 'programar_viaje') {
      if (!rhIntent.fecha) {
        const tipoAsk = String(rhIntent.tipo_vehiculo || '').toLowerCase().includes('avion')
          ? 'vuelo de *Avioneta (4 lugares)* ✈️'
          : String(rhIntent.tipo_vehiculo || '').toLowerCase().includes('camionet')
          ? 'viaje en *Camioneta (4 lugares)* 🚐'
          : 'viaje en *Autobús* 🚌'
        return {
          handled: true,
          aiUsed: true,
          userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
          reply: `¡Claro que sí, ${senderFirst}! 😊 Con mucho gusto programo el ${tipoAsk}.\n\nSolo pásame por favor:\n• *Fecha y hora* (ej. 31 de diciembre a las 6:30 am)\n• *Ruta* (Durango → Bacís o Bacís → Durango)\n• *Chofer / Piloto* (opcional)\n\nY enseguida te mando el resumen para confirmar 🌟`,
        }
      }
      const tipo = String(rhIntent.tipo_vehiculo || '').toLowerCase().includes('avion')
        ? 'Avioneta'
        : String(rhIntent.tipo_vehiculo || '').toLowerCase().includes('camionet')
        ? 'Camioneta'
        : 'Autobús'
      const cap = tipo === 'Avioneta' ? 4 : tipo === 'Camioneta' ? 4 : Number(rhIntent.capacidad_total || 37)
      const payload = {
        tipo_vehiculo: tipo,
        nombre_ruta: rhIntent.nombre_ruta || 'Durango - Bacís',
        fecha: rhIntent.fecha,
        hora: String(rhIntent.hora || '07:00').replace('.', ':'),
        capacidad_total: cap,
        chofer_nombre: rhIntent.chofer_nombre || '',
      }
      await saveState(supabase, waPhone, 'rh_confirmar_viaje', payload)
      return {
        handled: true,
        aiUsed: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
        reply: `¡Con mucho gusto, ${senderFirst}! 😊 Antes de guardarlo, confírmame si está correcto:\n\n• *Unidad:* ${payload.tipo_vehiculo} (${payload.capacidad_total} lugares)\n• *Ruta:* ${payload.nombre_ruta}\n• *Fecha:* ${formatFechaCorta(payload.fecha)} a las ${formatHoraCorta(payload.hora)} hrs\n• *Chofer/Piloto:* ${payload.chofer_nombre || 'Por definir'}\n\nRespóndeme *SÍ* para programarlo o *NO* para cancelar.`,
      }
    }

    // B2) Poner un Raite
    if (rhIntent?.action === 'poner_raite' && rhIntent.nombre_completo) {
      const viaje = upcoming.find((v) => v.id_viaje === rhIntent.id_viaje) || upcoming[0]
      if (!viaje) {
        return {
          handled: true,
          aiUsed: true,
          userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
          reply: `No encontré un viaje próximo programado para asignar el raite de *${rhIntent.nombre_completo}*, ${senderFirst} 😅 ¿Me indicas cuál viaje programamos primero?`,
        }
      }

      const { data: occRows } = await supabase
        .from('transporte_personal_asientos')
        .select('numero_asiento')
        .eq('id_viaje', viaje.id_viaje)
      const used = new Set<number>((occRows || []).map((r: any) => Number(r.numero_asiento)))

      let chosenSeat: number | null = rhIntent.numero_asiento ? Number(rhIntent.numero_asiento) : null
      if (chosenSeat && (chosenSeat < 1 || chosenSeat > viaje.capacidad_total || used.has(chosenSeat))) {
        chosenSeat = null
      }
      if (!chosenSeat) {
        for (let i = 1; i <= viaje.capacidad_total; i++) {
          if (!used.has(i)) {
            chosenSeat = i
            break
          }
        }
      }

      if (!chosenSeat) {
        return {
          handled: true,
          aiUsed: true,
          userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
          reply: `Ay ${senderFirst}, el viaje *${viaje.nombre_ruta}* (${formatFechaCorta(viaje.fecha)}) ya está lleno (${viaje.capacidad_total}/${viaje.capacidad_total}) 😅 No quedó espacio libre para el raite de *${rhIntent.nombre_completo}*.`,
        }
      }

      const folio = generateFolio()
      const { data: sol } = await supabase
        .from('transporte_personal_solicitudes')
        .insert([
          {
            nombre_completo: rhIntent.nombre_completo,
            departamento: rhIntent.departamento || 'Raite',
            celular_whatsapp: '0000000000',
            tipo_vehiculo: viaje.tipo_vehiculo,
            fecha_sugerida: viaje.fecha,
            estatus: 'Asignado',
            id_viaje: viaje.id_viaje,
            numero_asiento: chosenSeat,
            chofer_nombre: viaje.chofer_nombre || null,
            clave_confirmacion: folio,
          },
        ])
        .select('id_solicitud')
        .single()

      if (sol?.id_solicitud) {
        await supabase
          .from('transporte_personal_solicitudes')
          .update({ folio, es_raite: true, notificar_whatsapp: false })
          .eq('id_solicitud', sol.id_solicitud)
          .then(() => {})
      }

      await supabase.from('transporte_personal_asientos').insert([
        {
          id_viaje: viaje.id_viaje,
          numero_asiento: chosenSeat,
          nombre_pasajero: `${rhIntent.nombre_completo} [Raite]`,
          departamento_pasajero: 'Raite',
        },
      ])

      return {
        handled: true,
        aiUsed: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
        reply: `¡Listo, ${senderFirst}! 🚐 Ya aparté el *raite*:\n• *Pasajero:* ${rhIntent.nombre_completo}\n• *Viaje:* ${viaje.tipo_vehiculo} — ${viaje.nombre_ruta} (${formatFechaCorta(viaje.fecha)} ${formatHoraCorta(viaje.hora)})\n• *Lugar interno (solo RH/Chofer):* Asiento #${chosenSeat}\n• *Folio:* ${folio} 😊`,
      }
    }

    // B3) Pegar Pases Médicos y Acompañantes silenciosamente
    if (rhIntent?.action === 'pases_medicos' && Array.isArray(rhIntent.rows) && rhIntent.rows.length > 0) {
      const viaje = upcoming.find((v) => v.id_viaje === rhIntent.id_viaje) || upcoming.find((v) => !String(v.tipo_vehiculo).toLowerCase().includes('avion')) || upcoming[0]
      if (!viaje) {
        return {
          handled: true,
          aiUsed: true,
          userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
          reply: `No encontré un viaje próximo para apartar esos pases médicos, ${senderFirst}. ¿Cuál fecha programamos primero?`,
        }
      }

      const { data: occRows } = await supabase
        .from('transporte_personal_asientos')
        .select('numero_asiento')
        .eq('id_viaje', viaje.id_viaje)
      const used = new Set<number>((occRows || []).map((r: any) => Number(r.numero_asiento)))

      const takeSeat = (): number | null => {
        for (let i = 1; i <= viaje.capacidad_total; i++) {
          if (!used.has(i)) {
            used.add(i)
            return i
          }
        }
        return null
      }

      const summaryLines: string[] = []
      for (const pair of rhIntent.rows) {
        const pac = String(pair.pase_medico || '').trim()
        const ac = String(pair.acompanante || '').trim()
        if (!pac) continue
        const s1 = takeSeat()
        const f1 = generateFolio()
        const { data: ins1 } = await supabase
          .from('transporte_personal_solicitudes')
          .insert([
            {
              nombre_completo: pac,
              departamento: 'Pase Médico',
              celular_whatsapp: '0000000000',
              tipo_vehiculo: viaje.tipo_vehiculo,
              fecha_sugerida: viaje.fecha,
              estatus: s1 ? 'Asignado' : 'Autorizado',
              id_viaje: viaje.id_viaje,
              numero_asiento: s1,
              clave_confirmacion: f1,
            },
          ])
          .select('id_solicitud')
          .single()
        if (ins1?.id_solicitud) {
          await supabase
            .from('transporte_personal_solicitudes')
            .update({ folio: f1, es_pase_medico: true, notificar_whatsapp: false })
            .eq('id_solicitud', ins1.id_solicitud)
            .then(() => {})
        }
        if (s1) {
          await supabase.from('transporte_personal_asientos').insert([
            { id_viaje: viaje.id_viaje, numero_asiento: s1, nombre_pasajero: `${pac} [Pase Médico]`, departamento_pasajero: 'Pase Médico' },
          ])
        }
        let line = `• ${pac} (Asiento #${s1 || 'pend.'})`

        if (ac && !['no', 'ninguno', 'sin acompañante', 'n/a'].includes(ac.toLowerCase())) {
          const s2 = takeSeat()
          const f2 = generateFolio()
          const { data: ins2 } = await supabase
            .from('transporte_personal_solicitudes')
            .insert([
              {
                nombre_completo: ac,
                departamento: 'Acompañante Médico',
                celular_whatsapp: '0000000000',
                tipo_vehiculo: viaje.tipo_vehiculo,
                fecha_sugerida: viaje.fecha,
                estatus: s2 ? 'Asignado' : 'Autorizado',
                id_viaje: viaje.id_viaje,
                numero_asiento: s2,
                clave_confirmacion: f2,
              },
            ])
            .select('id_solicitud')
            .single()
          if (ins2?.id_solicitud) {
            await supabase
              .from('transporte_personal_solicitudes')
              .update({ folio: f2, es_pase_medico: true, es_acompanante_medico: true, acompanante_de: pac, notificar_whatsapp: false })
              .eq('id_solicitud', ins2.id_solicitud)
              .then(() => {})
          }
          if (s2) {
            await supabase.from('transporte_personal_asientos').insert([
              { id_viaje: viaje.id_viaje, numero_asiento: s2, nombre_pasajero: `${ac} [Acomp.]`, departamento_pasajero: 'Acompañante Médico' },
            ])
          }
          line += ` + Acomp.: ${ac} (#${s2 || 'pend.'})`
        }
        summaryLines.push(line)
      }

      return {
        handled: true,
        aiUsed: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
        reply: `¡Listo, ${senderFirst}! 🏥 Aparté los lugares de *Pases Médicos* en *${viaje.tipo_vehiculo} — ${viaje.nombre_ruta}* (${formatFechaCorta(viaje.fecha)}) *sin mandarles WhatsApp*:\n\n${summaryLines.join('\n')}\n\nQuedaron registrados en silencio solo para control de RH y el chofer 😊`,
      }
    }

    // B4) Acomodar asientos con IA (vista previa SOLO a RH!)
    if (rhIntent?.action === 'acomodar') {
      const viaje = upcoming.find((v) => v.id_viaje === rhIntent.id_viaje) || upcoming[0]
      if (!viaje) {
        return {
          handled: true,
          aiUsed: true,
          userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
          reply: `No encontré un viaje próximo para acomodar, ${senderFirst} 😅`,
        }
      }

      const { data: sols } = await supabase
        .from('transporte_personal_solicitudes')
        .select('*')
        .order('creado_el', { ascending: true })

      const userByTel = new Map((viajeUsers || []).map((u: any) => [u.telefono, u]))
      const vTipo = String(viaje.tipo_vehiculo || '').toLowerCase()
      const candidates = (sols || [])
        .filter((s: any) => {
          if (['Cancelado', 'Rechazado', 'Por cuenta propia', 'Lista de Espera'].includes(s.estatus)) return false
          if (s.id_viaje === viaje.id_viaje) return true
          return !s.id_viaje && s.fecha_sugerida === viaje.fecha && String(s.tipo_vehiculo || '').toLowerCase() === vTipo
        })
        .map((s: any) => {
          const u = userByTel.get(s.celular_whatsapp)
          return { ...s, genero: s.genero || u?.genero || 'No especificado', notas_asiento: s.notas_asiento || u?.notas_asiento }
        })

      const prop = await generateSeatingProposal({
        viaje,
        passengers: candidates,
        instruccion: rhIntent.instruccion || text,
      })

      if (prop.assignments.length === 0) {
        return {
          handled: true,
          aiUsed: true,
          userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
          reply: `Para *${viaje.nombre_ruta}* (${formatFechaCorta(viaje.fecha)}) todavía no hay pasajeros autorizados/pendientes para acomodar, ${senderFirst} 😊`,
        }
      }

      await saveState(supabase, waPhone, 'rh_confirmar_acomodo', {
        id_viaje: viaje.id_viaje,
        ruta: viaje.nombre_ruta,
        tipo_vehiculo: viaje.tipo_vehiculo,
        fecha: viaje.fecha,
        hora: viaje.hora,
        chofer_nombre: viaje.chofer_nombre,
        assignments: prop.assignments,
      })

      const previewLines = prop.assignments.map((a) => {
        const tag = a.es_pase_medico ? ' [Pase Médico]' : a.es_raite ? ' [Raite]' : ''
        return `• Asiento *#${a.numero_asiento}*: ${a.nombre_completo} (${a.departamento})${tag}`
      })

      return {
        handled: true,
        aiUsed: prop.aiUsed,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
        reply: `📋 *Propuesta de Acomodo (SOLO PARA RH)*\n*${viaje.tipo_vehiculo} — ${viaje.nombre_ruta}* (${formatFechaCorta(viaje.fecha)} ${formatHoraCorta(viaje.hora)})\n_${prop.summary}_\n\n${previewLines.join('\n')}\n\n¿Te parece bien así? Respóndeme *SÍ* para guardarlo (después te preguntaré si deseas avisar a los pasajeros sin decirles asiento) o *NO* para cambiarlo 😊`,
      }
    }

    // B5) Aviso Masivo por WhatsApp
    if (rhIntent?.action === 'aviso_masivo' && rhIntent.mensaje) {
      const viaje = upcoming.find((v) => v.id_viaje === rhIntent.id_viaje) || upcoming[0]
      if (!viaje) {
        return {
          handled: true,
          aiUsed: true,
          userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
          reply: `No encontré el viaje para enviar ese aviso, ${senderFirst}. Indícame qué viaje es por favor.`,
        }
      }
      await saveState(supabase, waPhone, 'rh_confirmar_aviso_masivo', {
        id_viaje: viaje.id_viaje,
        ruta: viaje.nombre_ruta,
        tipo_vehiculo: viaje.tipo_vehiculo,
        fecha: viaje.fecha,
        hora: viaje.hora,
        mensaje: rhIntent.mensaje,
      })
      return {
        handled: true,
        aiUsed: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'viajes_rh_admins' },
        reply: `📢 Voy a enviar este aviso a todos los pasajeros de *${viaje.tipo_vehiculo} — ${viaje.nombre_ruta}* (${formatFechaCorta(viaje.fecha)}) _(omitiendo pases médicos)_:\n\n"${rhIntent.mensaje}"\n\n¿Me confirmas con *SÍ* o *NO*?`,
      }
    }
  }

  // =========================================================================
  // C. UNKNOWN / UNREGISTERED PHONE (Friendly, safe, NEVER leaks schedules!)
  // =========================================================================
  if (!isRh && !userMatch) {
    return {
      handled: true,
      userProfile: { nombre: 'No registrado', rol: 'NO_REGISTRADO', source: 'none' },
      reply: `¡Hola! 😊 Soy *Bacita*, asistente de viajes de *Grupo Bacís*.\nAún no tengo registrado tu número en el portal de transporte. Por favor crea tu perfil en el portal de viajes o comunícate con *RH* para darte de alta y poder ayudarte con tus salidas y reservaciones 🌟`,
    }
  }

  if (!isRh && userMatch && userMatch.estatus !== 'Activo') {
    return {
      handled: true,
      userProfile: { nombre: userMatch.nombre_completo, rol: 'PENDIENTE', source: 'viajes_usuarios' },
      reply: `¡Hola ${senderFirst}! 😊 Soy *Bacita*. Tu perfil todavía está pendiente de autorización por RH. En cuanto lo activen te aviso para que puedas ver salidas y reservar tus viajes 🌟`,
    }
  }

  // =========================================================================
  // D. REGISTERED EMPLOYEE / TRAVELER FLOW
  // =========================================================================
  const tipoAcceso = isRh ? 'Avioneta' : userMatch?.tipo_acceso || 'Camion'

  // Check if user has a 1-flight special pass
  const { data: specialAccess } = userMatch
    ? await supabase
        .from('viajes_accesos_especiales')
        .select('id_viaje')
        .eq('id_usuario', userMatch.id_usuario)
        .eq('estatus', 'Activo')
    : { data: [] as any[] }

  const specialIds = new Set((specialAccess || []).map((a: any) => a.id_viaje))
  const canSeeFlights = tipoAcceso === 'Avioneta' || specialIds.size > 0

  // STRICT RULE: If non-flight user asks for Avioneta / vuelo -> kind redirect to RH!
  const asksForFlight = /\b(avioneta|avion|vuelo|vuelos|volar)\b/i.test(lower)
  if (asksForFlight && !canSeeFlights) {
    return {
      handled: true,
      userProfile: { nombre: senderName, rol: tipoAcceso, source: 'viajes_usuarios' },
      reply: `¡Hola ${senderFirst}! 😊 Con mucho gusto te apoyo. Por el momento tu celular no está registrado en la lista de *vuelos de avioneta*, así que para agendar un vuelo necesitas comunicarte directamente con *RH*.\n\nSi gustas, sí puedo mostrarte enseguida las próximas salidas en *camión* o *camioneta* 🚌✨`,
    }
  }

  const upcomingAll = await findUpcomingTrips(supabase)
  const visibleTrips = upcomingAll.filter((v) => {
    const isPlane = String(v.tipo_vehiculo || '').toLowerCase().includes('avion')
    if (!isPlane) return true
    return tipoAcceso === 'Avioneta' || specialIds.has(v.id_viaje)
  })

  // Cancel booking by folio: "cancelar BAC-1234"
  const cancelMatch = text.match(/\bcancela(?:r)?\s+(bac-\d+)\b/i)
  if (cancelMatch) {
    const folioCode = cancelMatch[1].toUpperCase()
    const { data: sol } = await supabase
      .from('transporte_personal_solicitudes')
      .select('*')
      .eq('folio', folioCode)
      .maybeSingle()

    if (!sol) {
      return {
        handled: true,
        userProfile: { nombre: senderName, rol: tipoAcceso, source: 'viajes_usuarios' },
        reply: `No encontré el folio *${folioCode}*, ${senderFirst} 🤔 ¿Me verificas el número por favor?`,
      }
    }

    if (sol.id_viaje && sol.numero_asiento) {
      await supabase
        .from('transporte_personal_asientos')
        .delete()
        .eq('id_viaje', sol.id_viaje)
        .eq('numero_asiento', sol.numero_asiento)
    }
    await supabase
      .from('transporte_personal_solicitudes')
      .update({ estatus: 'Cancelado', numero_asiento: null })
      .eq('id_solicitud', sol.id_solicitud)

    await notifyRhAdmins(
      supabase,
      `⚠️ *Cancelación recibida — Bacita*\n${sol.nombre_completo} canceló su solicitud *${folioCode}* (${sol.tipo_vehiculo} ${formatFechaCorta(sol.fecha_sugerida)}). Su lugar quedó libre.`,
      'alerta_rh',
      sol.id_viaje
    )

    return {
      handled: true,
      userProfile: { nombre: senderName, rol: tipoAcceso, source: 'viajes_usuarios' },
      reply: `¡Listo, ${senderFirst}! 😊 Tu reservación *${folioCode}* quedó cancelada y ya le avisé a RH para liberar tu espacio. ¡Gracias por avisar!`,
    }
  }

  // Detect reservation intent ("quiero reservar / apártame / quiero viajar el...")
  const wantsToBook = /\b(reserv|apart|quiero viajar|me apuntas|apuntame|necesito viajar|voy a viajar|agendar|agendame)\b/i.test(lower)
  if (wantsToBook && userMatch) {
    // Pick best matching trip using Gemini (or simple match)
    const bookingPlan = await callGeminiJson(`El empleado ${userMatch.nombre_completo} (${userMatch.departamento}, acceso: ${tipoAcceso}) quiere reservar un viaje.
Viajes disponibles para este usuario:
${JSON.stringify(visibleTrips.map((v) => ({ id_viaje: v.id_viaje, tipo: v.tipo_vehiculo, ruta: v.nombre_ruta, fecha: v.fecha, hora: v.hora, libres: v.libres })))}

Mensaje del empleado: "${text.replace(/"/g, '\\"')}"
Devuelve SOLO JSON válido:
{ "id_viaje": "uuid o null si no está claro cuál salida elige", "peso_equipaje": "texto opcional o null" }`)

    const chosenTrip =
      visibleTrips.find((v) => v.id_viaje === bookingPlan?.id_viaje) ||
      (visibleTrips.length === 1 ? visibleTrips[0] : null)

    if (chosenTrip) {
      const isPlane = String(chosenTrip.tipo_vehiculo || '').toLowerCase().includes('avion')
      const isWaitlist = isPlane && chosenTrip.libres <= 0
      const folio = generateFolio()

      const { data: inserted } = await supabase
        .from('transporte_personal_solicitudes')
        .insert([
          {
            nombre_completo: userMatch.nombre_completo,
            departamento: userMatch.departamento,
            celular_whatsapp: userMatch.telefono,
            tipo_vehiculo: chosenTrip.tipo_vehiculo,
            fecha_sugerida: chosenTrip.fecha,
            estatus: isWaitlist ? 'Lista de Espera' : 'Pendiente',
            clave_confirmacion: folio,
          },
        ])
        .select('id_solicitud')
        .single()

      if (inserted?.id_solicitud) {
        await supabase
          .from('transporte_personal_solicitudes')
          .update({
            folio,
            id_usuario: userMatch.id_usuario,
            genero: userMatch.genero || 'No especificado',
            notas_asiento: userMatch.notas_asiento || null,
            peso_equipaje: bookingPlan?.peso_equipaje || null,
            notificar_whatsapp: true,
          })
          .eq('id_solicitud', inserted.id_solicitud)
          .then(() => {})
      }

      // Immediately alert RH (without assigning seat yet!)
      await notifyRhAdmins(
        supabase,
        `📩 *Nueva Solicitud de Viaje — Bacita*\n• *Folio:* ${folio}\n• *Solicitante:* ${userMatch.nombre_completo} (${userMatch.departamento})\n• *Unidad:* ${chosenTrip.tipo_vehiculo}${isWaitlist ? ' *(LISTA DE ESPERA — 4/4 lleno)*' : ''}\n• *Ruta:* ${chosenTrip.nombre_ruta}\n• *Fecha:* ${formatFechaCorta(chosenTrip.fecha)} ${formatHoraCorta(chosenTrip.hora)}\n\nResponde *AUTORIZAR ${folio}* o *RECHAZAR ${folio}* _(sin asignar lugar todavía)_.`,
        'alerta_rh',
        chosenTrip.id_viaje
      )

      const replyMsg = isWaitlist
        ? `¡Hola ${senderFirst}! 😊 El vuelo *${chosenTrip.nombre_ruta}* (${formatFechaCorta(chosenTrip.fecha)}) ya tiene sus 4 lugares ocupados, pero te anoté en *Lista de Espera* con el folio *${folio}* ✈️.\nYa le avisé a RH; si se libera un espacio te contactamos enseguida.`
        : `¡Listo, ${senderFirst}! 😊 Ya registré tu solicitud con el folio *${folio}*:\n• *Unidad:* ${chosenTrip.tipo_vehiculo}\n• *Ruta:* ${chosenTrip.nombre_ruta}\n• *Fecha:* ${formatFechaCorta(chosenTrip.fecha)} a las ${formatHoraCorta(chosenTrip.hora)} hrs\n\nYa le pasé tu solicitud a *RH* para su autorización. En cuanto quede autorizada y cerrada la lista, te aviso por aquí con los datos de tu unidad y chofer 🌟`

      return {
        handled: true,
        aiUsed: true,
        userProfile: { nombre: senderName, rol: tipoAcceso, source: 'viajes_usuarios' },
        reply: replyMsg,
      }
    }
  }

  // General friendly Q&A about schedules / availability (using Gemini with ultra-warm Bacita persona!)
  const tripsListText =
    visibleTrips.length > 0
      ? visibleTrips
          .slice(0, 8)
          .map(
            (v) =>
              `- ${v.tipo_vehiculo} | ${v.nombre_ruta} | ${formatFechaCorta(v.fecha)} ${formatHoraCorta(v.hora)} | ${v.libres}/${v.capacidad_total} libres`
          )
          .join('\n')
      : '(Por ahora no hay salidas programadas próximas)'

  const fallbackReply =
    visibleTrips.length === 0
      ? `¡Hola ${senderFirst}! 😊 Soy *Bacita*. Por el momento no tenemos salidas próximas publicadas, pero en cuanto RH abra horarios con muchísimo gusto te aviso.`
      : `¡Hola ${senderFirst}! 😊 Soy *Bacita*. Estas son las próximas salidas disponibles para ti:\n\n${tripsListText}\n\nSi deseas apartar tu lugar en alguna, solo dime *"Quiero reservar..."* y con gusto le paso tu solicitud a RH 🌟`

  const { text: aiReply, aiUsed } = await callGeminiHumanText(
    `Eres Bacita, asistente de viajes y transporte de Grupo Minero Bacís en WhatsApp.
Tu personalidad: MUY humana, cálida, cercana, amable y profesional (español mexicano natural, con emojis sutiles y respuestas claras y cortas).
REGLAS ESTRICTAS:
1. JAMÁS pidas "nombre completo del colaborador" ni "número de ficha" para programar un viaje/vuelo. Para programar un viaje de RH solo se pide: unidad (Avioneta 4 lugares / Autobús / Camioneta), ruta, fecha, hora y chofer/piloto opcional.
2. JAMÁS inventes viajes que no estén en la lista de abajo.
3. JAMÁS menciones números de asiento al pasajero.
4. Si el usuario tiene acceso "${tipoAcceso}" (no es Avioneta) y NO es RH, NO menciones avionetas ni vuelos; si pregunta por vuelo dile con mucha amabilidad que debe hablar con RH para agendarlo.
5. Si es RH Admin (${isRh}), recuérdale con naturalidad que puede programar vuelos/camiones, autorizar folios, poner raites, apartar pases médicos en silencio o acomodar lugares.

Usuario: ${senderName} (Es RH: ${isRh}, Acceso: ${tipoAcceso})
Viajes disponibles:
${tripsListText}

Mensaje recibido: "${text}"
Respuesta de Bacita:`,
    fallbackReply
  )

  return {
    handled: true,
    aiUsed,
    userProfile: { nombre: senderName, rol: isRh ? 'RH_ADMIN' : tipoAcceso, source: isRh ? 'viajes_rh_admins' : 'viajes_usuarios' },
    reply: aiReply,
  }
}
