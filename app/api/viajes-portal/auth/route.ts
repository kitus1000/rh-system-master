import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import crypto from 'crypto'
import { normalizePhone } from '@/utils/viajesPortal'

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false } })
}

function hashPin(pin: string, phone: string): string {
  const salt = `bacis_viajes_v1_${phone}`
  return crypto.createHash('sha256').update(`${salt}:${pin.trim()}`).digest('hex')
}

function toPublicUser(u: any) {
  return {
    id_usuario: u.id_usuario,
    nombre_completo: u.nombre_completo,
    departamento: u.departamento,
    telefono: u.telefono,
    email: u.email,
    tipo_acceso: u.tipo_acceso,
    estatus: u.estatus,
    tema_chat: u.tema_chat || 'bacis-oscuro',
    genero: u.genero || 'No especificado',
    notas_asiento: u.notas_asiento || null,
    creado_el: u.creado_el,
  }
}

export async function POST(req: Request) {
  try {
    const supabase = getAdminClient()
    if (!supabase) {
      return NextResponse.json({ error: 'Configuración de Supabase incompleta.' }, { status: 500 })
    }

    const body = await req.json()
    const action = String(body.action || '')

    if (action === 'register') {
      const nombre = String(body.nombre_completo || '').trim()
      const departamento = String(body.departamento || '').trim()
      const telefono = normalizePhone(body.telefono || '')
      const email = String(body.email || '').trim().toLowerCase() || null
      const pin = String(body.pin || '').trim()
      const genero = String(body.genero || 'No especificado').trim() || 'No especificado'
      const notas_asiento = String(body.notas_asiento || '').trim() || null

      if (!nombre || !departamento || telefono.length < 10 || pin.length < 4) {
        return NextResponse.json(
          { error: 'Completa nombre, departamento, teléfono (10 dígitos) y una contraseña/PIN de al menos 4 caracteres.' },
          { status: 400 }
        )
      }

      const { data: existing, error: existErr } = await supabase
        .from('viajes_usuarios')
        .select('id_usuario, estatus')
        .eq('telefono', telefono)
        .maybeSingle()

      if (existErr) {
        return NextResponse.json(
          { error: 'Falta ejecutar SQL_VIAJES_MUROS_BACITA.sql en Supabase (' + existErr.message + ').' },
          { status: 500 }
        )
      }

      if (existing) {
        return NextResponse.json(
          {
            error:
              existing.estatus === 'Pendiente'
                ? 'Este teléfono ya tiene una solicitud pendiente de autorización. Espera el aviso de activación.'
                : 'Este teléfono ya está registrado. Inicia sesión con tu contraseña/PIN.',
          },
          { status: 409 }
        )
      }

      const { data: inserted, error: insertErr } = await supabase
        .from('viajes_usuarios')
        .insert([
          {
            nombre_completo: nombre,
            departamento,
            telefono,
            email,
            pin_hash: hashPin(pin, telefono),
            tipo_acceso: 'Camion',
            estatus: 'Pendiente',
            tema_chat: 'bacis-oscuro',
          },
        ])
        .select()
        .single()

      if (insertErr) {
        return NextResponse.json({ error: insertErr.message }, { status: 500 })
      }

      // Guardar género / notas opcionales si ya se ejecutó SQL_BACITA_WHATSAPP_FASE1_3.sql
      if (inserted?.id_usuario && (genero !== 'No especificado' || notas_asiento)) {
        await supabase
          .from('viajes_usuarios')
          .update({ genero, notas_asiento })
          .eq('id_usuario', inserted.id_usuario)
          .then(() => {})
      }

      return NextResponse.json({
        ok: true,
        user: toPublicUser(inserted),
        message: 'Perfil registrado. El administrador revisará tu cuenta y te avisará por WhatsApp o correo cuando esté activa.',
      })
    }

    if (action === 'login') {
      const telefono = normalizePhone(body.telefono || '')
      const pin = String(body.pin || '').trim()

      if (telefono.length < 10 || !pin) {
        return NextResponse.json({ error: 'Ingresa tu teléfono (10 dígitos) y tu contraseña/PIN.' }, { status: 400 })
      }

      const { data: user, error } = await supabase
        .from('viajes_usuarios')
        .select('*')
        .eq('telefono', telefono)
        .maybeSingle()

      if (error) {
        return NextResponse.json(
          { error: 'Falta ejecutar SQL_VIAJES_MUROS_BACITA.sql en Supabase (' + error.message + ').' },
          { status: 500 }
        )
      }

      if (!user) {
        return NextResponse.json(
          { error: 'No encontramos un perfil con ese teléfono. Crea tu usuario primero.' },
          { status: 404 }
        )
      }

      if (user.pin_hash !== hashPin(pin, telefono)) {
        return NextResponse.json({ error: 'Contraseña/PIN incorrecto.' }, { status: 401 })
      }

      if (user.estatus === 'Pendiente') {
        return NextResponse.json(
          { error: 'Tu usuario aún está pendiente de autorización por el administrador. Te avisaremos por WhatsApp o correo en cuanto quede activo.' },
          { status: 403 }
        )
      }

      if (user.estatus === 'Suspendido') {
        return NextResponse.json(
          { error: 'Tu usuario está suspendido temporalmente. Contacta al administrador de transporte.' },
          { status: 403 }
        )
      }

      await supabase
        .from('viajes_usuarios')
        .update({ ultimo_acceso: new Date().toISOString() })
        .eq('id_usuario', user.id_usuario)

      return NextResponse.json({ ok: true, user: toPublicUser(user) })
    }

    if (action === 'refresh') {
      const idUsuario = String(body.id_usuario || '')
      if (!idUsuario) return NextResponse.json({ error: 'Falta id_usuario' }, { status: 400 })

      const { data: user, error } = await supabase
        .from('viajes_usuarios')
        .select('*')
        .eq('id_usuario', idUsuario)
        .maybeSingle()

      if (error || !user || user.estatus !== 'Activo') {
        return NextResponse.json({ ok: false, error: 'Sesión inválida o usuario inactivo.' }, { status: 403 })
      }

      return NextResponse.json({ ok: true, user: toPublicUser(user) })
    }

    if (action === 'update_theme') {
      const idUsuario = String(body.id_usuario || '')
      const tema = String(body.tema_chat || 'bacis-oscuro')
      if (!idUsuario) return NextResponse.json({ error: 'Falta id_usuario' }, { status: 400 })

      const { error } = await supabase
        .from('viajes_usuarios')
        .update({ tema_chat: tema })
        .eq('id_usuario', idUsuario)

      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ ok: true, tema_chat: tema })
    }

    if (action === 'reset_pin_admin') {
      const idUsuario = String(body.id_usuario || '')
      const newPin = String(body.new_pin || '').trim()
      if (!idUsuario || newPin.length < 4) {
        return NextResponse.json({ error: 'PIN inválido (mínimo 4 caracteres).' }, { status: 400 })
      }
      const { data: u, error: uErr } = await supabase
        .from('viajes_usuarios')
        .select('telefono')
        .eq('id_usuario', idUsuario)
        .maybeSingle()
      if (uErr || !u) return NextResponse.json({ error: 'Usuario no encontrado.' }, { status: 404 })

      const { error } = await supabase
        .from('viajes_usuarios')
        .update({ pin_hash: hashPin(newPin, u.telefono) })
        .eq('id_usuario', idUsuario)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ ok: true })
    }

    return NextResponse.json({ error: 'Acción no válida.' }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error interno' }, { status: 500 })
  }
}
