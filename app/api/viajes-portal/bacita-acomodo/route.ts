import { NextResponse } from 'next/server'
import { GoogleGenAI } from '@google/genai'
import {
  buildPassengerAuthorizedMessage,
  getServiceSupabase,
  notifyRhAdmins,
  sendBacitaWhatsApp,
} from '@/utils/whatsappSender'
import { formatFechaCorta, formatHoraCorta } from '@/utils/viajesPortal'

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash-lite']

export interface SeatAssignmentProposal {
  id_solicitud: string
  nombre_completo: string
  departamento: string
  genero: string
  es_pase_medico: boolean
  es_raite: boolean
  notificar_whatsapp: boolean
  numero_asiento: number
  motivo: string
}

function heuristicArrange(passengers: any[], capacity: number, instruccion: string): SeatAssignmentProposal[] {
  const lower = instruccion.toLowerCase()
  const womenFirst = lower.includes('mujer') || lower.includes('dama') || lower.includes('femenin')
  const medicalFirst = lower.includes('medic') || lower.includes('pase')

  const sorted = [...passengers].sort((a, b) => {
    const score = (p: any) => {
      let s = 50
      if (medicalFirst && p.es_pase_medico) s -= 25
      if (womenFirst && String(p.genero || '').toLowerCase().startsWith('f')) s -= 20
      if (p.es_pase_medico) s -= 5
      return s
    }
    return score(a) - score(b)
  })

  const out: SeatAssignmentProposal[] = []
  let seat = 1
  for (const p of sorted) {
    if (seat > capacity) break
    out.push({
      id_solicitud: p.id_solicitud,
      nombre_completo: p.nombre_completo,
      departamento: p.departamento || 'General',
      genero: p.genero || 'No especificado',
      es_pase_medico: Boolean(p.es_pase_medico),
      es_raite: Boolean(p.es_raite),
      notificar_whatsapp: p.notificar_whatsapp !== false && !p.es_pase_medico,
      numero_asiento: seat++,
      motivo: p.es_pase_medico
        ? 'Pase médico (sin WhatsApp)'
        : womenFirst && String(p.genero || '').toLowerCase().startsWith('f')
        ? 'Prioridad mujeres al frente'
        : 'Acomodo general',
    })
  }
  return out
}

export async function generateSeatingProposal(opts: {
  viaje: any
  passengers: any[]
  instruccion: string
}): Promise<{ assignments: SeatAssignmentProposal[]; summary: string; aiUsed: boolean }> {
  const isAvioneta = String(opts.viaje.tipo_vehiculo || '').toLowerCase().includes('avion')
  const capacity = isAvioneta ? 4 : Number(opts.viaje.capacidad_total || 37)
  const trimmed = opts.passengers.slice(0, capacity)

  if (trimmed.length === 0) {
    return { assignments: [], summary: 'No hay pasajeros pendientes o autorizados para acomodar en este viaje.', aiUsed: false }
  }

  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    const fallback = heuristicArrange(trimmed, capacity, opts.instruccion)
    return { assignments: fallback, summary: 'Acomodo generado automáticamente según prioridad.', aiUsed: false }
  }

  const inputList = trimmed.map((p, idx) => ({
    idx: idx + 1,
    id_solicitud: p.id_solicitud,
    nombre: p.nombre_completo,
    departamento: p.departamento || 'General',
    genero: p.genero || 'No especificado',
    es_pase_medico: Boolean(p.es_pase_medico),
    es_acompanante_medico: Boolean(p.es_acompanante_medico),
    acompanante_de: p.acompanante_de || null,
    es_raite: Boolean(p.es_raite),
    notas_asiento: p.notas_asiento || p.observaciones || null,
    asiento_actual: p.numero_asiento || null,
  }))

  const prompt = `Eres Bacita, coordinadora de transporte de Grupo Bacís.
Debes asignar números de asiento ÚNICOS del 1 al ${capacity} para un ${opts.viaje.tipo_vehiculo} (${opts.viaje.nombre_ruta}, ${formatFechaCorta(opts.viaje.fecha)} ${formatHoraCorta(opts.viaje.hora)}).

Instrucción de RH:
"${opts.instruccion || 'Acomoda de forma ordenada y cómoda, primero mujeres y pases médicos al frente, acompañantes juntos.'}"

Reglas estrictas:
1. Cada persona de la lista debe tener un numero_asiento entero único entre 1 y ${capacity}.
2. Si alguien es acompañante médico (acompanante_de), colócalo en un asiento CONTIGUO (junto) a su paciente (ej. 1-2, 3-4, 5-6).
3. Respeta al pie de la letra lugares específicos que pidió RH (ej. "a Juan en el lugar 5").
4. Respeta género si RH pidió "primero mujeres".
5. Devuelve EXCLUSIVAMENTE JSON válido (sin markdown ni texto extra) con esta forma:
{
  "summary": "Explicación corta y amable para RH (1-2 líneas)",
  "assignments": [
    { "id_solicitud": "...", "numero_asiento": 1, "motivo": "Motivo corto" }
  ]
}

Lista de pasajeros:
${JSON.stringify(inputList, null, 2)}`

  try {
    const ai = new GoogleGenAI({ apiKey })
    let raw = ''
    for (const model of GEMINI_MODELS) {
      try {
        const res = await ai.models.generateContent({ model, contents: prompt })
        if (res?.text?.trim()) {
          raw = res.text.trim()
          break
        }
      } catch {
        // try next model
      }
    }

    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim()
    const parsed = JSON.parse(cleaned)
    const aiList: Array<{ id_solicitud: string; numero_asiento: number; motivo?: string }> = Array.isArray(parsed?.assignments)
      ? parsed.assignments
      : []

    const byId = new Map(trimmed.map((p) => [p.id_solicitud, p]))
    const usedSeats = new Set<number>()
    const assignedIds = new Set<string>()
    const finalAssignments: SeatAssignmentProposal[] = []

    for (const item of aiList) {
      const p = byId.get(item.id_solicitud)
      const seatNum = Math.round(Number(item.numero_asiento))
      if (!p || assignedIds.has(p.id_solicitud)) continue
      if (seatNum >= 1 && seatNum <= capacity && !usedSeats.has(seatNum)) {
        usedSeats.add(seatNum)
        assignedIds.add(p.id_solicitud)
        finalAssignments.push({
          id_solicitud: p.id_solicitud,
          nombre_completo: p.nombre_completo,
          departamento: p.departamento || 'General',
          genero: p.genero || 'No especificado',
          es_pase_medico: Boolean(p.es_pase_medico),
          es_raite: Boolean(p.es_raite),
          notificar_whatsapp: p.notificar_whatsapp !== false && !p.es_pase_medico,
          numero_asiento: seatNum,
          motivo: item.motivo || 'Asignado por Bacita IA',
        })
      }
    }

    // Fill any unplaced passengers into remaining seats safely
    let nextSeat = 1
    for (const p of trimmed) {
      if (assignedIds.has(p.id_solicitud)) continue
      while (usedSeats.has(nextSeat) && nextSeat <= capacity) nextSeat++
      if (nextSeat > capacity) break
      usedSeats.add(nextSeat)
      finalAssignments.push({
        id_solicitud: p.id_solicitud,
        nombre_completo: p.nombre_completo,
        departamento: p.departamento || 'General',
        genero: p.genero || 'No especificado',
        es_pase_medico: Boolean(p.es_pase_medico),
        es_raite: Boolean(p.es_raite),
        notificar_whatsapp: p.notificar_whatsapp !== false && !p.es_pase_medico,
        numero_asiento: nextSeat,
        motivo: 'Espacio disponible',
      })
    }

    finalAssignments.sort((a, b) => a.numero_asiento - b.numero_asiento)
    return {
      assignments: finalAssignments,
      summary: String(parsed?.summary || 'Listo, acomodé los lugares siguiendo tus indicaciones.'),
      aiUsed: true,
    }
  } catch {
    const fallback = heuristicArrange(trimmed, capacity, opts.instruccion)
    return { assignments: fallback, summary: 'Acomodo generado con reglas automáticas.', aiUsed: false }
  }
}

export async function POST(req: Request) {
  try {
    const supabase = getServiceSupabase()
    if (!supabase) return NextResponse.json({ error: 'Supabase no configurado' }, { status: 500 })

    const body = await req.json()
    const action = String(body.action || 'propose')
    const idViaje = String(body.id_viaje || '')

    if (!idViaje) return NextResponse.json({ error: 'Falta id_viaje' }, { status: 400 })

    const { data: viaje, error: vErr } = await supabase
      .from('transporte_personal_viajes')
      .select('*')
      .eq('id_viaje', idViaje)
      .single()

    if (vErr || !viaje) return NextResponse.json({ error: 'Viaje no encontrado' }, { status: 404 })

    if (action === 'propose') {
      const instruccion = String(body.instruccion || '').trim()
      const incluirPendientes = body.incluir_pendientes !== false

      // Fetch requests already linked to this trip OR matching date + vehicle type
      const { data: allSols } = await supabase
        .from('transporte_personal_solicitudes')
        .select('*')
        .order('creado_el', { ascending: true })

      const { data: users } = await supabase
        .from('viajes_usuarios')
        .select('id_usuario, telefono, genero, notas_asiento')

      const userByTel = new Map((users || []).map((u: any) => [u.telefono, u]))

      const vTipo = String(viaje.tipo_vehiculo || '').toLowerCase()
      const candidates = (allSols || [])
        .filter((s: any) => {
          if (s.estatus === 'Cancelado' || s.estatus === 'Rechazado' || s.estatus === 'Por cuenta propia' || s.estatus === 'Lista de Espera') {
            return false
          }
          if (!incluirPendientes && s.estatus === 'Pendiente') return false
          if (s.id_viaje === idViaje) return true
          if (!s.id_viaje && s.fecha_sugerida === viaje.fecha) {
            const sTipo = String(s.tipo_vehiculo || '').toLowerCase()
            return sTipo === vTipo || (vTipo.includes('auto') && sTipo.includes('camion') && !sTipo.includes('camionet'))
          }
          return false
        })
        .map((s: any) => {
          const u = userByTel.get(s.celular_whatsapp)
          return {
            ...s,
            genero: s.genero || u?.genero || 'No especificado',
            notas_asiento: s.notas_asiento || u?.notas_asiento || null,
          }
        })

      const result = await generateSeatingProposal({ viaje, passengers: candidates, instruccion })
      return NextResponse.json({ ok: true, viaje, ...result })
    }

    if (action === 'preview_rh') {
      const assignments: SeatAssignmentProposal[] = Array.isArray(body.assignments) ? body.assignments : []
      if (assignments.length === 0) return NextResponse.json({ error: 'No hay asientos en la propuesta' }, { status: 400 })

      const lines = assignments
        .sort((a, b) => a.numero_asiento - b.numero_asiento)
        .map((a) => {
          const tag = a.es_pase_medico ? ' [Pase Médico]' : a.es_raite ? ' [Raite]' : ''
          return `• Asiento *#${a.numero_asiento}*: ${a.nombre_completo} (${a.departamento})${tag}`
        })

      const msg = [
        `📋 *Vista Previa de Acomodo (SOLO RH) — Bacita*`,
        `Unidad: *${viaje.tipo_vehiculo}* | Ruta: *${viaje.nombre_ruta}*`,
        `Fecha: ${formatFechaCorta(viaje.fecha)} • ${formatHoraCorta(viaje.hora)} hrs`,
        `Chofer/Piloto: ${viaje.chofer_nombre || body.chofer_nombre || 'Por definir'}`,
        ``,
        ...lines,
        ``,
        `_(Este mapa es privado solo para RH. Los pasajeros nunca ven número de asiento.)_`,
      ].join('\n')

      const res = await notifyRhAdmins(supabase, msg, 'acomodo_previo_rh', idViaje)
      return NextResponse.json({ ok: true, ...res })
    }

    if (action === 'commit') {
      const assignments: SeatAssignmentProposal[] = Array.isArray(body.assignments) ? body.assignments : []
      const choferNombre = String(body.chofer_nombre || viaje.chofer_nombre || '').trim() || null
      if (assignments.length === 0) return NextResponse.json({ error: 'Sin asignaciones para guardar' }, { status: 400 })

      if (choferNombre && choferNombre !== viaje.chofer_nombre) {
        await supabase
          .from('transporte_personal_viajes')
          .update({ chofer_nombre: choferNombre })
          .eq('id_viaje', idViaje)
          .then(() => {})
      }

      // Clear previous seat rows for this trip cleanly and write the new confirmed layout
      await supabase.from('transporte_personal_asientos').delete().eq('id_viaje', idViaje)

      const seatRows = assignments.map((a) => ({
        id_viaje: idViaje,
        numero_asiento: a.numero_asiento,
        nombre_pasajero: a.nombre_completo,
        departamento_pasajero: a.departamento || 'General',
      }))

      const { error: insErr } = await supabase.from('transporte_personal_asientos').insert(seatRows)
      if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 })

      for (const a of assignments) {
        const clave = String(Math.floor(100000 + Math.random() * 900000))
        await supabase
          .from('transporte_personal_solicitudes')
          .update({
            estatus: 'Asignado',
            id_viaje: idViaje,
            numero_asiento: a.numero_asiento,
            chofer_nombre: choferNombre,
            clave_confirmacion: clave,
          })
          .eq('id_solicitud', a.id_solicitud)
      }

      return NextResponse.json({ ok: true, saved: assignments.length })
    }

    if (action === 'notify_passengers') {
      const portalUrl = String(body.portal_url || '')
      const choferNombre = String(body.chofer_nombre || viaje.chofer_nombre || 'Por confirmar')

      const { data: assigned } = await supabase
        .from('transporte_personal_solicitudes')
        .select('*')
        .eq('id_viaje', idViaje)
        .eq('estatus', 'Asignado')

      let sent = 0
      let skippedMedical = 0
      let skippedNoPhone = 0

      for (const s of assigned || []) {
        // STRICT RULE: Never send WhatsApp to silent medical passes!
        if (s.es_pase_medico || s.notificar_whatsapp === false) {
          skippedMedical++
          continue
        }
        const phone = String(s.celular_whatsapp || '').replace(/\D/g, '')
        if (phone.length < 10) {
          skippedNoPhone++
          continue
        }

        // STRICT RULE: NEVER include seat number in passenger confirmation!
        const msg = buildPassengerAuthorizedMessage({
          nombre: s.nombre_completo,
          tipoVehiculo: viaje.tipo_vehiculo,
          ruta: viaje.nombre_ruta,
          fecha: viaje.fecha,
          hora: viaje.hora,
          chofer: s.chofer_nombre || choferNombre,
          folio: s.folio || s.clave_confirmacion,
          portalUrl,
        })

        const r = await sendBacitaWhatsApp({
          supabase,
          phone,
          nombreDestino: s.nombre_completo,
          mensaje: msg,
          tipoMensaje: 'confirmacion_viaje',
          idViaje,
        })
        if (r.ok) sent++
      }

      return NextResponse.json({
        ok: true,
        sent,
        skippedMedical,
        skippedNoPhone,
      })
    }

    return NextResponse.json({ error: 'Acción no válida' }, { status: 400 })
  } catch (err: any) {
    console.error('Error en /api/viajes-portal/bacita-acomodo:', err)
    return NextResponse.json({ error: err?.message || 'Error interno' }, { status: 500 })
  }
}
