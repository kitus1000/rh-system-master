import { NextResponse } from 'next/server'
import { sendSystemEmail } from '@/utils/mailer'
import { buildActivationWhatsAppMessage, buildWhatsAppUrl } from '@/utils/viajesPortal'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const {
      nombre_completo,
      telefono,
      email,
      tipo_acceso = 'Camion',
      portal_url,
      tipo_aviso = 'activacion',
      ruta,
      fecha,
      hora,
      nota,
    } = body

    const finalPortalUrl = portal_url || 'https://tu-sistema/reservar-viaje'

    if (tipo_aviso === 'invitacion_avioneta') {
      const waText = [
        `Hola ${nombre_completo || 'colaborador'} ✈️`,
        `Tienes una invitación especial por única ocasión para viajar en AVIONETA (Grupo Bacis):`,
        `Ruta: ${ruta || 'Por confirmar'} | Fecha: ${fecha || ''} | Hora: ${hora || ''}`,
        nota ? `Nota: ${nota}` : '',
        `Confirma si tomas el lugar en: ${finalPortalUrl}`,
      ]
        .filter(Boolean)
        .join('\n')

      let emailResult: any = { sent: false, reason: 'NO_EMAIL' }
      if (email) {
        emailResult = await sendSystemEmail({
          to: email,
          subject: `Invitación especial en Avioneta — ${ruta || 'Grupo Bacis'}`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 16px; overflow: hidden;">
              <div style="background: #0b1220; color: #fff; padding: 20px 24px; border-bottom: 4px solid #dc2626;">
                <h2 style="margin: 0; color: #38bdf8;">INVITACIÓN A AVIONETA</h2>
                <p style="margin: 6px 0 0; font-size: 13px; color: #cbd5e1;">Grupo Bacis • Espacio disponible por única ocasión</p>
              </div>
              <div style="padding: 24px; color: #0f172a; font-size: 14px; line-height: 1.6;">
                <p>Hola <strong>${nombre_completo}</strong>,</p>
                <p>Se liberó un lugar en avioneta y te estamos ofreciendo este asiento:</p>
                <div style="background: #f1f5f9; padding: 14px; border-radius: 12px; margin: 16px 0;">
                  <div><strong>Ruta:</strong> ${ruta || 'Por confirmar'}</div>
                  <div><strong>Fecha:</strong> ${fecha || 'Por confirmar'}</div>
                  <div><strong>Hora:</strong> ${hora || 'Por confirmar'}</div>
                  ${nota ? `<div><strong>Nota:</strong> ${nota}</div>` : ''}
                </div>
                <p>Ingresa al portal para confirmar <strong>Sí tomo el lugar</strong> o <strong>No puedo</strong> y descargar tu boleto:</p>
                <a href="${finalPortalUrl}" style="display:inline-block;background:#dc2626;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold;">Abrir Invitación en el Portal</a>
              </div>
            </div>
          `,
          text: waText,
        })
      }

      return NextResponse.json({
        ok: true,
        emailResult,
        whatsappUrl: telefono ? buildWhatsAppUrl(telefono, waText) : null,
      })
    }

    // Default: activación de usuario
    const accesoLabel = tipo_acceso === 'Avioneta' ? 'Avioneta, Autobús y Camioneta' : 'Autobús y Camioneta'
    const waText = buildActivationWhatsAppMessage({
      nombre: nombre_completo || 'colaborador',
      tipoAcceso: tipo_acceso,
      portalUrl: finalPortalUrl,
    })

    let emailResult: any = { sent: false, reason: 'NO_EMAIL' }
    if (email) {
      emailResult = await sendSystemEmail({
        to: email,
        subject: 'Tu cuenta del Portal de Viajes Grupo Bacis ya está ACTIVA',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
            <div style="background: #0b1220; color: #fff; padding: 20px 24px; border-bottom: 4px solid #dc2626;">
              <h2 style="margin: 0; color: #fff;">GRUPO BACIS • VIAJES</h2>
              <p style="margin: 6px 0 0; font-size: 13px; color: #94a3b8;">Tu usuario ha sido autorizado</p>
            </div>
            <div style="padding: 24px; color: #0f172a; font-size: 14px; line-height: 1.6;">
              <p>Hola <strong>${nombre_completo}</strong>,</p>
              <p>Tu perfil del <strong>Portal de Viajes</strong> ya está <strong>ACTIVO</strong>.</p>
              <div style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 14px; border-radius: 12px; margin: 16px 0;">
                <div><strong>Acceso autorizado:</strong> ${accesoLabel}</div>
                <div><strong>Teléfono de ingreso:</strong> ${telefono || ''}</div>
              </div>
              <p>Ya puedes ingresar para ver calendarios, entrar a los muros, reservar viajes y consultar a <strong>Bacita</strong>.</p>
              <a href="${finalPortalUrl}" style="display:inline-block;background:#dc2626;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold;">Entrar al Portal de Viajes</a>
            </div>
          </div>
        `,
        text: waText,
      })
    }

    return NextResponse.json({
      ok: true,
      emailResult,
      whatsappUrl: telefono ? buildWhatsAppUrl(telefono, waText) : null,
    })
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 })
  }
}
