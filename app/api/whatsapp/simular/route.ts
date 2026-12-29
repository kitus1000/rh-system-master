import { NextRequest, NextResponse } from 'next/server'
import { processServerWhatsAppMessage } from '@/utils/whatsappMedicalEngine'
import { processBacitaTransporteWhatsApp } from '@/utils/bacitaTransporteEngine'

export async function POST(req: NextRequest) {
  try {
    const { phone, text } = await req.json()
    const cleanPhone = String(phone || '')
    const cleanText = String(text || '')

    // Probar primero Bacita Transporte (viajes, reservas, acomodo, raites, pases médicos)
    const bacitaRes = await processBacitaTransporteWhatsApp(cleanPhone, cleanText)
    if (bacitaRes.handled && bacitaRes.reply) {
      return NextResponse.json({
        ignored: false,
        reply: bacitaRes.reply,
        aiUsed: Boolean(bacitaRes.aiUsed),
        engine: 'bacita_transporte',
        userProfile: bacitaRes.userProfile || { nombre: 'Usuario', rol: 'VIAJES', source: 'bacita' },
        hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
        hasMetaCloudConfig: Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID),
      })
    }

    const result = await processServerWhatsAppMessage(cleanPhone, cleanText)
    return NextResponse.json({
      ...result,
      engine: 'medico',
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
      hasMetaCloudConfig: Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID),
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Error simulando WhatsApp' }, { status: 500 })
  }
}
