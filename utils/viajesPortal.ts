export type MuroTipo = 'Autobús' | 'Avioneta' | 'Camioneta'

export type TemaChatId =
  | 'bacis-oscuro'
  | 'mineria-roja'
  | 'cielo-avioneta'
  | 'claro-ejecutivo'

export type TipoAccesoViaje = 'Camion' | 'Camioneta' | 'Avioneta'

export interface ViajeUsuarioPublico {
  id_usuario: string
  nombre_completo: string
  departamento: string
  telefono: string
  email?: string | null
  tipo_acceso: TipoAccesoViaje
  estatus: 'Pendiente' | 'Activo' | 'Suspendido'
  tema_chat: TemaChatId
  genero?: string | null
  notas_asiento?: string | null
  creado_el?: string
}

export interface TemaChatConfig {
  id: TemaChatId
  nombre: string
  descripcion: string
  swatch: string
  pageBg: string
  headerBg: string
  panelBg: string
  cardBg: string
  inputBg: string
  border: string
  text: string
  muted: string
  accentBg: string
  accentText: string
  bubbleOwn: string
  bubbleOther: string
  bubbleAdmin: string
  isLight?: boolean
}

export const TEMAS_CHAT: Record<TemaChatId, TemaChatConfig> = {
  'bacis-oscuro': {
    id: 'bacis-oscuro',
    nombre: 'Bacis Oscuro',
    descripcion: 'Azul petróleo y rojo seguridad',
    swatch: 'from-slate-900 via-blue-950 to-red-700',
    pageBg: 'bg-[#070b14]',
    headerBg: 'bg-[#0b1220]/90',
    panelBg: 'bg-[#0d1526]/90',
    cardBg: 'bg-[#111c32]/90',
    inputBg: 'bg-[#080e1a]',
    border: 'border-slate-800',
    text: 'text-slate-100',
    muted: 'text-slate-400',
    accentBg: 'bg-red-600 hover:bg-red-500 text-white',
    accentText: 'text-blue-300',
    bubbleOwn: 'bg-blue-600 text-white',
    bubbleOther: 'bg-slate-800 text-slate-100',
    bubbleAdmin: 'bg-red-950/90 border border-red-500/40 text-red-50',
  },
  'mineria-roja': {
    id: 'mineria-roja',
    nombre: 'Minería Roja',
    descripcion: 'Inspirado en el chaleco Bacis',
    swatch: 'from-zinc-950 via-red-950 to-amber-600',
    pageBg: 'bg-[#120708]',
    headerBg: 'bg-[#1b0b0d]/95',
    panelBg: 'bg-[#1f0d10]/90',
    cardBg: 'bg-[#2a1216]/90',
    inputBg: 'bg-[#140709]',
    border: 'border-red-950',
    text: 'text-rose-50',
    muted: 'text-rose-200/70',
    accentBg: 'bg-amber-500 hover:bg-amber-400 text-zinc-950',
    accentText: 'text-amber-300',
    bubbleOwn: 'bg-red-600 text-white',
    bubbleOther: 'bg-zinc-900 text-zinc-100 border border-red-950',
    bubbleAdmin: 'bg-amber-950/90 border border-amber-500/40 text-amber-50',
  },
  'cielo-avioneta': {
    id: 'cielo-avioneta',
    nombre: 'Cielo Avioneta',
    descripcion: 'Tonos azul ruta aérea',
    swatch: 'from-slate-950 via-sky-900 to-cyan-500',
    pageBg: 'bg-[#06131f]',
    headerBg: 'bg-[#091d30]/95',
    panelBg: 'bg-[#0c243a]/90',
    cardBg: 'bg-[#102d48]/90',
    inputBg: 'bg-[#071726]',
    border: 'border-sky-900/70',
    text: 'text-sky-50',
    muted: 'text-sky-200/70',
    accentBg: 'bg-cyan-500 hover:bg-cyan-400 text-slate-950',
    accentText: 'text-cyan-300',
    bubbleOwn: 'bg-sky-600 text-white',
    bubbleOther: 'bg-slate-900/90 text-sky-50 border border-sky-900/60',
    bubbleAdmin: 'bg-cyan-950/90 border border-cyan-400/40 text-cyan-50',
  },
  'claro-ejecutivo': {
    id: 'claro-ejecutivo',
    nombre: 'Claro Ejecutivo',
    descripcion: 'Limpio de alto contraste',
    swatch: 'from-white via-slate-100 to-blue-600',
    pageBg: 'bg-slate-100',
    headerBg: 'bg-white/95',
    panelBg: 'bg-white',
    cardBg: 'bg-slate-50',
    inputBg: 'bg-white',
    border: 'border-slate-200',
    text: 'text-slate-900',
    muted: 'text-slate-500',
    accentBg: 'bg-red-600 hover:bg-red-700 text-white',
    accentText: 'text-blue-700',
    bubbleOwn: 'bg-blue-700 text-white',
    bubbleOther: 'bg-slate-200 text-slate-900',
    bubbleAdmin: 'bg-red-50 border border-red-300 text-red-950',
    isLight: true,
  },
}

export function normalizePhone(phone: string): string {
  return String(phone || '').replace(/\D/g, '')
}

export function toWhatsAppMxPhone(phone: string): string {
  const digits = normalizePhone(phone)
  if (!digits) return ''
  if (digits.startsWith('52') && digits.length >= 12) return digits
  return `52${digits}`
}

export function formatFechaCorta(fecha?: string | null): string {
  if (!fecha) return 'Por definir'
  const clean = fecha.includes('T') ? fecha.split('T')[0] : fecha
  const parts = clean.split('-')
  if (parts.length !== 3) return clean
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

export function formatHoraCorta(hora?: string | null): string {
  if (!hora) return '--:--'
  return String(hora).slice(0, 5)
}

export function buildWhatsAppUrl(phone: string, text: string): string {
  const waPhone = toWhatsAppMxPhone(phone)
  return `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(text)}`
}

export function buildActivationWhatsAppMessage(opts: {
  nombre: string
  tipoAcceso: TipoAccesoViaje
  portalUrl: string
}): string {
  const accesoLabel =
    opts.tipoAcceso === 'Avioneta'
      ? 'Avioneta, Autobús y Camioneta'
      : opts.tipoAcceso === 'Camioneta'
      ? 'Camioneta y Autobús'
      : 'Autobús y Camioneta'
  return [
    `Hola ${opts.nombre} 👋`,
    `Tu perfil del *Portal de Viajes Grupo Bacis* ya está *ACTIVO* ✅.`,
    ``,
    `• *Acceso autorizado:* ${accesoLabel}`,
    `• *Ingresa aquí:* ${opts.portalUrl}`,
    ``,
    `Entra con tu teléfono y la contraseña/PIN que registraste. ¡Bacita te espera para ayudarte con los próximos horarios!`,
  ].join('\n')
}

export function buildAvionetaInviteWhatsAppMessage(opts: {
  nombre: string
  ruta: string
  fecha: string
  hora: string
  nota?: string
  portalUrl: string
}): string {
  return [
    `Hola ${opts.nombre} ✈️`,
    `Se liberó un lugar en *AVIONETA* (Grupo Bacis) y te estamos invitando por única ocasión:`,
    ``,
    `• *Ruta:* ${opts.ruta}`,
    `• *Fecha:* ${formatFechaCorta(opts.fecha)}`,
    `• *Hora:* ${formatHoraCorta(opts.hora)}`,
    opts.nota ? `• *Nota:* ${opts.nota}` : null,
    ``,
    `Por favor confirma *SÍ tomo el lugar* o *NO puedo* en tu chat privado del portal:`,
    opts.portalUrl,
  ]
    .filter(Boolean)
    .join('\n')
}

export function buildTripChatWhatsAppMessage(opts: {
  ruta: string
  tipoVehiculo: string
  fecha: string
  hora: string
  portalUrl: string
}): string {
  return [
    `🚌 *Aviso de Viaje — Grupo Bacis*`,
    `Ya se abrió el chat temporal y reservaciones para:`,
    `• *Unidad:* ${opts.tipoVehiculo}`,
    `• *Ruta:* ${opts.ruta}`,
    `• *Fecha:* ${formatFechaCorta(opts.fecha)} | *Hora:* ${formatHoraCorta(opts.hora)}`,
    ``,
    `Consulta disponibilidad, comentarios y tu boleto digital aquí:`,
    opts.portalUrl,
  ].join('\n')
}

export function muroFromVehiculo(tipoVehiculo?: string | null): MuroTipo {
  const t = String(tipoVehiculo || '').toLowerCase()
  if (t.includes('avion')) return 'Avioneta'
  if (t.includes('camionet') || t.includes('van') || t.includes('pickup')) return 'Camioneta'
  return 'Autobús'
}
