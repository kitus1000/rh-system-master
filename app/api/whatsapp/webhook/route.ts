import { NextRequest, NextResponse } from 'next/server'
import { processServerWhatsAppMessage } from '@/utils/whatsappMedicalEngine'

// Verificación oficial de Meta WhatsApp Business Cloud API (GET)
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const mode = searchParams.get('hub.mode')
  const token = searchParams.get('hub.verify_token')
  const challenge = searchParams.get('hub.challenge')

  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN || 'bacis_whatsapp_2026'

  if (mode === 'subscribe' && token === verifyToken && challenge) {
    return new NextResponse(challenge, { status: 200 })
  }
  return NextResponse.json(
    {
      ok: true,
      service: 'Grupo Minero Bacís — Webhook WhatsApp Médico 24/7 (Vercel)',
      configured: Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID),
    },
    { status: 200 }
  )
}

// Recepción 24/7 en la nube (Vercel) de mensajes entrantes de WhatsApp Business Cloud API (POST)
export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const entry = body?.entry?.[0]
    const change = entry?.changes?.[0]?.value
    const msg = change?.messages?.[0]

    if (!msg) {
      return NextResponse.json({ status: 'ignored_no_message' })
    }

    const fromPhone = String(msg.from || '')
    const text = msg.text?.body || msg.button?.text || msg.interactive?.button_reply?.title || ''

    if (!fromPhone || !text.trim()) {
      return NextResponse.json({ status: 'ignored_empty' })
    }

    const result = await processServerWhatsAppMessage(fromPhone, text)

    // Si el celular NO está registrado en Usuarios (perfiles), silencio absoluto
    if (result.ignored || !result.reply) {
      return NextResponse.json({ status: 'silenced_unregistered', from: fromPhone })
    }

    const waToken = process.env.WHATSAPP_TOKEN
    const waPhoneId = process.env.WHATSAPP_PHONE_ID

    if (waToken && waPhoneId) {
      await fetch(`https://graph.facebook.com/v21.0/${waPhoneId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${waToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: fromPhone,
          type: 'text',
          text: { body: result.reply },
        }),
      })
    }

    return NextResponse.json({
      status: 'replied',
      to: fromPhone,
      user: result.userProfile.nombre,
      aiUsed: result.aiUsed,
    })
  } catch (err: any) {
    console.error('Error en /api/whatsapp/webhook:', err)
    return NextResponse.json({ error: err?.message || 'Error interno' }, { status: 500 })
  }
}
