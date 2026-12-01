import { NextRequest, NextResponse } from 'next/server'
import { processServerWhatsAppMessage } from '@/utils/whatsappMedicalEngine'

export async function POST(req: NextRequest) {
  try {
    const { phone, text } = await req.json()
    const result = await processServerWhatsAppMessage(String(phone || ''), String(text || ''))
    return NextResponse.json({
      ...result,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
      hasMetaCloudConfig: Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID),
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Error simulando WhatsApp' }, { status: 500 })
  }
}
