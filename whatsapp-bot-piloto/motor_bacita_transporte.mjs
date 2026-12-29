import { callGeminiText } from './ia_gemini.mjs'
import { cleanPhoneDigits, loadContactsConfig } from './motor_medico.mjs'

function last10(phone) {
  const d = cleanPhoneDigits(phone || '')
  return d.length > 10 ? d.slice(-10) : d
}

function toMxPhone(phone) {
  const d = cleanPhoneDigits(phone || '')
  if (!d) return ''
  if (d.startsWith('52') && d.length >= 12) return d
  return `52${d}`
}

function formatFecha(fecha) {
  if (!fecha) return 'Por definir'
  const c = String(fecha).includes('T') ? String(fecha).split('T')[0] : String(fecha)
  const p = c.split('-')
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : c
}

function formatHora(hora) {
  if (!hora) return '--:--'
  return String(hora).slice(0, 5)
}

function genFolio() {
  return `BAC-${Math.floor(1000 + Math.random() * 9000)}`
}

export function isTransporteIntent(text) {
  const s = String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

  const clinical = [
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
    'enfermeria',
  ]
  if (clinical.some((k) => s.includes(k))) return false

  const transport = [
    'bacita',
    'viaje',
    'viajar',
    'camion',
    'autobus',
    'camioneta',
    'avioneta',
    'avion',
    'vuelo',
    'vuelos',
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
    'acompanante',
    'avisa',
    'avisale',
    'confirmacion',
  ]
  return transport.some((k) => s.includes(k))
}

async function callGeminiJson(apiKey, systemInstruction, userPrompt) {
  const res = await callGeminiText(apiKey, systemInstruction, userPrompt, 700)
  if (!res.ok || !res.text) return null
  try {
    const cleaned = res.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim()
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1))
    }
    return JSON.parse(cleaned)
  } catch {
    return null
  }
}

function parseProgramarFallback(text, todayIso) {
  const lower = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (!/\b(programa|programar|crea|crear|agenda|agendar)\b/.test(lower)) return null
  if (!/\b(vuelo|avioneta|avion|camion|autobus|camioneta)\b/.test(lower)) return null

  const tipo = /\b(vuelo|avioneta|avion)\b/.test(lower)
    ? 'Avioneta'
    : /\bcamioneta\b/.test(lower)
    ? 'Camioneta'
    : 'Autobús'

  // Extract time like "6.30 am", "6:30 am", "18:00", "7am"
  let hora = '07:00'
  const tMatch = lower.match(/(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|hrs)?/)
  if (tMatch) {
    let hh = parseInt(tMatch[1], 10)
    const mm = tMatch[2] ? parseInt(tMatch[2], 10) : 0
    const ampm = tMatch[3] || ''
    if (ampm === 'pm' && hh < 12) hh += 12
    if (ampm === 'am' && hh === 12) hh = 0
    if (hh >= 0 && hh <= 23) {
      hora = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
    }
  }

  // Extract date like "31 de diciembre"
  const months = {
    enero: '01', febrero: '02', marzo: '03', abril: '04', mayo: '05', junio: '06',
    julio: '07', agosto: '08', septiembre: '09', octubre: '10', noviembre: '11', diciembre: '12',
  }
  const year = todayIso.slice(0, 4)
  let fecha = ''
  const dMatch = lower.match(/(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)/)
  if (dMatch) {
    fecha = `${year}-${months[dMatch[2]]}-${String(parseInt(dMatch[1], 10)).padStart(2, '0')}`
  } else if (lower.includes('manana')) {
    const dt = new Date(todayIso + 'T12:00:00')
    dt.setDate(dt.getDate() + 1)
    fecha = dt.toISOString().split('T')[0]
  } else if (lower.includes('hoy')) {
    fecha = todayIso
  }

  let ruta = 'Durango - Bacís'
  if (lower.includes('bacis') && lower.includes('durango')) {
    ruta = lower.indexOf('bacis') < lower.indexOf('durango') ? 'Bacís - Durango' : 'Durango - Bacís'
  }

  return {
    action: 'programar_viaje',
    tipo_vehiculo: tipo,
    nombre_ruta: ruta,
    fecha,
    hora,
    capacidad_total: tipo === 'Avioneta' ? 4 : tipo === 'Camioneta' ? 4 : 37,
    chofer_nombre: '',
  }
}

async function queueWhatsApp(supabase, phone, nombreDestino, mensaje, tipoMensaje, idViaje = null) {
  const mx = toMxPhone(phone)
  if (!mx || mx.length < 10) return false
  const { error } = await supabase.from('viajes_whatsapp_outbox').insert([
    {
      telefono: mx,
      nombre_destino: nombreDestino || null,
      tipo_mensaje: tipoMensaje || 'general',
      mensaje,
      id_viaje: idViaje,
      estatus: 'Pendiente',
      canal: 'render_qr',
    },
  ])
  return !error
}

async function notifyRh(supabase, mensaje, tipoMensaje = 'alerta_rh', idViaje = null) {
  const { data: rhList } = await supabase
    .from('viajes_rh_admins')
    .select('nombre, telefono')
    .eq('activo', true)
    .eq('recibe_alertas', true)
  for (const rh of rhList || []) {
    await queueWhatsApp(supabase, rh.telefono, rh.nombre, mensaje, tipoMensaje, idViaje)
  }
}

function buildPassengerAuthMsg({ nombre, tipoVehiculo, ruta, fecha, hora, chofer, folio }) {
  const first = String(nombre || 'Compañero').trim().split(' ')[0]
  return [
    `¡Hola ${first}! 😊 Soy *Bacita* de Grupo Bacís.`,
    `Me da mucho gusto avisarte que tu viaje ya quedó *AUTORIZADO* ✅:`,
    ``,
    `• *Unidad:* ${tipoVehiculo}`,
    `• *Ruta:* ${ruta}`,
    `• *Fecha:* ${formatFecha(fecha)}`,
    `• *Hora de salida:* ${formatHora(hora)} hrs`,
    `• *Chofer / Piloto:* ${chofer || 'Por asignar'}`,
    folio ? `• *Folio:* ${folio}` : null,
    ``,
    `Por favor preséntate con anticipación. El acomodo se coordina directamente al abordar para comodidad de todos.`,
    `¡Que tengas un excelente y seguro viaje! 🌟`,
  ]
    .filter(Boolean)
    .join('\n')
}

async function getUpcomingTrips(supabase) {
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
  const occ = new Map()
  for (const a of asientos || []) occ.set(a.id_viaje, (occ.get(a.id_viaje) || 0) + 1)
  return (viajes || []).map((v) => {
    const cap = String(v.tipo_vehiculo || '').toLowerCase().includes('avion') ? 4 : Number(v.capacidad_total || 37)
    const ocupados = occ.get(v.id_viaje) || 0
    return { ...v, capacidad_total: cap, ocupados, libres: Math.max(0, cap - ocupados) }
  })
}

export async function processBacitaTransporteLocal(supabase, senderPhoneRaw, textRaw, configPath) {
  const text = String(textRaw || '').trim()
  if (!text) return { handled: false }

  const waPhone = toMxPhone(senderPhoneRaw)
  const phone10 = last10(senderPhoneRaw)
  const lower = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const apiKey = process.env.GEMINI_API_KEY || ''

  const { data: stateRow } = await supabase
    .from('viajes_whatsapp_estado')
    .select('*')
    .eq('telefono', waPhone)
    .maybeSingle()

  if (!stateRow && !isTransporteIntent(text)) {
    return { handled: false }
  }

  const [{ data: rhAdmins }, { data: viajeUsers }, { data: perfiles }] = await Promise.all([
    supabase.from('viajes_rh_admins').select('*').eq('activo', true),
    supabase.from('viajes_usuarios').select('*'),
    supabase
      .from('perfiles')
      .select('id, nombre_completo, rol, telefono_consultorio')
      .not('telefono_consultorio', 'is', null),
  ])

  // Also check contactos_autorizados.json so existing RH/Admin phones on Render are recognized automatically
  let localContactRh = null
  try {
    const cfg = loadContactsConfig(configPath)
    localContactRh = (cfg?.contactos || []).find(
      (c) => last10(c.telefono) === phone10 && /admin|rh|recursos/i.test(String(c.rol || ''))
    )
  } catch {}

  const rhMatch =
    (rhAdmins || []).find((r) => last10(r.telefono) === phone10) ||
    (perfiles || []).find(
      (p) =>
        last10(p.telefono_consultorio) === phone10 &&
        /admin|recursos|rh|transporte|jefe/i.test(String(p.rol || ''))
    ) ||
    localContactRh

  const isRh = Boolean(rhMatch)
  const userMatch = (viajeUsers || []).find((u) => last10(u.telefono) === phone10)
  const senderName = rhMatch?.nombre || rhMatch?.nombre_completo || userMatch?.nombre_completo || 'Compañero'
  const senderFirst = senderName.trim().split(' ')[0]

  const saveState = async (estado, payload) => {
    await supabase
      .from('viajes_whatsapp_estado')
      .upsert([{ telefono: waPhone, estado, payload, actualizado_el: new Date().toISOString() }], { onConflict: 'telefono' })
  }
  const clearState = async () => {
    await supabase.from('viajes_whatsapp_estado').delete().eq('telefono', waPhone)
  }

  // ===== A. RESPUESTAS A ESTADOS PENDIENTES (SÍ / NO) =====
  if (stateRow) {
    const isYes = /^(si|sí|ok|dale|confirmo|adelante|va|simon|claro)\b/i.test(text)
    const isNo = /^(no|cancelar|cancela|nel|nop|no puedo)\b/i.test(text)

    if (stateRow.estado === 'esperando_confirmacion_abordaje' && (isYes || isNo)) {
      const p = stateRow.payload || {}
      await clearState()
      if (isYes) {
        await supabase.from('transporte_personal_solicitudes').update({ confirmacion_abordaje: 'Confirmado' }).eq('id_solicitud', p.id_solicitud)
        return {
          handled: true,
          userProfile: { nombre: senderName, rol: 'PASAJERO', source: 'bacita_render' },
          reply: `¡Perfecto, ${senderFirst}! 😊 Quedó confirmada tu asistencia para *${p.tipo_vehiculo} — ${p.ruta}* (${formatFecha(p.fecha)} ${formatHora(p.hora)} hrs). ¡Que tengas excelente viaje! 🌟`,
        }
      }
      if (p.id_viaje && p.numero_asiento) {
        await supabase.from('transporte_personal_asientos').delete().eq('id_viaje', p.id_viaje).eq('numero_asiento', p.numero_asiento)
      }
      await supabase.from('transporte_personal_solicitudes').update({ estatus: 'Cancelado', confirmacion_abordaje: 'Cancelado', numero_asiento: null }).eq('id_solicitud', p.id_solicitud)
      await notifyRh(supabase, `⚠️ *Cancelación — Bacita*\n${p.nombre || senderName} avisó que *NO podrá abordar* ${p.tipo_vehiculo} (${p.ruta}). Su lugar quedó libre.`, 'alerta_rh', p.id_viaje)
      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'PASAJERO', source: 'bacita_render' },
        reply: `¡Muchas gracias por avisarme con tiempo, ${senderFirst}! 😊 Ya liberé tu lugar y avisé a RH. ¡Cuídate mucho!`,
      }
    }

    if (isRh && stateRow.estado === 'rh_confirmar_viaje' && (isYes || isNo)) {
      const p = stateRow.payload || {}
      await clearState()
      if (isNo) {
        return { handled: true, userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' }, reply: `Sin problema, ${senderFirst} 😊 Cancelé ese registro.` }
      }
      const cap = String(p.tipo_vehiculo || '').toLowerCase().includes('avion') ? 4 : Number(p.capacidad_total || 37)
      const { data: created, error } = await supabase
        .from('transporte_personal_viajes')
        .insert([{ tipo_vehiculo: p.tipo_vehiculo, nombre_ruta: p.nombre_ruta, fecha: p.fecha, hora: p.hora, capacidad_total: cap, estado: 'Programado' }])
        .select('id_viaje')
        .single()
      if (error) {
        return { handled: true, userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' }, reply: `Tuve un detalle al guardar el viaje: ${error.message}` }
      }
      if (created?.id_viaje && p.chofer_nombre) {
        await supabase.from('transporte_personal_viajes').update({ chofer_nombre: p.chofer_nombre }).eq('id_viaje', created.id_viaje)
      }
      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' },
        reply: `¡Listo, ${senderFirst}! ✅ Ya quedó programado:\n• *Unidad:* ${p.tipo_vehiculo} (${cap} lugares)\n• *Ruta:* ${p.nombre_ruta}\n• *Fecha y hora:* ${formatFecha(p.fecha)} a las ${formatHora(p.hora)} hrs\n• *Chofer / Piloto:* ${p.chofer_nombre || 'Por definir'}\n\nYa está visible en el portal y los muros 😊`,
      }
    }

    if (isRh && stateRow.estado === 'rh_confirmar_acomodo' && (isYes || isNo)) {
      const p = stateRow.payload || {}
      await clearState()
      if (isNo) {
        return { handled: true, userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' }, reply: `Perfecto, ${senderFirst} 😊 No guardé cambios. Dime cómo prefieres reacomodarlos.` }
      }
      const assignments = Array.isArray(p.assignments) ? p.assignments : []
      await supabase.from('transporte_personal_asientos').delete().eq('id_viaje', p.id_viaje)
      if (assignments.length > 0) {
        await supabase.from('transporte_personal_asientos').insert(
          assignments.map((a) => ({ id_viaje: p.id_viaje, numero_asiento: a.numero_asiento, nombre_pasajero: a.nombre_completo, departamento_pasajero: a.departamento || 'General' }))
        )
        for (const a of assignments) {
          await supabase.from('transporte_personal_solicitudes').update({ estatus: 'Asignado', id_viaje: p.id_viaje, numero_asiento: a.numero_asiento, chofer_nombre: p.chofer_nombre || null }).eq('id_solicitud', a.id_solicitud)
        }
      }
      await saveState('rh_confirmar_notificar_pasajeros', { id_viaje: p.id_viaje, chofer_nombre: p.chofer_nombre, ruta: p.ruta, tipo_vehiculo: p.tipo_vehiculo, fecha: p.fecha, hora: p.hora })
      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' },
        reply: `¡Listo, ${senderFirst}! ✅ Guardé el acomodo interno de *${assignments.length}* pasajero(s) para RH y el chofer.\n\n¿Deseas que ya les mande su WhatsApp de *viaje autorizado* (solo unidad, ruta, hora y chofer — *sin decirles asiento* y omitiendo pases médicos)? Respóndeme *SÍ* o *NO* 😊`,
      }
    }

    if (isRh && stateRow.estado === 'rh_confirmar_notificar_pasajeros' && (isYes || isNo)) {
      const p = stateRow.payload || {}
      await clearState()
      if (isNo) {
        return { handled: true, userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' }, reply: `Entendido, ${senderFirst} 😊 Quedó guardado sin enviar avisos todavía.` }
      }
      const { data: assigned } = await supabase.from('transporte_personal_solicitudes').select('*').eq('id_viaje', p.id_viaje).eq('estatus', 'Asignado')
      let sent = 0
      let skipped = 0
      for (const s of assigned || []) {
        if (s.es_pase_medico || s.notificar_whatsapp === false) { skipped++; continue }
        const ph = cleanPhoneDigits(s.celular_whatsapp || '')
        if (ph.length < 10) continue
        const msg = buildPassengerAuthMsg({ nombre: s.nombre_completo, tipoVehiculo: p.tipo_vehiculo, ruta: p.ruta, fecha: p.fecha, hora: p.hora, chofer: s.chofer_nombre || p.chofer_nombre, folio: s.folio || s.clave_confirmacion })
        const ok = await queueWhatsApp(supabase, ph, s.nombre_completo, msg, 'confirmacion_viaje', p.id_viaje)
        if (ok) sent++
      }
      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' },
        reply: `¡Listo, ${senderFirst}! 📨 Encolé *${sent}* confirmación(es) de viaje autorizado (*sin número de asiento*)${skipped > 0 ? ` y dejé en silencio *${skipped}* pase(s) médico(s)` : ''}. Bacita las irá entregando con pausa segura 🌟`,
      }
    }

    if (isRh && stateRow.estado === 'rh_confirmar_aviso_masivo' && (isYes || isNo)) {
      const p = stateRow.payload || {}
      await clearState()
      if (isNo) return { handled: true, userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' }, reply: `Sin problema, ${senderFirst}, no envié el aviso 😊` }
      const { data: pasajeros } = await supabase.from('transporte_personal_solicitudes').select('*').eq('id_viaje', p.id_viaje).in('estatus', ['Asignado', 'Autorizado'])
      let sent = 0
      for (const s of pasajeros || []) {
        if (s.es_pase_medico || s.notificar_whatsapp === false) continue
        const ph = cleanPhoneDigits(s.celular_whatsapp || '')
        if (ph.length < 10) continue
        const first = String(s.nombre_completo || 'Compañero').trim().split(' ')[0]
        const msg = `¡Hola ${first}! 📢 Soy *Bacita* con un aviso de tu viaje (*${p.tipo_vehiculo} — ${p.ruta}* ${formatFecha(p.fecha)} ${formatHora(p.hora)}):\n\n${p.mensaje}\n\n¡Aquí estoy para cualquier duda! 😊`
        const ok = await queueWhatsApp(supabase, ph, s.nombre_completo, msg, 'aviso_masivo', p.id_viaje)
        if (ok) sent++
      }
      return { handled: true, userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' }, reply: `¡Listo, ${senderFirst}! 📢 Aviso encolado para *${sent}* pasajero(s) de ${p.ruta}.` }
    }
  }

  // ===== B. ÓRDENES DE RH POR WHATSAPP =====
  if (isRh) {
    const authMatch = text.match(/\b(autoriza|autorizar|aprueba|aprobar|rechaza|rechazar)\s+(bac-\d+|\d{4,6})\b/i)
    if (authMatch) {
      const approving = /^(auto|apru)/i.test(authMatch[1])
      const folioCode = authMatch[2].toUpperCase().startsWith('BAC-') ? authMatch[2].toUpperCase() : `BAC-${authMatch[2]}`
      const { data: sol } = await supabase.from('transporte_personal_solicitudes').select('*').or(`folio.eq.${folioCode},clave_confirmacion.eq.${folioCode}`).maybeSingle()
      if (!sol) {
        return { handled: true, userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' }, reply: `No encontré ninguna solicitud con folio *${folioCode}*, ${senderFirst} 🤔` }
      }
      await supabase.from('transporte_personal_solicitudes').update({ estatus: approving ? 'Autorizado' : 'Rechazado' }).eq('id_solicitud', sol.id_solicitud)
      const empPh = cleanPhoneDigits(sol.celular_whatsapp || '')
      if (empPh.length >= 10 && !sol.es_pase_medico && sol.notificar_whatsapp !== false) {
        const ef = String(sol.nombre_completo || '').trim().split(' ')[0]
        const em = approving
          ? `¡Hola ${ef}! 😊 Soy *Bacita*. Te cuento que RH ya *AUTORIZÓ* tu solicitud *${folioCode}* (${sol.tipo_vehiculo} para el ${formatFecha(sol.fecha_sugerida)}) ✅. En cuanto se cierre la lista te confirmo unidad y chofer.`
          : `Hola ${ef} 😊 Soy *Bacita*. RH revisó tu solicitud *${folioCode}* y por esta ocasión no fue posible autorizarla. Acércate con RH si necesitas revisar otra fecha.`
        await queueWhatsApp(supabase, empPh, sol.nombre_completo, em, 'autorizacion_preliminar')
      }
      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' },
        reply: approving
          ? `¡Listo, ${senderFirst}! ✅ Solicitud *${folioCode}* de *${sol.nombre_completo}* quedó *AUTORIZADA* (sin asignar asiento aún).`
          : `Listo, ${senderFirst}. Solicitud *${folioCode}* quedó *Rechazada*.`,
      }
    }

    const upcoming = await getUpcomingTrips(supabase)
    const todayIso = new Date().toISOString().split('T')[0]

    let rhIntent = await callGeminiJson(
      apiKey,
      'Eres el analizador de órdenes de RH para Bacita (Transporte Grupo Bacís). Devuelve SOLO JSON válido sin texto extra.',
      `Fecha de hoy: ${todayIso}.
Viajes próximos: ${JSON.stringify(upcoming.map((v) => ({ id_viaje: v.id_viaje, tipo: v.tipo_vehiculo, ruta: v.nombre_ruta, fecha: v.fecha, hora: v.hora, libres: v.libres, chofer: v.chofer_nombre })))}
Reglas:
- Si RH pide crear/programar un vuelo, avioneta, camión o camioneta (NO necesita nombre de colaborador!), devuelve:
  {"action":"programar_viaje","tipo_vehiculo":"Autobús"|"Avioneta"|"Camioneta","nombre_ruta":"Durango - Bacís","fecha":"YYYY-MM-DD","hora":"HH:MM","capacidad_total":37|4,"chofer_nombre":""}
  (Avioneta SIEMPRE capacidad_total: 4. Normaliza horas como "6.30 am" a "06:30").
- Si RH pide poner un raite ("pon un raite / raith / rai para X en lugar Y"):
  {"action":"poner_raite","id_viaje":"uuid","nombre_completo":"...","numero_asiento":number|null}
- Si RH pega pases médicos y acompañantes:
  {"action":"pases_medicos","id_viaje":"uuid","rows":[{"pase_medico":"...","acompanante":"..."|null}]}
- Si RH pide acomodar asientos ("acomoda...", "primero mujeres..."):
  {"action":"acomodar","id_viaje":"uuid","instruccion":"..."}
- Si RH pide avisar a todos los de un viaje:
  {"action":"aviso_masivo","id_viaje":"uuid","mensaje":"..."}
- Si solo saluda o pregunta horarios:
  {"action":"consulta"}

Mensaje de RH: "${text.replace(/"/g, '\\"')}"`
    )

    if (!rhIntent || rhIntent.action === 'consulta') {
      const fb = parseProgramarFallback(text, todayIso)
      if (fb) rhIntent = fb
    }

    if (rhIntent?.action === 'programar_viaje') {
      if (!rhIntent.fecha) {
        const tipoAsk = String(rhIntent.tipo_vehiculo || '').toLowerCase().includes('avion')
          ? 'vuelo de *Avioneta (4 lugares)* ✈️'
          : String(rhIntent.tipo_vehiculo || '').toLowerCase().includes('camionet')
          ? 'viaje en *Camioneta (4 lugares)* 🚐'
          : 'viaje en *Autobús* 🚌'
        return {
          handled: true,
          userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' },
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
      await saveState('rh_confirmar_viaje', payload)
      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' },
        reply: `¡Con muchísimo gusto, ${senderFirst}! 😊 Antes de guardarlo, confírmame si los datos del viaje están bien:\n\n• *Unidad:* ${payload.tipo_vehiculo} (${payload.capacidad_total} lugares)\n• *Ruta:* ${payload.nombre_ruta}\n• *Fecha:* ${formatFecha(payload.fecha)}\n• *Hora:* ${formatHora(payload.hora)} hrs\n• *Chofer / Piloto:* ${payload.chofer_nombre || 'Por definir'}\n\nRespóndeme *SÍ* para programarlo o *NO* para cancelarlo (o corrígeme la ruta/piloto) 🌟`,
      }
    }

    if (rhIntent?.action === 'poner_raite' && rhIntent.nombre_completo) {
      const viaje = upcoming.find((v) => v.id_viaje === rhIntent.id_viaje) || upcoming[0]
      if (!viaje) {
        return { handled: true, userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' }, reply: `No encontré un viaje próximo para el raite de *${rhIntent.nombre_completo}*, ${senderFirst} 😅` }
      }
      const { data: occRows } = await supabase.from('transporte_personal_asientos').select('numero_asiento').eq('id_viaje', viaje.id_viaje)
      const used = new Set((occRows || []).map((r) => Number(r.numero_asiento)))
      let seat = rhIntent.numero_asiento ? Number(rhIntent.numero_asiento) : null
      if (seat && (seat < 1 || seat > viaje.capacidad_total || used.has(seat))) seat = null
      if (!seat) {
        for (let i = 1; i <= viaje.capacidad_total; i++) if (!used.has(i)) { seat = i; break }
      }
      if (!seat) {
        return { handled: true, userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' }, reply: `Ay ${senderFirst}, *${viaje.nombre_ruta}* ya está lleno (${viaje.capacidad_total}/${viaje.capacidad_total}) 😅` }
      }
      const folio = genFolio()
      const { data: sol } = await supabase.from('transporte_personal_solicitudes').insert([{ nombre_completo: rhIntent.nombre_completo, departamento: 'Raite', celular_whatsapp: '0000000000', tipo_vehiculo: viaje.tipo_vehiculo, fecha_sugerida: viaje.fecha, estatus: 'Asignado', id_viaje: viaje.id_viaje, numero_asiento: seat, chofer_nombre: viaje.chofer_nombre || null, clave_confirmacion: folio }]).select('id_solicitud').single()
      if (sol?.id_solicitud) await supabase.from('transporte_personal_solicitudes').update({ folio, es_raite: true, notificar_whatsapp: false }).eq('id_solicitud', sol.id_solicitud)
      await supabase.from('transporte_personal_asientos').insert([{ id_viaje: viaje.id_viaje, numero_asiento: seat, nombre_pasajero: `${rhIntent.nombre_completo} [Raite]`, departamento_pasajero: 'Raite' }])
      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' },
        reply: `¡Listo, ${senderFirst}! 🚐 Ya asigné el *raite*:\n• *Nombre:* ${rhIntent.nombre_completo}\n• *Viaje:* ${viaje.tipo_vehiculo} — ${viaje.nombre_ruta} (${formatFecha(viaje.fecha)} ${formatHora(viaje.hora)})\n• *Lugar interno (solo RH/Chofer):* Asiento #${seat}\n• *Folio:* ${folio} 😊`,
      }
    }

    if (rhIntent?.action === 'pases_medicos' && Array.isArray(rhIntent.rows) && rhIntent.rows.length > 0) {
      const viaje = upcoming.find((v) => v.id_viaje === rhIntent.id_viaje) || upcoming.find((v) => !String(v.tipo_vehiculo).toLowerCase().includes('avion')) || upcoming[0]
      if (!viaje) return { handled: true, userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' }, reply: `No hay viaje próximo para apartar pases médicos, ${senderFirst}.` }
      const { data: occRows } = await supabase.from('transporte_personal_asientos').select('numero_asiento').eq('id_viaje', viaje.id_viaje)
      const used = new Set((occRows || []).map((r) => Number(r.numero_asiento)))
      const take = () => { for (let i = 1; i <= viaje.capacidad_total; i++) if (!used.has(i)) { used.add(i); return i } return null }
      const lines = []
      for (const pair of rhIntent.rows) {
        const pac = String(pair.pase_medico || '').trim()
        const ac = String(pair.acompanante || '').trim()
        if (!pac) continue
        const s1 = take(); const f1 = genFolio()
        const { data: ins1 } = await supabase.from('transporte_personal_solicitudes').insert([{ nombre_completo: pac, departamento: 'Pase Médico', celular_whatsapp: '0000000000', tipo_vehiculo: viaje.tipo_vehiculo, fecha_sugerida: viaje.fecha, estatus: s1 ? 'Asignado' : 'Autorizado', id_viaje: viaje.id_viaje, numero_asiento: s1, clave_confirmacion: f1 }]).select('id_solicitud').single()
        if (ins1?.id_solicitud) await supabase.from('transporte_personal_solicitudes').update({ folio: f1, es_pase_medico: true, notificar_whatsapp: false }).eq('id_solicitud', ins1.id_solicitud)
        if (s1) await supabase.from('transporte_personal_asientos').insert([{ id_viaje: viaje.id_viaje, numero_asiento: s1, nombre_pasajero: `${pac} [Pase Médico]`, departamento_pasajero: 'Pase Médico' }])
        let l = `• ${pac} (#${s1 || 'pend.'})`
        if (ac && !['no', 'ninguno', 'sin acompañante', 'n/a'].includes(ac.toLowerCase())) {
          const s2 = take(); const f2 = genFolio()
          const { data: ins2 } = await supabase.from('transporte_personal_solicitudes').insert([{ nombre_completo: ac, departamento: 'Acompañante Médico', celular_whatsapp: '0000000000', tipo_vehiculo: viaje.tipo_vehiculo, fecha_sugerida: viaje.fecha, estatus: s2 ? 'Asignado' : 'Autorizado', id_viaje: viaje.id_viaje, numero_asiento: s2, clave_confirmacion: f2 }]).select('id_solicitud').single()
          if (ins2?.id_solicitud) await supabase.from('transporte_personal_solicitudes').update({ folio: f2, es_pase_medico: true, es_acompanante_medico: true, acompanante_de: pac, notificar_whatsapp: false }).eq('id_solicitud', ins2.id_solicitud)
          if (s2) await supabase.from('transporte_personal_asientos').insert([{ id_viaje: viaje.id_viaje, numero_asiento: s2, nombre_pasajero: `${ac} [Acomp.]`, departamento_pasajero: 'Acompañante Médico' }])
          l += ` + Acomp.: ${ac} (#${s2 || 'pend.'})`
        }
        lines.push(l)
      }
      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' },
        reply: `¡Listo, ${senderFirst}! 🏥 Aparté los *Pases Médicos* en *${viaje.tipo_vehiculo} — ${viaje.nombre_ruta}* *en modo silencioso (sin WhatsApp)*:\n\n${lines.join('\n')}`,
      }
    }

    if (rhIntent?.action === 'aviso_masivo' && rhIntent.mensaje) {
      const viaje = upcoming.find((v) => v.id_viaje === rhIntent.id_viaje) || upcoming[0]
      if (!viaje) return { handled: true, userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' }, reply: `No encontré el viaje para enviar ese aviso, ${senderFirst}.` }
      await saveState('rh_confirmar_aviso_masivo', { id_viaje: viaje.id_viaje, ruta: viaje.nombre_ruta, tipo_vehiculo: viaje.tipo_vehiculo, fecha: viaje.fecha, hora: viaje.hora, mensaje: rhIntent.mensaje })
      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' },
        reply: `📢 Voy a enviar este aviso a todos los pasajeros de *${viaje.tipo_vehiculo} — ${viaje.nombre_ruta}* (${formatFecha(viaje.fecha)}) _(omitiendo pases médicos)_:\n\n"${rhIntent.mensaje}"\n\n¿Confirmas con *SÍ* o *NO*?`,
      }
    }

    if (rhIntent?.action === 'acomodar') {
      const viaje = upcoming.find((v) => v.id_viaje === rhIntent.id_viaje) || upcoming[0]
      if (!viaje) return { handled: true, userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' }, reply: `No encontré un viaje próximo para acomodar, ${senderFirst}.` }
      const { data: sols } = await supabase.from('transporte_personal_solicitudes').select('*').order('creado_el', { ascending: true })
      const userByTel = new Map((viajeUsers || []).map((u) => [last10(u.telefono), u]))
      const vTipo = String(viaje.tipo_vehiculo || '').toLowerCase()
      const candidates = (sols || [])
        .filter((s) => !['Cancelado', 'Rechazado', 'Por cuenta propia', 'Lista de Espera'].includes(s.estatus) && (s.id_viaje === viaje.id_viaje || (!s.id_viaje && s.fecha_sugerida === viaje.fecha && String(s.tipo_vehiculo || '').toLowerCase() === vTipo)))
        .map((s) => {
          const u = userByTel.get(last10(s.celular_whatsapp))
          return { ...s, genero: s.genero || u?.genero || 'No especificado' }
        })
      if (candidates.length === 0) {
        return { handled: true, userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' }, reply: `Para *${viaje.nombre_ruta}* (${formatFecha(viaje.fecha)}) aún no hay pasajeros registrados para acomodar, ${senderFirst} 😊` }
      }
      const aiPlan = await callGeminiJson(
        apiKey,
        'Eres Bacita acomodando asientos. Devuelve SOLO JSON válido: {"summary":"...","assignments":[{"id_solicitud":"...","numero_asiento":1}]}',
        `Capacidad 1..${viaje.capacidad_total}. Instrucción RH: "${rhIntent.instruccion || text}". Pasajeros: ${JSON.stringify(candidates.map((c) => ({ id_solicitud: c.id_solicitud, nombre: c.nombre_completo, depto: c.departamento, genero: c.genero, es_pase_medico: c.es_pase_medico, acompanante_de: c.acompanante_de })))}`
      )
      const byId = new Map(candidates.map((c) => [c.id_solicitud, c]))
      const used = new Set()
      const assignments = []
      for (const item of aiPlan?.assignments || []) {
        const c = byId.get(item.id_solicitud)
        const n = Math.round(Number(item.numero_asiento))
        if (c && n >= 1 && n <= viaje.capacidad_total && !used.has(n)) {
          used.add(n)
          assignments.push({ id_solicitud: c.id_solicitud, nombre_completo: c.nombre_completo, departamento: c.departamento, es_pase_medico: c.es_pase_medico, es_raite: c.es_raite, numero_asiento: n })
        }
      }
      let next = 1
      for (const c of candidates) {
        if (assignments.some((a) => a.id_solicitud === c.id_solicitud)) continue
        while (used.has(next) && next <= viaje.capacidad_total) next++
        if (next > viaje.capacidad_total) break
        used.add(next)
        assignments.push({ id_solicitud: c.id_solicitud, nombre_completo: c.nombre_completo, departamento: c.departamento, es_pase_medico: c.es_pase_medico, es_raite: c.es_raite, numero_asiento: next })
      }
      assignments.sort((a, b) => a.numero_asiento - b.numero_asiento)
      await saveState('rh_confirmar_acomodo', { id_viaje: viaje.id_viaje, ruta: viaje.nombre_ruta, tipo_vehiculo: viaje.tipo_vehiculo, fecha: viaje.fecha, hora: viaje.hora, chofer_nombre: viaje.chofer_nombre, assignments })
      const lines = assignments.map((a) => `• Asiento *#${a.numero_asiento}*: ${a.nombre_completo} (${a.departamento})${a.es_pase_medico ? ' [Pase Médico]' : a.es_raite ? ' [Raite]' : ''}`)
      return {
        handled: true,
        userProfile: { nombre: senderName, rol: 'RH_ADMIN', source: 'bacita_render' },
        reply: `📋 *Propuesta de Acomodo (SOLO PARA RH)*\n*${viaje.tipo_vehiculo} — ${viaje.nombre_ruta}* (${formatFecha(viaje.fecha)} ${formatHora(viaje.hora)})\n\n${lines.join('\n')}\n\n¿Te parece bien así? Respóndeme *SÍ* para guardarlo o *NO* para cambiarlo 😊`,
      }
    }
  }

  // ===== C. EMPLEADOS / NO REGISTRADOS =====
  if (!isRh && !userMatch) {
    return {
      handled: true,
      userProfile: { nombre: 'No registrado', rol: 'NO_REGISTRADO', source: 'bacita_render' },
      reply: `¡Hola! 😊 Soy *Bacita*, asistente de viajes de *Grupo Bacís*. Aún no tengo registrado tu número en el portal de transporte. Por favor crea tu perfil en el portal o comunícate con *RH* para activarte 🌟`,
    }
  }

  if (!isRh && userMatch && userMatch.estatus !== 'Activo') {
    return {
      handled: true,
      userProfile: { nombre: userMatch.nombre_completo, rol: 'PENDIENTE', source: 'bacita_render' },
      reply: `¡Hola ${senderFirst}! 😊 Soy *Bacita*. Tu perfil todavía está pendiente de autorización por RH. Apenas quede activo te aviso 🌟`,
    }
  }

  const tipoAcceso = isRh ? 'Avioneta' : userMatch?.tipo_acceso || 'Camion'
  const { data: specialAccess } = userMatch
    ? await supabase.from('viajes_accesos_especiales').select('id_viaje').eq('id_usuario', userMatch.id_usuario).eq('estatus', 'Activo')
    : { data: [] }
  const specialIds = new Set((specialAccess || []).map((a) => a.id_viaje))
  const canSeeFlights = tipoAcceso === 'Avioneta' || specialIds.size > 0

  if (/\b(avioneta|avion|vuelo|vuelos|volar)\b/i.test(lower) && !canSeeFlights) {
    return {
      handled: true,
      userProfile: { nombre: senderName, rol: tipoAcceso, source: 'bacita_render' },
      reply: `¡Hola ${senderFirst}! 😊 Con mucho gusto te ayudo. Por ahora tu número no está registrado en la lista de *vuelos de avioneta*, así que para agendar un vuelo necesitas comunicarte con *RH*.\n\nSi gustas, sí te puedo mostrar las próximas salidas en *camión* o *camioneta* 🚌✨`,
    }
  }

  const upcomingAll = await getUpcomingTrips(supabase)
  const visibleTrips = upcomingAll.filter((v) => !String(v.tipo_vehiculo || '').toLowerCase().includes('avion') || tipoAcceso === 'Avioneta' || specialIds.has(v.id_viaje))

  // Employee booking via WhatsApp
  if (userMatch && /\b(reserv|apart|quiero viajar|me apuntas|apuntame|necesito viajar|voy a viajar|agendar|agendame)\b/i.test(lower)) {
    const pick = await callGeminiJson(
      apiKey,
      'Devuelve SOLO JSON: {"id_viaje":"uuid o null"}',
      `Mensaje: "${text}". Viajes: ${JSON.stringify(visibleTrips.map((v) => ({ id_viaje: v.id_viaje, tipo: v.tipo_vehiculo, ruta: v.nombre_ruta, fecha: v.fecha, hora: v.hora, libres: v.libres })))}`
    )
    const chosen = visibleTrips.find((v) => v.id_viaje === pick?.id_viaje) || (visibleTrips.length === 1 ? visibleTrips[0] : null)
    if (chosen) {
      const isPlane = String(chosen.tipo_vehiculo || '').toLowerCase().includes('avion')
      const isWaitlist = isPlane && chosen.libres <= 0
      const folio = genFolio()
      const { data: ins } = await supabase.from('transporte_personal_solicitudes').insert([{ nombre_completo: userMatch.nombre_completo, departamento: userMatch.departamento, celular_whatsapp: userMatch.telefono, tipo_vehiculo: chosen.tipo_vehiculo, fecha_sugerida: chosen.fecha, estatus: isWaitlist ? 'Lista de Espera' : 'Pendiente', clave_confirmacion: folio }]).select('id_solicitud').single()
      if (ins?.id_solicitud) await supabase.from('transporte_personal_solicitudes').update({ folio, id_usuario: userMatch.id_usuario, genero: userMatch.genero || 'No especificado', notificar_whatsapp: true }).eq('id_solicitud', ins.id_solicitud)
      await notifyRh(supabase, `📩 *Nueva Solicitud — Bacita*\n• *Folio:* ${folio}\n• *Solicitante:* ${userMatch.nombre_completo} (${userMatch.departamento})\n• *Unidad:* ${chosen.tipo_vehiculo}${isWaitlist ? ' *(LISTA DE ESPERA 4/4)*' : ''}\n• *Ruta:* ${chosen.nombre_ruta}\n• *Fecha:* ${formatFecha(chosen.fecha)} ${formatHora(chosen.hora)}\n\nResponde *AUTORIZAR ${folio}* o *RECHAZAR ${folio}*.`, 'alerta_rh', chosen.id_viaje)
      return {
        handled: true,
        userProfile: { nombre: senderName, rol: tipoAcceso, source: 'bacita_render' },
        reply: isWaitlist
          ? `¡Hola ${senderFirst}! 😊 El vuelo *${chosen.nombre_ruta}* ya tiene sus 4 lugares llenos, pero te anoté en *Lista de Espera* con folio *${folio}* y ya le avisé a RH ✈️`
          : `¡Listo, ${senderFirst}! 😊 Ya registré tu solicitud con el folio *${folio}* para *${chosen.tipo_vehiculo} — ${chosen.nombre_ruta}* (${formatFecha(chosen.fecha)} ${formatHora(chosen.hora)}). Ya se la pasé a *RH* para autorización 🌟`,
      }
    }
  }

  // Friendly Bacita response for general questions / greetings
  const tripsTxt = visibleTrips.length
    ? visibleTrips.slice(0, 8).map((v) => `• *${v.tipo_vehiculo}* | ${v.nombre_ruta} | ${formatFecha(v.fecha)} ${formatHora(v.hora)} hrs (${v.libres}/${v.capacidad_total} libres)`).join('\n')
    : '(Por ahora no hay salidas próximas programadas)'

  const fallback = isRh
    ? `¡Hola ${senderFirst}! 😊 Sí, soy *Bacita*, tu asistente de viajes de Grupo Bacís.\n\nSalidas próximas:\n${tripsTxt}\n\nPuedes decirme por aquí:\n• *"Programa avioneta el 31 de diciembre a las 6:30 am"*\n• *"Pon un raite para [Nombre] en el lugar [X]"*\n• *"Acomoda el camión: primero mujeres..."*\n• *"Autoriza BAC-XXXX"* 🌟`
    : `¡Hola ${senderFirst}! 😊 Soy *Bacita* de Grupo Bacís.\n\nPróximas salidas disponibles para ti:\n${tripsTxt}\n\nSi quieres apartar lugar, solo dime *"Quiero reservar..."* y con gusto te doy tu folio y le aviso a RH 🌟`

  const gRes = await callGeminiText(
    apiKey,
    `Eres Bacita, asistente de viajes de Grupo Minero Bacís en WhatsApp.
Personalidad: muy humana, cálida, amable y natural (español mexicano).
REGLAS:
- NUNCA pidas número de ficha ni preguntes "de qué colaborador quieres revisar información" como bot médico; eres BACITA DE VIAJES.
- NUNCA menciones números de asiento al pasajero.
- Si es RH Admin (${isRh}), recuérdale amablemente que puedes programar vuelos/camiones, autorizar folios, poner raites, apartar pases médicos en silencio o acomodar lugares.
- Solo menciona los viajes listados abajo.`,
    `Usuario: ${senderName} (Es RH: ${isRh}, Acceso: ${tipoAcceso})\nViajes disponibles:\n${tripsTxt}\n\nMensaje: "${text}"`,
    320
  )

  return {
    handled: true,
    userProfile: { nombre: senderName, rol: isRh ? 'RH_ADMIN' : tipoAcceso, source: 'bacita_render' },
    reply: gRes.ok && gRes.text ? gRes.text : fallback,
  }
}
