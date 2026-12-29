import { NextResponse } from 'next/server'
import { getServiceSupabase, generateFolio } from '@/utils/whatsappSender'

interface MedicalPassPair {
  pase_medico: string
  acompanante?: string | null
  observaciones?: string | null
}

/**
 * Agenda pases médicos y sus acompañantes (desde Excel o texto pegado a Bacita)
 * SIEMPRE en modo silencioso: `es_pase_medico = true`, `notificar_whatsapp = false`.
 * Jamás se les envía WhatsApp porque con frecuencia son familiares o externos.
 */
export async function POST(req: Request) {
  try {
    const supabase = getServiceSupabase()
    if (!supabase) return NextResponse.json({ error: 'Supabase no configurado' }, { status: 500 })

    const body = await req.json()
    const idViaje = String(body.id_viaje || '')
    const rows: MedicalPassPair[] = Array.isArray(body.rows) ? body.rows : []
    const autoAssignSeats = body.auto_assign_seats !== false

    if (!idViaje) return NextResponse.json({ error: 'Selecciona el viaje donde apartar los pases médicos.' }, { status: 400 })
    if (rows.length === 0) return NextResponse.json({ error: 'No se recibieron nombres de pases médicos.' }, { status: 400 })

    const { data: viaje, error: vErr } = await supabase
      .from('transporte_personal_viajes')
      .select('*')
      .eq('id_viaje', idViaje)
      .single()

    if (vErr || !viaje) return NextResponse.json({ error: 'Viaje no encontrado.' }, { status: 404 })

    const isAvioneta = String(viaje.tipo_vehiculo || '').toLowerCase().includes('avion')
    const capacity = isAvioneta ? 4 : Number(viaje.capacidad_total || 37)

    // Find currently occupied seats
    const { data: existingSeats } = await supabase
      .from('transporte_personal_asientos')
      .select('numero_asiento')
      .eq('id_viaje', idViaje)

    const used = new Set<number>((existingSeats || []).map((s: any) => Number(s.numero_asiento)))

    const pickFreeSeat = (): number | null => {
      for (let i = 1; i <= capacity; i++) {
        if (!used.has(i)) {
          used.add(i)
          return i
        }
      }
      return null
    }

    const pickAdjacentPair = (): [number, number] | null => {
      // Try side-by-side pairs (1-2, 3-4, 5-6...)
      for (let i = 1; i < capacity; i += 2) {
        if (!used.has(i) && !used.has(i + 1)) {
          used.add(i)
          used.add(i + 1)
          return [i, i + 1]
        }
      }
      const a = pickFreeSeat()
      const b = pickFreeSeat()
      if (a && b) return [a, b]
      return null
    }

    const created: Array<{ nombre: string; tipo: string; asiento: number | null }> = []
    let overflow = 0

    for (const r of rows) {
      const paciente = String(r.pase_medico || '').trim()
      const acomp = String(r.acompanante || '').trim()
      const hasAcomp =
        Boolean(acomp) &&
        !['no', 'ninguno', 'ninguna', 'n/a', 'sin acompañante', 'sin acompanante', 'solo', 'sola', '-'].includes(
          acomp.toLowerCase()
        )

      if (!paciente) continue

      let seatPac: number | null = null
      let seatAcomp: number | null = null

      if (autoAssignSeats) {
        if (hasAcomp) {
          const pair = pickAdjacentPair()
          if (pair) {
            seatPac = pair[0]
            seatAcomp = pair[1]
          }
        } else {
          seatPac = pickFreeSeat()
        }
      }

      // 1. Insert medical pass patient (SILENT — NO WHATSAPP)
      const folioPac = generateFolio()
      const { data: insertedPac } = await supabase
        .from('transporte_personal_solicitudes')
        .insert([
          {
            nombre_completo: paciente,
            departamento: 'Pase Médico',
            celular_whatsapp: '0000000000',
            tipo_vehiculo: viaje.tipo_vehiculo,
            fecha_sugerida: viaje.fecha,
            estatus: seatPac ? 'Asignado' : 'Autorizado',
            id_viaje: idViaje,
            numero_asiento: seatPac,
            chofer_nombre: viaje.chofer_nombre || null,
            clave_confirmacion: folioPac,
          },
        ])
        .select('id_solicitud')
        .single()

      if (insertedPac?.id_solicitud) {
        await supabase
          .from('transporte_personal_solicitudes')
          .update({
            folio: folioPac,
            es_pase_medico: true,
            es_acompanante_medico: false,
            notificar_whatsapp: false,
            observaciones: r.observaciones || 'Apartado por Excel/Lista de Pases Médicos (sin envío de WhatsApp)',
          })
          .eq('id_solicitud', insertedPac.id_solicitud)
          .then(() => {})
      }

      if (seatPac) {
        await supabase
          .from('transporte_personal_asientos')
          .insert([
            {
              id_viaje: idViaje,
              numero_asiento: seatPac,
              nombre_pasajero: `${paciente} [Pase Médico]`,
              departamento_pasajero: 'Pase Médico',
            },
          ])
          .then(() => {})
      } else if (autoAssignSeats) {
        overflow++
      }

      created.push({ nombre: paciente, tipo: 'Pase Médico', asiento: seatPac })

      // 2. Insert companion right beside patient (SILENT — NO WHATSAPP)
      if (hasAcomp) {
        const folioAc = generateFolio()
        const { data: insertedAc } = await supabase
          .from('transporte_personal_solicitudes')
          .insert([
            {
              nombre_completo: acomp,
              departamento: 'Acompañante Médico',
              celular_whatsapp: '0000000000',
              tipo_vehiculo: viaje.tipo_vehiculo,
              fecha_sugerida: viaje.fecha,
              estatus: seatAcomp ? 'Asignado' : 'Autorizado',
              id_viaje: idViaje,
              numero_asiento: seatAcomp,
              chofer_nombre: viaje.chofer_nombre || null,
              clave_confirmacion: folioAc,
            },
          ])
          .select('id_solicitud')
          .single()

        if (insertedAc?.id_solicitud) {
          await supabase
            .from('transporte_personal_solicitudes')
            .update({
              folio: folioAc,
              es_pase_medico: true,
              es_acompanante_medico: true,
              acompanante_de: paciente,
              notificar_whatsapp: false,
              observaciones: `Acompañante médico de ${paciente} (sin envío de WhatsApp)`,
            })
            .eq('id_solicitud', insertedAc.id_solicitud)
            .then(() => {})
        }

        if (seatAcomp) {
          await supabase
            .from('transporte_personal_asientos')
            .insert([
              {
                id_viaje: idViaje,
                numero_asiento: seatAcomp,
                nombre_pasajero: `${acomp} [Acomp. de ${paciente}]`,
                departamento_pasajero: 'Acompañante Médico',
              },
            ])
            .then(() => {})
        } else if (autoAssignSeats) {
          overflow++
        }

        created.push({ nombre: acomp, tipo: `Acompañante de ${paciente}`, asiento: seatAcomp })
      }
    }

    return NextResponse.json({
      ok: true,
      totalRegistered: created.length,
      overflow,
      created,
    })
  } catch (err: any) {
    console.error('Error en /api/viajes-portal/pases-excel:', err)
    return NextResponse.json({ error: err?.message || 'Error al agendar pases médicos' }, { status: 500 })
  }
}
