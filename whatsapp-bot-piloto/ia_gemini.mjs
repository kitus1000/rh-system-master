const GEMINI_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
  'gemini-2.5-flash-lite',
  'gemini-3-flash-preview',
]

export async function callGeminiText(apiKey, systemInstruction, userPrompt, maxOutputTokens = 380) {
  if (!apiKey) return { ok: false, error: 'Sin GEMINI_API_KEY' }

  let lastErr = ''
  for (const model of GEMINI_MODELS) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 9000)

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemInstruction }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: userPrompt }],
            },
          ],
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens,
          },
        }),
      })
      clearTimeout(timer)

      const json = await res.json().catch(() => ({}))
      if (res.ok) {
        const text = json?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim()
        if (text) return { ok: true, model, text }
      }
      lastErr = `${model} (${res.status}): ${json?.error?.message || 'sin respuesta'}`
    } catch (e) {
      lastErr = `${model}: ${e?.message || 'timeout'}`
    }
  }

  return { ok: false, error: lastErr }
}

export async function extractNaturalIntentWithGemini(apiKey, rawMessage, userProfile) {
  const sys = `Eres el clasificador de intenciones del Asistente Médico de Grupo Minero Bacís en WhatsApp.
Debes responder ÚNICAMENTE un JSON válido (sin markdown ni texto extra) con esta forma:
{"accion":"BUSCAR_PERSONA|PASES_HOY|FARMACIA|STOCK_BAJO|RESUMEN_CLINICA|MENU|CONVERSACION","busqueda":"nombre de persona o medicamento si aplica, o vacio"}

Reglas:
- Si pregunta dónde está alguien, si sacó pase, si fue a clínica, cómo está un trabajador o da un nombre/apellido/ficha: accion = "BUSCAR_PERSONA", busqueda = solo el nombre/apellido/ficha limpio.
- Si pregunta quién tiene pase médico hoy, quién salió a Durango, qué personal de su área está en pase: accion = "PASES_HOY", busqueda = "".
- Si pregunta por medicamentos bajos, faltantes o alertas de farmacia: accion = "STOCK_BAJO", busqueda = "".
- Si pregunta existencia de un medicamento específico (ej. paracetamol, cafeaspirina): accion = "FARMACIA", busqueda = nombre del medicamento.
- Si pregunta resumen de clínica, cuántas consultas hubo hoy o estado general: accion = "RESUMEN_CLINICA", busqueda = "".
- Si solo saluda o pide opciones/ayuda: accion = "MENU", busqueda = "".
- Si es un agradecimiento o plática corta (ej. "gracias", "ok perfecto", "enterado"): accion = "CONVERSACION", busqueda = "".`

  const res = await callGeminiText(apiKey, sys, `Usuario (${userProfile.rol}): "${rawMessage}"`, 120)
  if (!res.ok) return null
  try {
    const cleaned = res.text.replace(/```json|```/gi, '').trim()
    const match = cleaned.match(/\{[\s\S]*\}/)
    if (!match) return null
    return JSON.parse(match[0])
  } catch {
    return null
  }
}

export async function humanizeWhatsAppReplyWithGemini(apiKey, userProfile, userMessage, factualData) {
  const hoyStr = new Date().toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const sys = `Eres el Asistente Oficial de la Clínica Médica y Recursos Humanos de Grupo Minero Bacís (Unidad El Herrero) por WhatsApp.
Hoy es ${hoyStr}. Hablas en español de México: amable, claro, respetuoso, directo y natural, con formato limpio para WhatsApp (*negritas*, viñetas cortas y emojis moderados).

REGLAS ESTRICTAS DE PRECISIÓN Y SEGURIDAD:
1. Usa ÚNICAMENTE los datos reales proporcionados en "DATOS REALES DE LA BASE DE DATOS".
2. NUNCA inventes nombres, fechas, folios, diagnósticos, medicamentos ni cantidades.
3. Si los datos dicen "SIN PASE MÉDICO ACTIVO", afirma claramente que HOY NO tiene pase médico vigente y está disponible en su departamento. Si aparece un registro histórico pasado (vencido), aclara explícitamente que es un historial antiguo ya vencido y NO un pase actual.
4. Distingue con precisión entre "Pase Médico (Titular)" y "Acompañante Médico" de un familiar.
5. PRIVACIDAD CLÍNICA TOTAL: NUNCA incluyas ni menciones motivos médicos, padecimientos, síntomas ni diagnósticos por WhatsApp (para ningún rol). Solo reporta datos operativos: estatus de pase, folio, tipo, fechas de salida/retorno y hospital/destino.
6. Respeta la jerarquía del usuario (${userProfile.nombre} — Rol: ${userProfile.rol}, Departamento: ${userProfile.departamento}). Si los datos dicen que una consulta está fuera de su departamento o restringida, explícalo con amabilidad pero firmeza.
7. Mantén la respuesta breve, fácil de leer en celular (máximo 8 a 10 líneas).`

  const prompt = `Usuario que escribe: ${userProfile.nombre} (${userProfile.rolOriginal || userProfile.rol})
Mensaje del usuario: "${userMessage}"

DATOS REALES DE LA BASE DE DATOS:
${factualData}

Redacta la respuesta natural por WhatsApp:`

  const res = await callGeminiText(apiKey, sys, prompt, 420)
  if (!res.ok || !res.text) return null
  return { text: res.text, model: res.model }
}
