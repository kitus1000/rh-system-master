import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { GoogleGenAI } from '@google/genai'
import { formatFechaCorta, formatHoraCorta } from '@/utils/viajesPortal'

const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
  'gemini-2.5-flash-lite',
]

function getSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false } })
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const question = String(body.message || '').trim()
    const userId = String(body.id_usuario || '').trim()
    const userName = String(body.nombre_completo || 'Compañero').trim()
    const tipoAcceso: 'Camion' | 'Avioneta' =
      body.tipo_acceso === 'Avioneta' ? 'Avioneta' : 'Camion'
    const history: Array<{ role: 'user' | 'assistant'; text: string }> = Array.isArray(body.history)
      ? body.history.slice(-6)
      : []

    const supabase = getSupabaseClient()
    if (!supabase) {
      return NextResponse.json({
        reply: 'Ahora mismo no logro consultar los viajes. Intenta en unos segundos.',
        mood: 'aviso',
      })
    }

    const today = new Date().toISOString().split('T')[0]

    // Fetch upcoming non-cancelled trips
    const [{ data: viajesRaw }, { data: asientosRaw }, { data: accesosRaw }] = await Promise.all([
      supabase
        .from('transporte_personal_viajes')
        .select('id_viaje, tipo_vehiculo, nombre_ruta, fecha, hora, capacidad_total, estado')
        .gte('fecha', today)
        .neq('estado', 'Cancelado')
        .order('fecha', { ascending: true })
        .order('hora', { ascending: true })
        .limit(25),
      supabase.from('transporte_personal_asientos').select('id_viaje'),
      userId
        ? supabase
            .from('viajes_accesos_especiales')
            .select('id_viaje')
            .eq('id_usuario', userId)
            .eq('estatus', 'Activo')
        : Promise.resolve({ data: [] as any[] }),
    ])

    const occupiedMap = new Map<string, number>()
    for (const a of asientosRaw || []) {
      occupiedMap.set(a.id_viaje, (occupiedMap.get(a.id_viaje) || 0) + 1)
    }

    const specialTripIds = new Set((accesosRaw || []).map((x: any) => x.id_viaje))

    // Enforce strict privacy: Camion users NEVER see Avioneta flights unless granted special 1-trip access!
    const visibleViajes = (viajesRaw || []).filter((v: any) => {
      const isAvioneta = String(v.tipo_vehiculo || '').toLowerCase().includes('avion')
      if (!isAvioneta) return true
      return tipoAcceso === 'Avioneta' || specialTripIds.has(v.id_viaje)
    })

    const resumenViajes = visibleViajes.map((v: any) => {
      const ocupados = occupiedMap.get(v.id_viaje) || 0
      const libres = Math.max(0, (v.capacidad_total || 0) - ocupados)
      return `- ${v.tipo_vehiculo} | ${v.nombre_ruta} | Fecha: ${formatFechaCorta(v.fecha)} | Hora: ${formatHoraCorta(v.hora)} | Libres: ${libres}/${v.capacidad_total} | Estado: ${v.estado}`
    })

    // Quick summary mode (for compact non-intrusive bubble)
    if (body.mode === 'summary') {
      if (visibleViajes.length === 0) {
        return NextResponse.json({
          reply: `Hola ${userName.split(' ')[0]}, hoy no hay salidas próximas publicadas. Te aviso apenas abran una.`,
          mood: 'idle',
        })
      }
      const next = visibleViajes[0]
      const libresNext = Math.max(0, (next.capacidad_total || 0) - (occupiedMap.get(next.id_viaje) || 0))
      return NextResponse.json({
        reply: `Próxima salida: ${next.tipo_vehiculo} ${next.nombre_ruta} (${formatFechaCorta(next.fecha)} ${formatHoraCorta(next.hora)}), ${libresNext} lugares libres.`,
        mood: 'aviso',
      })
    }

    const apiKey = process.env.GEMINI_API_KEY
    const fallbackReply =
      visibleViajes.length === 0
        ? `Por ahora no hay viajes próximos disponibles para ti, ${userName.split(' ')[0]}. Revisa más tarde los muros.`
        : `Tenemos ${visibleViajes.length} salida(s) próxima(s). La más cercana: ${visibleViajes[0].tipo_vehiculo} "${visibleViajes[0].nombre_ruta}" el ${formatFechaCorta(visibleViajes[0].fecha)} a las ${formatHoraCorta(visibleViajes[0].hora)}.`

    if (!apiKey) {
      return NextResponse.json({ reply: fallbackReply, mood: 'hablando' })
    }

    const systemPrompt = `Eres "Bacita", la asistente ejecutiva virtual de Grupo Bacis para reservaciones de transporte.
Personalidad: amable, profesional, ágil y muy breve (máximo 2 o 3 líneas cortas, sin párrafos largos, sin tablas markdown).
Reglas estrictas:
1. Solo menciona los viajes listados abajo. Nunca inventes horarios, rutas ni lugares.
2. Si el usuario es de tipo "Camion", NO menciones avionetas ni vuelos privados (a menos que aparezcan en la lista por permiso especial).
3. Indica brevemente fecha, hora y lugares libres, e invítalo a elegir el viaje en el Muro o en Reservar.
4. Responde en español mexicano natural y cordial.

Usuario actual: ${userName} (Acceso: ${tipoAcceso})
Fecha de hoy: ${formatFechaCorta(today)}

Viajes disponibles para este usuario:
${resumenViajes.length > 0 ? resumenViajes.join('\n') : '(No hay viajes programados próximos)'}`

    const historyText = history
      .map((h) => `${h.role === 'user' ? 'Usuario' : 'Bacita'}: ${h.text}`)
      .join('\n')

    const fullPrompt = `${systemPrompt}\n\n${historyText ? `Conversación reciente:\n${historyText}\n\n` : ''}Usuario: ${question || '¿Qué viajes hay disponibles?'}\nBacita:`

    const ai = new GoogleGenAI({ apiKey })
    let replyText = ''

    for (const model of GEMINI_MODELS) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: fullPrompt,
        })
        const candidate = res?.text?.trim()
        if (candidate) {
          replyText = candidate
          break
        }
      } catch {
        // try next Gemini model in fallback list
      }
    }

    if (!replyText) {
      replyText = fallbackReply
    }

    // Suggest an animation pose/mood for Bacita
    const lower = replyText.toLowerCase()
    const mood =
      lower.includes('listo') || lower.includes('confirm') || lower.includes('boleto')
        ? 'confirmando'
        : lower.includes('no hay') || lower.includes('lleno') || lower.includes('sin lugar')
        ? 'aviso'
        : 'hablando'

    return NextResponse.json({
      reply: replyText,
      mood,
    })
  } catch (err: any) {
    console.error('Error in bacita-ia:', err)
    return NextResponse.json({
      reply: 'Tuve un detalle rápido al consultar los horarios. Intenta de nuevo en un momento.',
      mood: 'aviso',
    })
  }
}
