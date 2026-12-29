import fs from 'fs'
import http from 'http'
import path from 'path'
import { fileURLToPath } from 'url'
import dotenv from 'dotenv'
import pino from 'pino'
import QRCode from 'qrcode'
import qrcodeTerminal from 'qrcode-terminal'
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys'
import { createClient } from '@supabase/supabase-js'
import {
  cleanPhoneDigits,
  loadContactsConfig,
  processMedicalMessage,
  saveContactsConfig,
} from './motor_medico.mjs'
import { processBacitaTransporteLocal } from './motor_bacita_transporte.mjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT_ENV = path.resolve(__dirname, '..', '.env.local')
const CONFIG_PATH = path.join(__dirname, 'contactos_autorizados.json')
const AUTH_DIR = path.join(__dirname, 'sesion_whatsapp')
const QR_PNG_PATH = path.join(__dirname, 'qr_actual.png')
const PORT = Number(process.env.PORT || 3099)
const BACITA_API_URL = process.env.BACITA_API_URL || ''

dotenv.config({ path: ROOT_ENV })
dotenv.config()

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('❌ No se encontraron NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

const state = {
  status: 'INICIANDO',
  qrDataUrl: '',
  connectedPhone: '',
  connectedName: '',
  lastError: '',
  logs: [],
}

function addLog(tipo, de, texto, respuesta = '') {
  state.logs.unshift({
    hora: new Date().toLocaleTimeString('es-MX'),
    tipo,
    de,
    texto,
    respuesta,
  })
  if (state.logs.length > 40) state.logs.length = 40
}

let sock = null
let reconnectTimer = null
let isConnecting = false

function scheduleReconnect(delayMs = 8000, reason = '') {
  clearTimeout(reconnectTimer)
  reconnectTimer = setTimeout(() => {
    startWhatsAppSocket()
  }, delayMs)
  if (reason) {
    console.log(`🔄 Reconexión automática programada en ${Math.round(delayMs / 1000)}s (${reason})`)
  }
}

async function startWhatsAppSocket() {
  if (isConnecting) return
  isConnecting = true
  try {
    state.status = 'CONECTANDO_WHATSAPP'
    state.lastError = ''
    const { state: authState, saveCreds } = await useMultiFileAuthState(AUTH_DIR)

    // Si el internet acaba de volver o falla consultar la última versión, usar versión estable de respaldo
    let version = [2, 3000, 1020608496]
    try {
      const latest = await fetchLatestBaileysVersion()
      if (latest?.version) version = latest.version
    } catch {
      console.log('⚠️ Usando versión estable local de WhatsApp mientras estabiliza internet...')
    }

    sock = makeWASocket({
      version,
      auth: authState,
      logger: pino({ level: 'silent' }),
      browser: ['Plataforma Medica Bacis', 'Chrome', '1.0.0'],
      syncFullHistory: false,
      connectTimeoutMs: 30000,
      keepAliveIntervalMs: 25000,
    })

    sock.ev.on('creds.update', saveCreds)

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update

      if (qr) {
        state.status = 'ESPERANDO_QR'
        state.qrDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 })
        await QRCode.toFile(QR_PNG_PATH, qr, { width: 420, margin: 2 })
        console.log('\n📱 ESCANEA ESTE CÓDIGO QR CON TU CELULAR 2 (WhatsApp -> Dispositivos vinculados):\n')
        qrcodeTerminal.generate(qr, { small: true })
        console.log(`\n🌐 También puedes escanearlo en grande abriendo: http://localhost:${PORT}\n`)
        addLog('QR', 'SISTEMA', 'Nuevo código QR generado (escanea con tu Celular 2)')
      }

      if (connection === 'open') {
        isConnecting = false
        state.status = 'CONECTADO'
        state.qrDataUrl = ''
        state.connectedPhone = cleanPhoneDigits(sock?.user?.id || '')
        state.connectedName = sock?.user?.name || 'WhatsApp Bacís Piloto'
        console.log(`\n✅ ¡WHATSAPP CONECTADO EXITOSAMENTE! Línea activa: +${state.connectedPhone} (${state.connectedName})`)
        addLog('SISTEMA', `+${state.connectedPhone}`, '¡Bot conectado y listo para responder consultas médicas!')
      }

      if (connection === 'close') {
        isConnecting = false
        const statusCode = lastDisconnect?.error?.output?.statusCode
        const shouldReconnect = statusCode !== DisconnectReason.loggedOut
        state.status = shouldReconnect ? 'RECONECTANDO' : 'DESCONECTADO_SESION_CERRADA'
        state.lastError = lastDisconnect?.error?.message || `Código ${statusCode || 'sin internet'}`
        addLog('AVISO', 'SISTEMA', `Conexión caída (${state.lastError}). ${shouldReconnect ? 'Reintentando automáticamente...' : 'Escanea QR nuevamente.'}`)

        if (shouldReconnect) {
          scheduleReconnect(6000, state.lastError)
        }
      }
    })

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return
      for (const msg of messages) {
        try {
          if (!msg.message || msg.key.fromMe) continue
          const remoteJid = msg.key.remoteJid || ''
          // Ignorar grupos y estados (solo chats 1 a 1 privados)
          if (!remoteJid || remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast') continue

          const text =
            msg.message.conversation ||
            msg.message.extendedTextMessage?.text ||
            msg.message.imageMessage?.caption ||
            ''

          if (!text.trim()) continue

          const senderPhone = cleanPhoneDigits(msg.key.remoteJidAlt || remoteJid)
          console.log(`📩 [${senderPhone}] -> ${text}`)

          // 1. Motor nativo de Bacita Transporte (funciona directo en Render sin depender de BACITA_API_URL)
          let result = null
          try {
            const bRes = await processBacitaTransporteLocal(supabase, senderPhone, text, CONFIG_PATH)
            if (bRes && bRes.handled && bRes.reply) {
              result = {
                ignored: false,
                reply: bRes.reply,
                userProfile: bRes.userProfile || { nombre: 'Bacita Viajes', rol: 'VIAJES', source: 'bacita_render' },
              }
            }
          } catch (e) {
            console.warn('⚠️ Error en motor_bacita_transporte local:', e?.message || e)
          }

          // 2. Si hay BACITA_API_URL externa y no se atendió arriba, consultar API unificada
          if (!result && BACITA_API_URL) {
            try {
              const r = await fetch(`${BACITA_API_URL.replace(/\/$/, '')}/api/whatsapp/simular`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone: senderPhone, text }),
              })
              if (r.ok) result = await r.json()
            } catch (e) {
              console.warn('⚠️ Fallback a motor médico local:', e?.message || e)
            }
          }

          // 3. Si es consulta médica clínica, continúa al motor médico existente
          if (!result) {
            result = await processMedicalMessage(supabase, senderPhone, text, CONFIG_PATH)
          }

          // Si el número no está registrado, guardar silencio total (NO contestar nada)
          if (result.ignored || !result.reply) {
            console.log(`🔇 [IGNORADO - SIN RESPUESTA] Número no registrado: +${senderPhone}`)
            addLog(
              'IGNORADO',
              `🔇 No registrado (+${senderPhone})`,
              text,
              '(Silencio total — no se envió respuesta porque este celular no está dado de alta en Usuarios ni en Contactos Autorizados)'
            )
            continue
          }

          await sock.sendMessage(remoteJid, { text: result.reply })

          console.log(`🤖 Respuesta enviada a ${result.userProfile.nombre} (${result.userProfile.rol} via ${result.userProfile.source})`)
          addLog(
            'WHATSAPP',
            `${result.userProfile.nombre} (+${senderPhone}) [${result.userProfile.rol}]`,
            text,
            result.reply
          )
        } catch (err) {
          console.error('Error procesando mensaje entrante:', err)
          addLog('ERROR', 'SISTEMA', err.message || 'Error al responder mensaje')
        }
      }
    })
  } catch (err) {
    isConnecting = false
    state.status = 'RECONECTANDO_SIN_INTERNET'
    state.lastError = err.message || String(err)
    console.error('⚠️ Sin internet o error conectando a WhatsApp (reintentando automáticamente en 8s):', err.message)
    addLog('AVISO', 'SISTEMA', `Sin internet (${state.lastError}) — reintentando automáticamente cada 8 segundos...`)
    scheduleReconnect(8000, 'esperando retorno de internet')
  }
}

// Guardián de reconexión: si el internet regresó después de un corte largo, fuerza reconexión
setInterval(() => {
  if (state.status !== 'CONECTADO' && state.status !== 'ESPERANDO_QR' && state.status !== 'DESCONECTADO_SESION_CERRADA' && !isConnecting) {
    startWhatsAppSocket()
  }
}, 20000)

// Cola anti-bloqueo de Bacita: procesa 1 mensaje pendiente de `viajes_whatsapp_outbox` cada 5.5s
let processingOutbox = false
setInterval(async () => {
  if (processingOutbox || state.status !== 'CONECTADO' || !sock) return
  processingOutbox = true
  try {
    const { data: pending } = await supabase
      .from('viajes_whatsapp_outbox')
      .select('*')
      .eq('estatus', 'Pendiente')
      .order('creado_el', { ascending: true })
      .limit(1)

    const job = pending?.[0]
    if (!job) return

    const digits = cleanPhoneDigits(job.telefono || '')
    if (digits.length < 10) {
      await supabase
        .from('viajes_whatsapp_outbox')
        .update({ estatus: 'Error', error_detalle: 'Teléfono inválido' })
        .eq('id_outbox', job.id_outbox)
      return
    }

    const jid = `${digits.startsWith('52') ? digits : '52' + digits}@s.whatsapp.net`
    await sock.sendMessage(jid, { text: job.mensaje })
    await supabase
      .from('viajes_whatsapp_outbox')
      .update({ estatus: 'Enviado', canal: 'render_qr', enviado_el: new Date().toISOString() })
      .eq('id_outbox', job.id_outbox)

    addLog('OUTBOX_BACITA', `${job.nombre_destino || digits} [${job.tipo_mensaje}]`, 'Envío automático', job.mensaje)
  } catch (err) {
    console.warn('⚠️ Error procesando cola Bacita outbox:', err?.message || err)
  } finally {
    processingOutbox = false
  }
}, 5500)

function renderPanelHtml() {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Piloto WhatsApp Médico — Grupo Minero Bacís</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #09090b; color: #f4f4f5; margin: 0; padding: 20px; }
    .wrap { max-width: 1120px; margin: 0 auto; display: grid; gap: 18px; }
    .card { background: #18181b; border: 1px solid #27272a; border-radius: 18px; padding: 20px; }
    .header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; border-bottom: 3px solid #f59e0b; }
    .badge { display: inline-block; padding: 6px 12px; border-radius: 999px; font-weight: 800; font-size: 12px; }
    .ok { background: #064e3b; color: #6ee7b7; }
    .warn { background: #78350f; color: #fde68a; }
    .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(330px, 1fr)); gap: 18px; }
    h1, h2, h3 { margin: 0 0 8px 0; }
    input, select, button { border-radius: 10px; border: 1px solid #3f3f46; padding: 10px 12px; font-size: 13px; }
    input, select { background: #09090b; color: #fff; width: 100%; box-sizing: border-box; }
    button { background: #f59e0b; color: #09090b; font-weight: 800; cursor: pointer; border: none; }
    button:hover { background: #fbbf24; }
    button.sec { background: #27272a; color: #f4f4f5; }
    .qr-box { background: #fff; border-radius: 16px; padding: 14px; display: inline-block; text-align: center; }
    .log-item { background: #09090b; border: 1px solid #27272a; border-radius: 12px; padding: 12px; margin-bottom: 10px; font-size: 13px; }
    .reply { background: #052e16; border: 1px solid #166534; color: #dcfce7; padding: 10px; border-radius: 10px; white-space: pre-wrap; margin-top: 8px; font-size: 12px; }
    .contact-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; background: #09090b; border: 1px solid #27272a; padding: 10px 12px; border-radius: 10px; margin-bottom: 8px; font-size: 13px; }
    .muted { color: #a1a1aa; font-size: 12px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card header">
      <div>
        <div style="color:#fbbf24;font-size:11px;font-weight:800;letter-spacing:1px;">GRUPO MINERO BACÍS • PILOTO WHATSAPP (PURO WI-FI)</div>
        <h1>🏥 Plataforma Integral Médica por WhatsApp</h1>
        <div class="muted">Vincula tu <b>Celular 2</b> escaneando el QR y pregunta desde tu <b>Celular 1</b> (sin señal telefónica).</div>
      </div>
      <div id="statusBadge" class="badge warn">Cargando estado...</div>
    </div>

    <div class="grid2">
      <!-- PANEL QR -->
      <div class="card">
        <h2>1. Vincular Celular 2 (Bot WhatsApp)</h2>
        <p class="muted">En tu <b>Celular 2</b> abre WhatsApp &rarr; <b>⋮ Menú &rarr; Dispositivos vinculados &rarr; Vincular un dispositivo</b> y escanea:</p>
        <div id="qrArea" style="text-align:center; padding: 14px 0;">Cargando QR...</div>
      </div>

      <!-- SIMULADOR DIRECTO -->
      <div class="card">
        <h2>2. Probar Pregunta Médica Aquí Mismo</h2>
        <p class="muted">Prueba preguntas reales contra tu base de datos de Supabase (ej: <i>"donde esta jose zacarias arana"</i>, <i>"quien tiene pase hoy"</i>, <i>"stock bajo"</i>):</p>
        <div style="display:grid; gap:10px; margin-top:10px;">
          <input id="simPhone" placeholder="Teléfono de prueba (ej. 5216180000000 o el del Ing. Alberto)" value="5216180000000" />
          <input id="simText" placeholder="Escribe la pregunta..." value="donde esta jose zacarias arana" />
          <button onclick="runSim()">Enviar Pregunta de Prueba</button>
          <div id="simResult" class="reply" style="display:none;"></div>
        </div>
      </div>
    </div>

    <!-- IA GEMINI NATURAL + USUARIOS DE APP WEB -->
    <div class="grid2">
      <div class="card">
        <h2>🤖 Inteligencia Artificial (Gemini)</h2>
        <p class="muted">Hace que el bot entienda preguntas habladas como <i>"oye que onda con arana si salio a durango?"</i> y conteste natural usando <b>solo datos reales de tu Supabase</b>.</p>
        <div style="display:grid; gap:10px; margin-top:10px;">
          <label style="display:flex; align-items:center; gap:8px; font-size:13px; cursor:pointer;">
            <input type="checkbox" id="geminiToggle" style="width:auto;" onchange="toggleGemini()" />
            <span><b>Activar Respuestas Naturales con IA Gemini</b></span>
          </label>
          <div id="geminiStatus" class="muted">Verificando clave Gemini...</div>
          <div style="display:flex; gap:8px;">
            <input id="customGeminiKey" type="password" placeholder="Pegar otra GEMINI API KEY (opcional)..." />
            <button onclick="saveGeminiKey()">Guardar Key</button>
          </div>
        </div>
      </div>

      <div class="card">
        <h2>☁️ Celulares Autorizados en tu App Web (Supabase)</h2>
        <p class="muted">Estos teléfonos vienen en vivo de tu pantalla <b>Usuarios</b> (<code>perfiles</code>). Si quitas un número allá y no está en la lista local, el bot guarda silencio.</p>
        <div id="supabaseUsersList" style="margin-top:10px;">Cargando...</div>
      </div>
    </div>

    <!-- DIRECTORIO DE PERMISOS Y JERARQUÍAS LOCALES -->
    <div class="card">
      <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px; margin-bottom:12px;">
        <div>
          <h2>3. Contactos Extra Locales (Solo este panel)</h2>
          <div class="muted">Úsalo solo para pruebas rápidas. Si un celular está aquí, el bot le contestará aunque lo quites de la página web.</div>
        </div>
        <label style="display:flex; align-items:center; gap:8px; font-size:13px; cursor:pointer;">
          <input type="checkbox" id="openModeToggle" style="width:auto;" onchange="toggleOpenMode()" />
          <span><b>Modo Prueba Abierta</b> (contesta a cualquier celular que te escriba)</span>
        </label>
      </div>

      <div id="contactsList"></div>

      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap:8px; margin-top:12px; padding-top:12px; border-top:1px solid #27272a;">
        <input id="newName" placeholder="Nombre (ej. Ing. Alberto)" />
        <input id="newPhone" placeholder="Celular 10 dígitos (ej. 6181234567)" />
        <select id="newRole">
          <option value="ADMIN_MEDICO">Médico / RH (Acceso Total Clínica)</option>
          <option value="JEFE_DEPARTAMENTO">Jefe de Departamento (Solo su área)</option>
          <option value="TRABAJADOR">Trabajador (Solo sus datos)</option>
        </select>
        <input id="newDept" placeholder="Departamento (ej. MINA o TODOS)" value="MINA" />
        <button onclick="addContact()">+ Agregar Celular</button>
      </div>
    </div>

    <!-- REGISTRO EN VIVO -->
    <div class="card">
      <h2>4. Conversaciones en Vivo</h2>
      <div id="logsArea" class="muted">Esperando mensajes...</div>
    </div>
  </div>

  <script>
    async function refreshState() {
      const res = await fetch('/api/status');
      const data = await res.json();
      const badge = document.getElementById('statusBadge');
      if (data.status === 'CONECTADO') {
        badge.className = 'badge ok';
        badge.textContent = '✅ CONECTADO (+' + data.connectedPhone + ')';
        document.getElementById('qrArea').innerHTML =
          '<div style="padding:24px;background:#052e16;border:1px solid #166534;border-radius:14px;color:#bbf7d0;">' +
          '<h3>✅ ¡Celular 2 Vinculado!</h3>' +
          '<p>Línea bot activa: <b>+' + data.connectedPhone + '</b><br/>Ahora mándale un WhatsApp desde tu <b>Celular 1</b> diciendo <i>"Hola"</i> o <i>"donde esta jose zacarias arana"</i>.</p>' +
          '</div>';
      } else if (data.qrDataUrl) {
        badge.className = 'badge warn';
        badge.textContent = '📱 ESPERANDO ESCANEO QR';
        document.getElementById('qrArea').innerHTML =
          '<div class="qr-box"><img src="' + data.qrDataUrl + '" width="260" height="260" /></div>';
      } else {
        badge.className = 'badge warn';
        badge.textContent = '⏳ ' + data.status;
        document.getElementById('qrArea').innerHTML = '<div class="muted">' + (data.lastError || 'Conectando con WhatsApp por Wi-Fi...') + '</div>';
      }

      document.getElementById('openModeToggle').checked = Boolean(data.config?.modo_prueba_abierta);
      document.getElementById('geminiToggle').checked = data.config?.usar_ia_gemini !== false;
      document.getElementById('geminiStatus').innerHTML = data.hasGeminiKey
        ? '<span style="color:#6ee7b7;font-weight:700;">✅ Clave de Gemini lista y conectada</span>'
        : '<span style="color:#fca5a5;font-weight:700;">⚠️ Sin clave Gemini configurada (usando buscador Nivel 1)</span>';

      const sbUsers = data.supabaseUsers || [];
      document.getElementById('supabaseUsersList').innerHTML = sbUsers.map((u) =>
        '<div class="contact-row"><div><b>' + (u.nombre_completo || 'Usuario') + '</b> — <code>' + u.telefono_consultorio + '</code><br/><span class="muted">Rol Web: <b>' + (u.rol || 'Usuario') + '</b></span></div><span class="badge ok">En Vivo</span></div>'
      ).join('') || '<div class="muted">Ningún usuario tiene celular guardado en la pantalla Usuarios aún.</div>';

      const list = data.config?.contactos || [];
      document.getElementById('contactsList').innerHTML = list.map((c, idx) =>
        '<div class="contact-row"><div><b>' + c.nombre + '</b> — <code>' + c.telefono + '</code><br/><span class="muted">Jerarquía: <b>' + c.rol + '</b> | Depto: <b>' + c.departamento + '</b></span></div>' +
        '<button class="sec" onclick="delContact(' + idx + ')">Quitar</button></div>'
      ).join('') || '<div class="muted">Sin contactos extra locales (controlado 100% desde la pantalla Usuarios).</div>';

      document.getElementById('logsArea').innerHTML = (data.logs || []).map((l) =>
        '<div class="log-item"><div><b>[' + l.hora + '] ' + l.de + '</b></div><div>💬 ' + l.texto + '</div>' +
        (l.respuesta ? '<div class="reply">' + l.respuesta + '</div>' : '') + '</div>'
      ).join('') || '<div class="muted">Aún no llegan mensajes.</div>';
    }

    async function runSim() {
      const phone = document.getElementById('simPhone').value;
      const text = document.getElementById('simText').value;
      const res = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, text })
      });
      const data = await res.json();
      const box = document.getElementById('simResult');
      box.style.display = 'block';
      box.textContent = data.ignored || !data.reply
        ? '[🔇 SILENCIO TOTAL — Número no registrado (' + data.userProfile.telefono + '). El bot NO enviaría ninguna respuesta.]'
        : '[Detectado: ' + data.userProfile.nombre + ' | ' + data.userProfile.rol + ' (' + data.userProfile.source + ')]\\n\\n' + data.reply;
      refreshState();
    }

    async function toggleOpenMode() {
      const val = document.getElementById('openModeToggle').checked;
      await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_open', value: val })
      });
      refreshState();
    }

    async function toggleGemini() {
      const val = document.getElementById('geminiToggle').checked;
      await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_gemini', value: val })
      });
      refreshState();
    }

    async function saveGeminiKey() {
      const val = document.getElementById('customGeminiKey').value.trim();
      await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_gemini_key', value: val })
      });
      document.getElementById('customGeminiKey').value = '';
      alert('✅ Clave de Gemini guardada.');
      refreshState();
    }

    async function addContact() {
      const nombre = document.getElementById('newName').value.trim();
      const telefono = document.getElementById('newPhone').value.trim();
      const rol = document.getElementById('newRole').value;
      const departamento = document.getElementById('newDept').value.trim() || 'TODOS';
      if (!nombre || !telefono) return alert('Escribe nombre y teléfono');
      await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add', contact: { nombre, telefono, rol, departamento, activo: true } })
      });
      document.getElementById('newName').value = '';
      document.getElementById('newPhone').value = '';
      refreshState();
    }

    async function delContact(index) {
      await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', index })
      });
      refreshState();
    }

    refreshState();
    setInterval(refreshState, 3000);
  </script>
</body>
</html>`
}

const server = http.createServer(async (req, res) => {
  // Permitir conexión CORS desde la App Web (Vercel o localhost:3000)
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  try {
    if (req.method === 'GET' && req.url === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ ok: true, status: state.status, phone: state.connectedPhone || null }))
      return
    }

    if (req.method === 'GET' && req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(renderPanelHtml())
      return
    }

    if (req.method === 'GET' && req.url === '/api/status') {
      const config = loadContactsConfig(CONFIG_PATH)
      const { data: sbUsers } = await supabase
        .from('perfiles')
        .select('id, nombre_completo, rol, telefono_consultorio')
        .not('telefono_consultorio', 'is', null)
        .order('nombre_completo')
      const safeConfig = { ...config, gemini_api_key_custom: config.gemini_api_key_custom ? '***configurada***' : '' }
      const hasGeminiKey = Boolean((config.gemini_api_key_custom || process.env.GEMINI_API_KEY || '').trim())
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ ...state, config: safeConfig, hasGeminiKey, supabaseUsers: sbUsers || [] }))
      return
    }

    if (req.method === 'POST' && req.url === '/api/simulate') {
      let body = ''
      req.on('data', (chunk) => (body += chunk))
      req.on('end', async () => {
        const { phone, text } = JSON.parse(body || '{}')
        const result = await processMedicalMessage(supabase, phone || '5216180000000', text || 'hola', CONFIG_PATH)
        addLog('PRUEBA_WEB', `${result.userProfile.nombre} [${result.userProfile.rol}]`, text, result.reply)
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify(result))
      })
      return
    }

    if (req.method === 'POST' && req.url === '/api/config') {
      let body = ''
      req.on('data', (chunk) => (body += chunk))
      req.on('end', () => {
        const payload = JSON.parse(body || '{}')
        const cfg = loadContactsConfig(CONFIG_PATH)
        if (payload.action === 'toggle_open') {
          cfg.modo_prueba_abierta = Boolean(payload.value)
        } else if (payload.action === 'toggle_gemini') {
          cfg.usar_ia_gemini = Boolean(payload.value)
        } else if (payload.action === 'set_gemini_key') {
          cfg.gemini_api_key_custom = String(payload.value || '').trim()
        } else if (payload.action === 'add' && payload.contact) {
          cfg.contactos = cfg.contactos || []
          cfg.contactos.push(payload.contact)
        } else if (payload.action === 'delete' && typeof payload.index === 'number') {
          cfg.contactos = (cfg.contactos || []).filter((_, i) => i !== payload.index)
        }
        saveContactsConfig(CONFIG_PATH, cfg)
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true, config: cfg }))
      })
      return
    }

    res.writeHead(404)
    res.end('Not found')
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: err.message }))
  }
})

server.listen(PORT, () => {
  console.log(`\n🚀 Panel Piloto WhatsApp Bacís corriendo en: http://localhost:${PORT}`)
  console.log('📡 Iniciando conexión con WhatsApp por Wi-Fi...\n')
  startWhatsAppSocket()
})
