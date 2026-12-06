import { supabase } from '@/utils/supabase/client'
import { jsPDF } from 'jspdf'

export const META_PREFIX = '__META_V1__:'

export function isUUID(val?: string | null): boolean {
  if (!val) return false
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim())
}

export interface EventoRutaCamioneta {
  fecha: string
  autor: string
  tipo: 'SALIDA_CREADA' | 'DIESEL_AUTORIZADO' | 'CHOFER_SALIDA' | 'CHOFER_CARGA_DIESEL' | 'CHOFER_LLEGADA' | 'QUE_SHOW'
  mensaje: string
}

export interface SalidaCamionetaMeta {
  version: 1
  camion_eco: string
  camion_placas?: string
  departamento_id?: string
  departamento_nombre: string
  chofer_nombre: string
  chofer_id_raw?: string
  origen: string
  destino: string
  motivo: string
  requiere_diesel: boolean
  diesel_tipo: 'Diésel' | 'Gasolina Magna' | 'Gasolina Premium'
  diesel_litros: string
  diesel_estacion: string
  diesel_autorizado: boolean
  diesel_folio?: string
  diesel_autorizado_por?: string
  diesel_fecha_autorizacion?: string
  firma_diesel_base64?: string
  aviso_rh_unidad: boolean
  aviso_durango: boolean
  firmante_unidad_nombre?: string
  firma_unidad_base64?: string
  firma_chofer_base64?: string
  estado_ruta: 'Autorizado / Por Salir' | 'En Camino' | 'Cargando Combustible' | 'En Destino'
  hora_salida_confirmada?: string
  hora_llegada_confirmada?: string
  ultimo_show_chofer?: string
  ultimo_show_hora?: string
  eventos: EventoRutaCamioneta[]
}

export interface FirmaDeptoItem {
  id_firma?: string
  id_departamento?: string | null
  departamento_nombre: string
  firma_base64: string
  fecha_firma?: string | null
}

export interface PasajeroSalidaItem {
  id_pasajero?: string
  id_empleado?: string | null
  nombre: string
  id_departamento?: string | null
  departamento: string
}

export interface SalidaCamionetaCompleta {
  id_acceso: string
  tipo_movimiento: 'Entrada' | 'Salida'
  id_camion?: string | null
  id_chofer?: string | null
  fecha_hora: string
  codigo_acceso: string
  estatus: 'Pendiente' | 'Aprobado' | 'Completado' | 'Cancelado'
  creado_el: string
  meta: SalidaCamionetaMeta
  metaFirmaId: string | null
  firmasExtras: FirmaDeptoItem[]
  pasajeros: PasajeroSalidaItem[]
}

export function encodeMeta(meta: SalidaCamionetaMeta): string {
  return `${META_PREFIX}${JSON.stringify(meta)}`
}

export function decodeMeta(raw?: string | null): SalidaCamionetaMeta | null {
  if (!raw || !raw.startsWith(META_PREFIX)) return null
  try {
    const parsed = JSON.parse(raw.slice(META_PREFIX.length))
    return parsed as SalidaCamionetaMeta
  } catch {
    return null
  }
}

export function generarCodigoCorto(prefijo: 'ENT' | 'SAL' | 'DSL'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let result = ''
  for (let i = 0; i < 5; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return `${prefijo}-${result}`
}

export async function fetchSalidasCamionetas(): Promise<SalidaCamionetaCompleta[]> {
  const [accRes, camRes, empRes, depRes, pasRes, firRes] = await Promise.all([
    supabase
      .from('logistica_accesos')
      .select('*')
      .order('creado_el', { ascending: false })
      .limit(60),
    supabase.from('logistica_camiones').select('id_camion, numero_economico, placas, activo'),
    supabase.from('empleados').select('id_empleado, nombre, apellido_paterno, apellido_materno'),
    supabase.from('cat_departamentos').select('id_departamento, departamento'),
    supabase.from('logistica_acceso_pasajeros').select('*'),
    supabase.from('logistica_acceso_firmas').select('*'),
  ])

  const accesos = accRes.data || []
  const camionesMap = new Map<string, any>((camRes.data || []).map((c: any) => [c.id_camion, c]))
  const empleadosMap = new Map<string, any>((empRes.data || []).map((e: any) => [e.id_empleado, e]))
  const deptosMap = new Map<string, any>((depRes.data || []).map((d: any) => [d.id_departamento, d]))
  const pasajerosAll = pasRes.data || []
  const firmasAll = firRes.data || []

  return accesos.map((acc: any) => {
    const cam = acc.id_camion ? camionesMap.get(acc.id_camion) : null
    const choferEmp = acc.id_chofer ? empleadosMap.get(acc.id_chofer) : null
    const choferDefaultName = choferEmp
      ? `${choferEmp.nombre || ''} ${choferEmp.apellido_paterno || ''}`.trim()
      : 'Chofer Asignado'

    const firmasDeEste = firmasAll.filter((f: any) => f.id_acceso === acc.id_acceso)
    let meta: SalidaCamionetaMeta | null = null
    let metaFirmaId: string | null = null
    const firmasExtras: FirmaDeptoItem[] = []

    for (const f of firmasDeEste) {
      const decoded = decodeMeta(f.firma_base64)
      if (decoded) {
        meta = decoded
        metaFirmaId = f.id_firma
      } else if (f.firma_base64) {
        const dep = f.id_departamento ? deptosMap.get(f.id_departamento) : null
        firmasExtras.push({
          id_firma: f.id_firma,
          id_departamento: f.id_departamento,
          departamento_nombre: dep?.departamento || 'Departamento',
          firma_base64: f.firma_base64,
          fecha_firma: f.fecha_firma,
        })
      }
    }

    const pasajerosDeEste: PasajeroSalidaItem[] = pasajerosAll
      .filter((p: any) => p.id_acceso === acc.id_acceso)
      .map((p: any) => {
        const emp = p.id_empleado ? empleadosMap.get(p.id_empleado) : null
        const dep = p.id_departamento ? deptosMap.get(p.id_departamento) : null
        return {
          id_pasajero: p.id_pasajero,
          id_empleado: p.id_empleado,
          nombre: emp ? `${emp.nombre || ''} ${emp.apellido_paterno || ''}`.trim() : 'Personal de Unidad',
          id_departamento: p.id_departamento,
          departamento: dep?.departamento || 'General',
        }
      })

    const defaultMeta: SalidaCamionetaMeta = {
      version: 1,
      camion_eco: cam?.numero_economico || 'Unidad Asignada',
      camion_placas: cam?.placas || '',
      departamento_nombre: pasajerosDeEste[0]?.departamento || 'Recursos Humanos',
      chofer_nombre: choferDefaultName,
      origen: acc.tipo_movimiento === 'Salida' ? 'Unidad Mina Bacis' : 'Durango',
      destino: acc.tipo_movimiento === 'Salida' ? 'Durango' : 'Unidad Mina Bacis',
      motivo: 'Traslado / Comisión',
      requiere_diesel: false,
      diesel_tipo: 'Diésel',
      diesel_litros: '',
      diesel_estacion: 'Estación Autorizada Durango',
      diesel_autorizado: false,
      aviso_rh_unidad: true,
      aviso_durango: true,
      estado_ruta: acc.estatus === 'Completado' ? 'En Destino' : 'Autorizado / Por Salir',
      eventos: [],
    }

    const resolvedMeta: SalidaCamionetaMeta = meta
      ? {
          ...defaultMeta,
          ...meta,
          eventos: Array.isArray(meta.eventos) ? meta.eventos : [],
        }
      : defaultMeta

    return {
      id_acceso: acc.id_acceso,
      tipo_movimiento: acc.tipo_movimiento || 'Salida',
      id_camion: acc.id_camion,
      id_chofer: acc.id_chofer,
      fecha_hora: acc.fecha_hora || acc.creado_el,
      codigo_acceso: acc.codigo_acceso || 'N/A',
      estatus: acc.estatus || 'Aprobado',
      creado_el: acc.creado_el,
      meta: resolvedMeta,
      metaFirmaId,
      firmasExtras,
      pasajeros: pasajerosDeEste,
    }
  })
}

export interface CrearSalidaParams {
  tipoMovimiento: 'Entrada' | 'Salida'
  idCamion?: string | null
  camionEco: string
  camionPlacas?: string
  idChofer?: string | null
  choferNombre: string
  departamentoId?: string | null
  departamentoNombre: string
  origen: string
  destino: string
  motivo: string
  pasajeros: {
    id_empleado?: string | null
    nombre: string
    id_departamento?: string | null
    departamento: string
  }[]
  firmasExtras: {
    id_departamento?: string | null
    departamento_nombre: string
    firma_base64: string
  }[]
  firmanteUnidadNombre: string
  firmaUnidadBase64?: string
  firmaChoferBase64?: string
  requiereDiesel: boolean
  dieselTipo: 'Diésel' | 'Gasolina Magna' | 'Gasolina Premium'
  dieselLitros: string
  dieselEstacion: string
  autorizarDieselAhora: boolean
  dieselAutorizadoPor?: string
  firmaDieselBase64?: string
  avisoRhUnidad: boolean
  avisoDurango: boolean
  publicarEnMuro?: boolean
  autorPerfilId?: string | null
}

export async function crearSalidaCamioneta(params: CrearSalidaParams): Promise<SalidaCamionetaCompleta> {
  const codigoAcceso = generarCodigoCorto(params.tipoMovimiento === 'Entrada' ? 'ENT' : 'SAL')
  const dieselFolio = params.requiereDiesel ? generarCodigoCorto('DSL') : undefined
  const nowIso = new Date().toISOString()

  const eventos: EventoRutaCamioneta[] = [
    {
      fecha: nowIso,
      autor: params.firmanteUnidadNombre || 'Unidad / RH',
      tipo: 'SALIDA_CREADA',
      mensaje: `Pase ${codigoAcceso} generado para ${params.camionEco} (${params.departamentoNombre}) rumbo a ${params.destino}.`,
    },
  ]

  if (params.requiereDiesel && params.autorizarDieselAhora) {
    eventos.push({
      fecha: nowIso,
      autor: params.dieselAutorizadoPor || 'Oficina Durango',
      tipo: 'DIESEL_AUTORIZADO',
      mensaje: `Vale de ${params.dieselTipo} (${params.dieselLitros || 'Tanque lleno'}) autorizado con folio ${dieselFolio}.`,
    })
  }

  const meta: SalidaCamionetaMeta = {
    version: 1,
    camion_eco: params.camionEco,
    camion_placas: params.camionPlacas || '',
    departamento_id: params.departamentoId || undefined,
    departamento_nombre: params.departamentoNombre || 'Recursos Humanos',
    chofer_nombre: params.choferNombre || 'Chofer Asignado',
    chofer_id_raw: params.idChofer || undefined,
    origen: params.origen || 'Unidad Mina Bacis',
    destino: params.destino || 'Durango',
    motivo: params.motivo || 'Comisión Oficial',
    requiere_diesel: params.requiereDiesel,
    diesel_tipo: params.dieselTipo,
    diesel_litros: params.dieselLitros || 'Tanque Lleno',
    diesel_estacion: params.dieselEstacion || 'Estación Autorizada Durango',
    diesel_autorizado: params.requiereDiesel ? params.autorizarDieselAhora : false,
    diesel_folio: dieselFolio,
    diesel_autorizado_por: params.autorizarDieselAhora ? (params.dieselAutorizadoPor || 'Autorizado en Unidad') : undefined,
    diesel_fecha_autorizacion: params.autorizarDieselAhora ? nowIso : undefined,
    firma_diesel_base64: params.autorizarDieselAhora ? params.firmaDieselBase64 : undefined,
    aviso_rh_unidad: params.avisoRhUnidad,
    aviso_durango: params.avisoDurango,
    firmante_unidad_nombre: params.firmanteUnidadNombre || 'Jefe de Área / RH',
    firma_unidad_base64: params.firmaUnidadBase64,
    firma_chofer_base64: params.firmaChoferBase64,
    estado_ruta: 'Autorizado / Por Salir',
    eventos,
  }

  const { data: accesoData, error: accErr } = await supabase
    .from('logistica_accesos')
    .insert([
      {
        tipo_movimiento: params.tipoMovimiento,
        id_camion: isUUID(params.idCamion) ? params.idCamion : null,
        id_chofer: isUUID(params.idChofer) ? params.idChofer : null,
        estatus: 'Aprobado',
        codigo_acceso: codigoAcceso,
      },
    ])
    .select()
    .single()

  if (accErr || !accesoData) {
    throw new Error(accErr?.message || 'No se pudo registrar el pase vehicular en Supabase')
  }

  const idAcceso = accesoData.id_acceso

  if (params.pasajeros.length > 0) {
    const pasPayload = params.pasajeros.map((p) => ({
      id_acceso: idAcceso,
      id_empleado: isUUID(p.id_empleado) ? p.id_empleado : null,
      id_departamento: isUUID(p.id_departamento) ? p.id_departamento : null,
    }))
    await supabase.from('logistica_acceso_pasajeros').insert(pasPayload)
  }

  const firmasPayload: any[] = [
    {
      id_acceso: idAcceso,
      id_departamento: null,
      firma_base64: encodeMeta(meta),
      fecha_firma: nowIso,
    },
  ]

  for (const fe of params.firmasExtras) {
    if (fe.firma_base64) {
      firmasPayload.push({
        id_acceso: idAcceso,
        id_departamento: isUUID(fe.id_departamento) ? fe.id_departamento : null,
        firma_base64: fe.firma_base64,
        fecha_firma: nowIso,
      })
    }
  }

  const { data: insertedFirmas } = await supabase
    .from('logistica_acceso_firmas')
    .insert(firmasPayload)
    .select()

  const metaRow = (insertedFirmas || []).find((f: any) => typeof f.firma_base64 === 'string' && f.firma_base64.startsWith(META_PREFIX))

  if (params.publicarEnMuro && isUUID(params.autorPerfilId)) {
    try {
      const dieselTexto = params.requiereDiesel
        ? ` | ⛽ ${params.dieselTipo}: ${params.dieselLitros || 'Tanque Lleno'} (${params.autorizarDieselAhora ? `Autorizado ${dieselFolio}` : `Pendiente Vo.Bo. Durango • ${dieselFolio}`})`
        : ''
      const contenido = `🛻 AVISO DE SALIDA VEHICULAR [${codigoAcceso}]: ${params.camionEco} (${params.departamentoNombre}) | Ruta: ${params.origen} ➔ ${params.destino} | Chofer: ${params.choferNombre}${dieselTexto}`
      await supabase.from('muro_alertas').insert({
        id_autor: params.autorPerfilId,
        id_departamento: isUUID(params.departamentoId) ? params.departamentoId : null,
        contenido,
        es_tarea: false,
        privacidad: 'publico',
      })
    } catch {
      // Best-effort wall notification
    }
  }

  return {
    id_acceso: idAcceso,
    tipo_movimiento: params.tipoMovimiento,
    id_camion: accesoData.id_camion,
    id_chofer: accesoData.id_chofer,
    fecha_hora: accesoData.fecha_hora || nowIso,
    codigo_acceso: codigoAcceso,
    estatus: 'Aprobado',
    creado_el: accesoData.creado_el || nowIso,
    meta,
    metaFirmaId: metaRow?.id_firma || null,
    firmasExtras: params.firmasExtras,
    pasajeros: params.pasajeros,
  }
}

export async function actualizarMetaSalida(
  idAcceso: string,
  metaFirmaId: string | null,
  nextMeta: SalidaCamionetaMeta,
  nuevoEstatusTabla?: 'Pendiente' | 'Aprobado' | 'Completado' | 'Cancelado'
): Promise<void> {
  const encoded = encodeMeta(nextMeta)
  const nowIso = new Date().toISOString()

  if (metaFirmaId) {
    const { error } = await supabase
      .from('logistica_acceso_firmas')
      .update({ firma_base64: encoded, fecha_firma: nowIso })
      .eq('id_firma', metaFirmaId)
    if (error) throw error
  } else {
    const { error } = await supabase
      .from('logistica_acceso_firmas')
      .insert([{ id_acceso: idAcceso, id_departamento: null, firma_base64: encoded, fecha_firma: nowIso }])
    if (error) throw error
  }

  if (nuevoEstatusTabla) {
    const { error: accErr } = await supabase
      .from('logistica_accesos')
      .update({ estatus: nuevoEstatusTabla })
      .eq('id_acceso', idAcceso)
    if (accErr) throw accErr
  }
}

export function generarPDFSalidaCamioneta(salida: SalidaCamionetaCompleta): void {
  const doc = new jsPDF()
  const { meta } = salida

  // Header Banner
  doc.setFillColor(24, 24, 27)
  doc.rect(0, 0, 210, 32, 'F')
  doc.setFillColor(245, 158, 11)
  doc.rect(0, 32, 210, 2, 'F')

  doc.setTextColor(255, 255, 255)
  doc.setFontSize(16)
  doc.text('MINAS DE BACIS S.A. DE C.V.', 15, 13)
  doc.setFontSize(10)
  doc.setTextColor(245, 158, 11)
  doc.text('PASE DE SALIDA VEHICULAR, AVISO Y AUTORIZACION DE DIESEL', 15, 21)
  doc.setFontSize(8)
  doc.setTextColor(161, 161, 170)
  doc.text(`Emitido: ${new Date(salida.creado_el).toLocaleString('es-MX')}`, 15, 28)

  // Security Code Box
  doc.setFillColor(39, 39, 42)
  doc.roundedRect(142, 6, 55, 21, 2, 2, 'F')
  doc.setTextColor(161, 161, 170)
  doc.setFontSize(7)
  doc.text('CODIGO DE CASETA', 169.5, 12, { align: 'center' })
  doc.setTextColor(251, 191, 36)
  doc.setFontSize(14)
  doc.text(salida.codigo_acceso, 169.5, 20, { align: 'center' })
  doc.setTextColor(212, 212, 216)
  doc.setFontSize(7)
  doc.text(`Estado: ${meta.estado_ruta}`, 169.5, 25, { align: 'center' })

  let y = 44

  // Vehicle & Route Info
  doc.setTextColor(24, 24, 27)
  doc.setFontSize(11)
  doc.text('1. DATOS DE UNIDAD, DEPARTAMENTO Y RUTA', 15, y)
  y += 4
  doc.setDrawColor(228, 228, 231)
  doc.line(15, y, 195, y)
  y += 7

  doc.setFontSize(9.5)
  doc.text(`Camioneta / Eco: ${meta.camion_eco} ${meta.camion_placas ? `(Placas: ${meta.camion_placas})` : ''}`, 15, y)
  doc.text(`Tipo: ${salida.tipo_movimiento}`, 140, y)
  y += 6
  doc.text(`Depto. Responsable: ${meta.departamento_nombre}`, 15, y)
  doc.text(`Chofer: ${meta.chofer_nombre}`, 110, y)
  y += 6
  doc.text(`Ruta: ${meta.origen}  -->  ${meta.destino}`, 15, y)
  y += 6
  doc.text(`Motivo: ${meta.motivo || 'Comision Oficial'}`, 15, y)
  y += 6
  doc.text(
    `Avisos enviados: [ ${meta.aviso_rh_unidad ? 'X' : ' '} ] RH Unidad (Salida)    [ ${meta.aviso_durango ? 'X' : ' '} ] Oficina Durango (Recepcion / Diesel)`,
    15,
    y
  )
  y += 10

  // Diesel Voucher Section
  doc.setFillColor(meta.diesel_autorizado ? 236 : 255, meta.diesel_autorizado ? 253 : 251, meta.diesel_autorizado ? 245 : 235)
  doc.setDrawColor(meta.diesel_autorizado ? 16 : 245, meta.diesel_autorizado ? 185 : 158, meta.diesel_autorizado ? 129 : 11)
  doc.roundedRect(15, y, 180, 26, 2, 2, 'FD')

  doc.setTextColor(24, 24, 27)
  doc.setFontSize(10.5)
  doc.text('2. AUTORIZACION DE COMBUSTIBLE / DIESEL (DURANGO)', 19, y + 7)
  doc.setFontSize(9)
  if (!meta.requiere_diesel) {
    doc.text('No se solicito carga de combustible para este movimiento.', 19, y + 15)
  } else {
    doc.text(`Folio Vale: ${meta.diesel_folio || 'N/A'}   |   Combustible: ${meta.diesel_tipo}   |   Cantidad: ${meta.diesel_litros}`, 19, y + 14)
    doc.text(
      `Estatus Durango: ${meta.diesel_autorizado ? `AUTORIZADO (${meta.diesel_autorizado_por || 'Durango'})` : 'PENDIENTE DE FIRMA EN DURANGO'}   |   Estacion: ${meta.diesel_estacion}`,
      19,
      y + 21
    )
  }
  y += 34

  // Driver Live Status
  doc.setFontSize(10.5)
  doc.setTextColor(24, 24, 27)
  doc.text('3. CONFIRMACION EN RUTA (APP CHOFERES)', 15, y)
  y += 4
  doc.setDrawColor(228, 228, 231)
  doc.line(15, y, 195, y)
  y += 7
  doc.setFontSize(9)
  doc.text(
    `Salida confirmada: ${meta.hora_salida_confirmada || 'Pendiente'}   |   Llegada confirmada: ${meta.hora_llegada_confirmada || 'En curso'}`,
    15,
    y
  )
  y += 6
  doc.text(`Reporte del chofer ("Que show"): ${meta.ultimo_show_chofer || 'Sin novedades reportadas aun'}`, 15, y)
  y += 10

  // Passengers
  doc.setFontSize(10.5)
  doc.text(`4. PASAJEROS / PERSONAL A BORDO (${salida.pasajeros.length})`, 15, y)
  y += 4
  doc.line(15, y, 195, y)
  y += 6
  doc.setFontSize(9)
  if (salida.pasajeros.length === 0) {
    doc.text('Viaja unicamente chofer / comision directa sin pasajeros adicionales.', 18, y)
    y += 8
  } else {
    salida.pasajeros.forEach((p, idx) => {
      if (y > 265) {
        doc.addPage()
        y = 20
      }
      doc.text(`${idx + 1}. ${p.nombre}  —  [${p.departamento}]`, 18, y)
      y += 5.5
    })
    y += 4
  }

  // Signatures Grid
  if (y > 215) {
    doc.addPage()
    y = 20
  }
  doc.setFontSize(10.5)
  doc.setTextColor(24, 24, 27)
  doc.text('5. FIRMAS DIGITALES DE AUTORIZACION', 15, y)
  y += 4
  doc.line(15, y, 195, y)
  y += 6

  const sigBoxes: { titulo: string; subtitulo: string; img?: string }[] = [
    {
      titulo: `Autoriza Unidad (${meta.departamento_nombre})`,
      subtitulo: meta.firmante_unidad_nombre || 'Jefe / RH Unidad',
      img: meta.firma_unidad_base64,
    },
    {
      titulo: 'Firma Chofer Operador',
      subtitulo: meta.chofer_nombre,
      img: meta.firma_chofer_base64,
    },
  ]

  if (meta.requiere_diesel) {
    sigBoxes.push({
      titulo: 'Vo.Bo. Diesel (Durango)',
      subtitulo: meta.diesel_autorizado ? meta.diesel_autorizado_por || 'Autorizado' : 'Pendiente de firma',
      img: meta.firma_diesel_base64,
    })
  }

  for (const extra of salida.firmasExtras) {
    sigBoxes.push({
      titulo: `Depto: ${extra.departamento_nombre}`,
      subtitulo: 'Autorizacion Pasajeros',
      img: extra.firma_base64,
    })
  }

  let col = 0
  for (const box of sigBoxes) {
    if (y > 245) {
      doc.addPage()
      y = 20
      col = 0
    }
    const x = col === 0 ? 15 : 110
    doc.setDrawColor(212, 212, 216)
    doc.setFillColor(250, 250, 250)
    doc.roundedRect(x, y, 85, 34, 2, 2, 'FD')

    doc.setFontSize(8)
    doc.setTextColor(39, 39, 42)
    doc.text(box.titulo.slice(0, 42), x + 42.5, y + 5.5, { align: 'center' })

    if (box.img && box.img.startsWith('data:image')) {
      try {
        doc.addImage(box.img, 'PNG', x + 15, y + 7, 55, 19)
      } catch {
        doc.setFontSize(7.5)
        doc.setTextColor(113, 113, 122)
        doc.text('(Firma registrada)', x + 42.5, y + 18, { align: 'center' })
      }
    } else {
      doc.setFontSize(7.5)
      doc.setTextColor(161, 161, 170)
      doc.text('Sin firma capturada', x + 42.5, y + 18, { align: 'center' })
    }

    doc.setFontSize(7)
    doc.setTextColor(82, 82, 91)
    doc.text(box.subtitulo.slice(0, 40), x + 42.5, y + 31, { align: 'center' })

    if (col === 0) {
      col = 1
    } else {
      col = 0
      y += 39
    }
  }

  doc.save(`Pase_Vehicular_${salida.codigo_acceso}.pdf`)
}

export function buildWhatsAppDurangoUrl(salida: SalidaCamionetaCompleta): string {
  const { meta } = salida
  const texto = [
    `*AVISO DE SALIDA A DURANGO — MINAS DE BACIS*`,
    `🛻 *Unidad:* ${meta.camion_eco} (${meta.departamento_nombre})`,
    `🛣️ *Ruta:* ${meta.origen} ➔ ${meta.destino}`,
    `👤 *Chofer:* ${meta.chofer_nombre}`,
    `🔑 *Código Caseta:* ${salida.codigo_acceso}`,
    meta.requiere_diesel
      ? `⛽ *Solicitud Diésel:* ${meta.diesel_tipo} - ${meta.diesel_litros} (Folio: ${meta.diesel_folio || 'N/A'}) — ${meta.diesel_autorizado ? '✅ AUTORIZADO' : '⏳ Favor de autorizar/firmar en sistema'}`
      : `⛽ *Combustible:* No requerido`,
    `📌 *Motivo:* ${meta.motivo}`,
    meta.ultimo_show_chofer ? `💬 *Reporte Chofer:* ${meta.ultimo_show_chofer}` : '',
  ]
    .filter(Boolean)
    .join('\n')

  return `https://wa.me/?text=${encodeURIComponent(texto)}`
}

export function buildWhatsAppRHUnidadUrl(salida: SalidaCamionetaCompleta): string {
  const { meta } = salida
  const texto = [
    `*AVISO A RH UNIDAD — MOVIMIENTO VEHICULAR*`,
    `🛻 *Camioneta:* ${meta.camion_eco} (${meta.departamento_nombre})`,
    `🔑 *Código Autorización:* ${salida.codigo_acceso}`,
    `🛣️ *Ruta:* ${meta.origen} ➔ ${meta.destino}`,
    `👤 *Chofer:* ${meta.chofer_nombre}`,
    `✍️ *Autorizó Unidad:* ${meta.firmante_unidad_nombre || 'Jefe / RH'}`,
    `📡 *Estado Chofer:* ${meta.estado_ruta}${meta.hora_salida_confirmada ? ` (${meta.hora_salida_confirmada})` : ''}`,
    meta.ultimo_show_chofer ? `💬 *Qué show:* ${meta.ultimo_show_chofer}` : '',
  ]
    .filter(Boolean)
    .join('\n')

  return `https://wa.me/?text=${encodeURIComponent(texto)}`
}
