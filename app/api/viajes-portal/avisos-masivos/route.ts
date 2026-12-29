import { NextResponse } from 'next/server'
import { getServiceSupabase, sendBacitaWhatsApp } from '@/utils/whatsappSender'
import { formatFechaCorta, formatHoraCorta, toWhatsAppMxPhone } from '@/utils/viajesPortal'

export async function POST(req: Request) {
  try {
    const supabase = getServiceSupabase()
    if (!supabase) return NextResponse.json({ error: 'Supabase no configurado' }, { status: 500 })

    const body = await req.json()
    const action = String(body.action || 'aviso_masivo')
    const idViaje = String(body.id_viaje || '')
    const mensajeCustom = String(body.mensaje || '').trim()

    if (!idViaje) return NextResponse.json({ error: 'Selecciona un viaje primero.' }, { status: 400 })

    const { data: viaje, error: vErr } = await supabase
      .from('transporte_personal_viajes')
      .select('*')
      .eq('id_viaje', idViaje)
      .single()

    if (vErr || !viaje) return NextResponse.json({ error: 'Viaje no encontrado.' }, { status: 404 })

    const { data: pasajeros } = await supabase
      .from('transporte_personal_solicitudes')
      .select('*')
      .eq('id_viaje', idViaje)
      .in('estatus', ['Asignado', 'Autorizado'])

    let sent = 0
    let skipped = 0

    for (const p of pasajeros || []) {
      // Nunca mandar WhatsApp a pases médicos silenciosos ni celulares inválidos
      if (p.es_pase_medico || p.notificar_whatsapp === false) {
        skipped++
        continue
      }
      const clean = String(p.celular_whatsapp || '').replace(/\D/g, '')
      if (clean.length < 10) {
        skipped++
        continue
      }

      const firstName = String(p.nombre_completo || 'Compañero').trim().split(' ')[0]

      if (action === 'pedir_confirmacion') {
        const text = [
          `¡Hola ${firstName}! 😊 Soy *Bacita* de Grupo Bacís.`,
          `Solo paso a confirmar rapidito si sí alcanzas a abordar hoy tu viaje:`,
          ``,
          `• *Unidad:* ${viaje.tipo_vehiculo}`,
          `• *Ruta:* ${viaje.nombre_ruta}`,
          `• *Fecha y hora:* ${formatFechaCorta(viaje.fecha)} a las ${formatHoraCorta(viaje.hora)} hrs`,
          viaje.chofer_nombre ? `• *Chofer / Piloto:* ${viaje.chofer_nombre}` : null,
          ``,
          `Por favor respóndeme *SÍ* si sí vas, o *NO* si necesitas cancelar para apoyar a otro compañero. ¡Gracias! 🌟`,
        ]
          .filter(Boolean)
          .join('\n')

        const r = await sendBacitaWhatsApp({
          supabase,
          phone: clean,
          nombreDestino: p.nombre_completo,
          mensaje: text,
          tipoMensaje: 'confirmacion_abordaje',
          idViaje,
        })

        if (r.ok) {
          sent++
          const waPhone = toWhatsAppMxPhone(clean)
          await supabase
            .from('viajes_whatsapp_estado')
            .upsert(
              [
                {
                  telefono: waPhone,
                  estado: 'esperando_confirmacion_abordaje',
                  payload: {
                    id_solicitud: p.id_solicitud,
                    id_viaje: idViaje,
                    nombre: p.nombre_completo,
                    tipo_vehiculo: viaje.tipo_vehiculo,
                    ruta: viaje.nombre_ruta,
                    fecha: viaje.fecha,
                    hora: viaje.hora,
                    numero_asiento: p.numero_asiento,
                  },
                  actualizado_el: new Date().toISOString(),
                },
              ],
              { onConflict: 'telefono' }
            )
            .then(() => {})
        }
      } else {
        if (!mensajeCustom) {
          return NextResponse.json({ error: 'Escribe el aviso que quieres enviar al viaje.' }, { status: 400 })
        }
        const text = [
          `¡Hola ${firstName}! 📢 Soy *Bacita* con un aviso importante sobre tu viaje:`,
          `*${viaje.tipo_vehiculo} — ${viaje.nombre_ruta}* (${formatFechaCorta(viaje.fecha)} ${formatHoraCorta(viaje.hora)} hrs)`,
          ``,
          mensajeCustom,
          ``,
          `Cualquier duda aquí estoy para apoyarte 😊`,
        ].join('\n')

        const r = await sendBacitaWhatsApp({
          supabase,
          phone: clean,
          nombreDestino: p.nombre_completo,
          mensaje: text,
          tipoMensaje: 'aviso_masivo',
          idViaje,
        })
        if (r.ok) sent++
      }
    }

    return NextResponse.json({ ok: true, sent, skipped })
  } catch (err: any) {
    console.error('Error en /api/viajes-portal/avisos-masivos:', err)
    return NextResponse.json({ error: err?.message || 'Error al enviar avisos' }, { status: 500 })
  }
}
