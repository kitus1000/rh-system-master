import { createClient, SupabaseClient } from '@supabase/supabase-js'
import { toWhatsAppMxPhone, formatFechaCorta, formatHoraCorta } from '@/utils/viajesPortal'

export function getServiceSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false } })
}

export interface SendWhatsAppOptions {
  supabase?: SupabaseClient | null
  phone: string
  nombreDestino?: string
  mensaje: string
  tipoMensaje?: string
  idViaje?: string | null
  /** Si true, solo encola en outbox para el worker de Render si Meta no está configurado */
  preferQueueOnNoMeta?: boolean
}

export interface SendWhatsAppResult {
  ok: boolean
  canal: 'meta' | 'outbox_queue' | 'none'
  error?: string
  outboxId?: string
}

/**
 * Envía un mensaje de WhatsApp usando Meta Cloud API si está configurada,
 * o lo encola de forma segura en `viajes_whatsapp_outbox` para que el bot 24/7 en Render lo entregue
 * con pausas anti-bloqueo. Siempre guarda bitácora en `viajes_whatsapp_outbox`.
 */
export async function sendBacitaWhatsApp(opts: SendWhatsAppOptions): Promise<SendWhatsAppResult> {
  const toPhone = toWhatsAppMxPhone(opts.phone)
  if (!toPhone || toPhone.length < 10) {
    return { ok: false, canal: 'none', error: 'Teléfono inválido' }
  }

  const supabase = opts.supabase ?? getServiceSupabase()
  const waToken = process.env.WHATSAPP_TOKEN
  const waPhoneId = process.env.WHATSAPP_PHONE_ID

  // 1. Intentar Meta Cloud API oficial si existen credenciales
  if (waToken && waPhoneId) {
    try {
      const res = await fetch(`https://graph.facebook.com/v21.0/${waPhoneId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${waToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: toPhone,
          type: 'text',
          text: { body: opts.mensaje },
        }),
      })

      if (res.ok) {
        if (supabase) {
          await supabase
            .from('viajes_whatsapp_outbox')
            .insert([
              {
                telefono: toPhone,
                nombre_destino: opts.nombreDestino || null,
                tipo_mensaje: opts.tipoMensaje || 'general',
                mensaje: opts.mensaje,
                id_viaje: opts.idViaje || null,
                estatus: 'Enviado',
                canal: 'meta',
                enviado_el: new Date().toISOString(),
              },
            ])
            .then(() => {})
        }
        return { ok: true, canal: 'meta' }
      }

      const errText = await res.text()
      // Si Meta falló, caer a la cola de Render para no perder el aviso
      if (supabase) {
        const { data } = await supabase
          .from('viajes_whatsapp_outbox')
          .insert([
            {
              telefono: toPhone,
              nombre_destino: opts.nombreDestino || null,
              tipo_mensaje: opts.tipoMensaje || 'general',
              mensaje: opts.mensaje,
              id_viaje: opts.idViaje || null,
              estatus: 'Pendiente',
              canal: 'render_qr',
              error_detalle: `Meta HTTP ${res.status}: ${errText.slice(0, 180)}`,
            },
          ])
          .select('id_outbox')
          .single()
        return {
          ok: true,
          canal: 'outbox_queue',
          outboxId: data?.id_outbox,
          error: `Meta HTTP ${res.status} (encolado para bot Render)`,
        }
      }
      return { ok: false, canal: 'none', error: `Meta HTTP ${res.status}: ${errText.slice(0, 180)}` }
    } catch (err: any) {
      if (supabase) {
        await supabase
          .from('viajes_whatsapp_outbox')
          .insert([
            {
              telefono: toPhone,
              nombre_destino: opts.nombreDestino || null,
              tipo_mensaje: opts.tipoMensaje || 'general',
              mensaje: opts.mensaje,
              id_viaje: opts.idViaje || null,
              estatus: 'Pendiente',
              canal: 'render_qr',
              error_detalle: err?.message || 'Error de red Meta',
            },
          ])
          .then(() => {})
        return { ok: true, canal: 'outbox_queue', error: err?.message }
      }
      return { ok: false, canal: 'none', error: err?.message }
    }
  }

  // 2. Sin credenciales de Meta en env: encolar para el worker 24/7 en Render
  if (supabase && opts.preferQueueOnNoMeta !== false) {
    const { data, error } = await supabase
      .from('viajes_whatsapp_outbox')
      .insert([
        {
          telefono: toPhone,
          nombre_destino: opts.nombreDestino || null,
          tipo_mensaje: opts.tipoMensaje || 'general',
          mensaje: opts.mensaje,
          id_viaje: opts.idViaje || null,
          estatus: 'Pendiente',
          canal: 'render_qr',
        },
      ])
      .select('id_outbox')
      .single()

    if (!error) {
      return { ok: true, canal: 'outbox_queue', outboxId: data?.id_outbox }
    }
  }

  return { ok: false, canal: 'none', error: 'Sin Meta API ni tabla outbox disponible.' }
}

/**
 * Envía una alerta / vista previa EXCLUSIVAMENTE a los números de RH registrados en `viajes_rh_admins`.
 */
export async function notifyRhAdmins(
  supabase: SupabaseClient,
  mensaje: string,
  tipoMensaje = 'alerta_rh',
  idViaje?: string | null
): Promise<{ total: number; sent: number }> {
  const { data: rhList } = await supabase
    .from('viajes_rh_admins')
    .select('nombre, telefono')
    .eq('activo', true)
    .eq('recibe_alertas', true)

  const list = rhList || []
  let sent = 0
  for (const rh of list) {
    const r = await sendBacitaWhatsApp({
      supabase,
      phone: rh.telefono,
      nombreDestino: rh.nombre,
      mensaje,
      tipoMensaje,
      idViaje,
    })
    if (r.ok) sent++
  }
  return { total: list.length, sent }
}

/**
 * REGLA ESTRICTA: Mensaje de confirmación de viaje para el PASAJERO.
 * JAMÁS incluye número de asiento (solo unidad, ruta, fecha, hora, chofer y folio).
 */
export function buildPassengerAuthorizedMessage(opts: {
  nombre: string
  tipoVehiculo: string
  ruta: string
  fecha: string
  hora: string
  chofer?: string | null
  folio?: string | null
  portalUrl?: string
}): string {
  const firstName = opts.nombre.trim().split(' ')[0] || opts.nombre
  return [
    `¡Hola ${firstName}! 😊 Soy *Bacita* de Grupo Bacís.`,
    `Me da mucho gusto avisarte que tu viaje ya quedó *AUTORIZADO* ✅:`,
    ``,
    `• *Unidad:* ${opts.tipoVehiculo}`,
    `• *Ruta:* ${opts.ruta}`,
    `• *Fecha:* ${formatFechaCorta(opts.fecha)}`,
    `• *Hora de salida:* ${formatHoraCorta(opts.hora)} hrs`,
    `• *Chofer / Piloto:* ${opts.chofer || 'Por asignar'}`,
    opts.folio ? `• *Folio:* ${opts.folio}` : null,
    ``,
    `Por favor preséntate con anticipación. El acomodo se coordina directamente al abordar para comodidad de todos.`,
    opts.portalUrl ? `Puedes consultar tu pase aquí: ${opts.portalUrl}` : null,
    `¡Que tengas un excelente y seguro viaje! 🌟`,
  ]
    .filter(Boolean)
    .join('\n')
}

export function generateFolio(): string {
  const num = Math.floor(1000 + Math.random() * 9000)
  return `BAC-${num}`
}
