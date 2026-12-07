const GEMINI_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
  'gemini-2.5-flash-lite',
  'gemini-3-flash-preview',
]

export async function callGeminiText(apiKey, systemInstruction, userPrompt, maxOutputTokens = 420) {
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
            temperature: 0.45,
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

function formatHistoryForPrompt(recentHistory = [], lastPersonName = '') {
  const lines = []
  if (lastPersonName) {
    lines.push(`Última persona consultada en esta plática: ${lastPersonName}`)
  }
  if (Array.isArray(recentHistory) && recentHistory.length > 0) {
    lines.push('Últimos mensajes de la conversación:')
    recentHistory.slice(-6).forEach((t) => {
      const who = t.role === 'model' ? 'Asistente' : 'Usuario'
      lines.push(`- ${who}: ${String(t.text || '').replace(/\s+/g, ' ').slice(0, 220)}`)
    })
  }
  return lines.join('\n')
}

export async function extractNaturalIntentWithGemini(apiKey, rawMessage, userProfile, recentHistory = [], lastPersonName = '') {
  const histTxt = formatHistoryForPrompt(recentHistory, lastPersonName)
  const sys = `Eres el clasificador conversacional del Asistente Oficial de Grupo Minero Bacís (Unidad El Herrero) por WhatsApp.
Debes responder ÚNICAMENTE un JSON válido (sin markdown ni texto extra) con esta forma:
{"accion":"BUSCAR_PERSONA|PASES_HOY|CALENDARIO_QUINCENALES|CALENDARIO_TRABAJANDO|CALENDARIO_DESCANSO|ESCALAFON_VACANTES|FARMACIA|STOCK_BAJO|RESUMEN_CLINICA|MENU|CONVERSACION","busqueda":"nombre o ficha o medicamento si aplica"}

Reglas clave:
1. Si pregunta por una persona específica ("donde anda", "si está trabajando hoy", "cuando regresa", "cuando le toca descansar", "en qué cama está", "tiene pase", "qué beneficiarios tiene", "tiene esposa/hijos registrados", "es beneficiaria", "tiene seguro") o si hace una pregunta de seguimiento SIN repetir el nombre ("y cuándo regresa?", "y cuándo descansa?", "y qué beneficiarios tiene?", "qué rol tiene?", "y dónde duerme?"): accion = "BUSCAR_PERSONA", y en "busqueda" pon el nombre completo de la última persona de la plática si aplica!
2. Si pregunta en general por los QUINCENALES o personal de rol/descansos (ej. "cómo andan los quincenales?", "quiénes de quincenal descansan?", "quién regresa pronto?"):
   - Si pregunta específicamente quién está DESCANSANDO o cuándo REGRESAN -> accion = "CALENDARIO_DESCANSO"
   - Si pregunta quién está TRABAJANDO hoy / en guardia -> accion = "CALENDARIO_TRABAJANDO"
   - Si pregunta en general por quincenales o roles -> accion = "CALENDARIO_QUINCENALES"
3. Si pregunta quién tiene pase médico hoy / quién salió a Durango / acompañantes hoy: accion = "PASES_HOY".
4. Si pregunta por vacantes abiertas, convocatorias o escalafón sindical: accion = "ESCALAFON_VACANTES".
5. Si pregunta por medicamentos bajos o faltantes en farmacia: accion = "STOCK_BAJO".
6. Si pregunta existencia de un medicamento específico: accion = "FARMACIA", busqueda = medicamento.
7. Si pide resumen general de clínica: accion = "RESUMEN_CLINICA".
8. Si solo saluda por primera vez o pide menú/qué puedes hacer: accion = "MENU".
9. Si es plática cordial ("gracias", "va que va", "perfecto", "órale", "de acuerdo", "buen día"): accion = "CONVERSACION".`

  const prompt = `${histTxt ? histTxt + '\n\n' : ''}Usuario (${userProfile.rol}): "${rawMessage}"`
  const res = await callGeminiText(apiKey, sys, prompt, 140)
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

export async function humanizeWhatsAppReplyWithGemini(apiKey, userProfile, userMessage, factualData, recentHistory = []) {
  const hoyStr = new Date().toLocaleDateString('es-MX', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })
  const hasPriorTurns = Array.isArray(recentHistory) && recentHistory.length >= 2
  const histTxt = formatHistoryForPrompt(recentHistory, '')

  const sys = `Eres el Asistente Oficial de RH, Clínica y Operación de Grupo Minero Bacís (Unidad El Herrero) por WhatsApp.
Hoy es ${hoyStr}.
Hablas en español de México de forma muy fluida, cálida, ágil y natural — como una persona atenta y eficiente de Recursos Humanos que ya conoce el ritmo de la mina.

ESTILO CONVERSACIONAL:
${hasPriorTurns ? '- Como ya vienen platicando en esta conversación, NO repitas saludos formales ni digas "¡Hola [Nombre]!" otra vez; responde directo y natural dando continuidad a la charla.' : '- Saluda brevemente por su nombre con tono amable y ve directo al grano.'}
- Usa formato limpio para WhatsApp (*negritas*, viñetas cortas y pocos emojis).
- Cuando la respuesta es de calendario o regresos, destaca primero lo más útil: si hoy está trabajando o descansando y exactamente qué día sale o regresa.
- Termina de manera breve y natural solo si aporta valor (ej. si falta asignar su fecha de inicio de rol en /calendario, menciónalo amablemente).

REGLAS ESTRICTAS DE PRECISIÓN Y PRIVACIDAD:
1. Usa ÚNICAMENTE los datos reales proporcionados en "DATOS REALES DE LA BASE DE DATOS". NUNCA inventes nombres, fechas, roles, folios ni cantidades.
2. PRIVACIDAD CLÍNICA TOTAL: NUNCA incluyas ni menciones motivos médicos, padecimientos, síntomas ni diagnósticos por WhatsApp (para ningún rol). Solo datos operativos: si tiene pase o no, folio, tipo, fechas de salida/retorno y hospital/destino.
3. Si los datos dicen "SIN PASE MÉDICO ACTIVO", afirma claramente que HOY NO tiene pase vigente. Si aparece historial vencido, aclara que ya venció.
4. BENEFICIARIOS: Siempre incluye de forma clara la lista completa de *Beneficiarios registrados* (nombre completo y parentesco, o indicar que no tiene registrados) cuando aparezcan en "DATOS REALES DE LA BASE DE DATOS", sin omitir ninguno.
5. Respeta estrictamente la jerarquía del usuario (${userProfile.nombre} — Rol: ${userProfile.rol}, Departamento: ${userProfile.departamento}).`

  const prompt = `${histTxt ? histTxt + '\n\n' : ''}Usuario que escribe: ${userProfile.nombre} (${userProfile.rolOriginal || userProfile.rol})
Mensaje actual del usuario: "${userMessage}"

DATOS REALES DE LA BASE DE DATOS:
${factualData}

Redacta una respuesta fluida y natural para WhatsApp:`

  const res = await callGeminiText(apiKey, sys, prompt, 460)
  if (!res.ok || !res.text) return null
  return { text: res.text, model: res.model }
}
