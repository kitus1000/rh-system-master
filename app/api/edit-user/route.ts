import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export async function POST(req: Request) {
    try {
        const body = await req.json()
        const {
            userId,
            email,
            emailChanged,
            nombre_completo,
            rol,
            id_departamento,
            departamentos_autorizados,
            password,
            id_empresa_contratista,
            telefono_consultorio
        } = body
        const cleanPhone = telefono_consultorio !== undefined ? (String(telefono_consultorio || '').replace(/\D/g, '') || null) : undefined

        if (!userId) {
            return NextResponse.json({ error: 'Falta userId' }, { status: 400 })
        }

        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

        if (!supabaseUrl || !serviceKey) {
            return NextResponse.json({ error: 'Configuración de Supabase incompleta.' }, { status: 500 })
        }

        const isServiceRole = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY.startsWith('eyJ'))
        const supabaseClient = createClient(supabaseUrl, serviceKey, {
            auth: {
                autoRefreshToken: false,
                persistSession: false
            }
        })

        // 1. Update auth.users ONLY if password was entered or email was explicitly changed (avoids timeouts/collisions when only editing phone/role/dept)
        const wantsPasswordChange = Boolean(password && String(password).trim() !== '')
        const wantsEmailChange = Boolean(emailChanged && email && String(email).trim() !== '')

        if (isServiceRole && (wantsPasswordChange || wantsEmailChange)) {
            const authUpdates: any = {
                user_metadata: {
                    full_name: nombre_completo,
                    rol,
                    ...(id_empresa_contratista !== undefined ? { id_empresa_contratista } : {}),
                    ...(cleanPhone !== undefined ? { telefono_whatsapp: cleanPhone } : {})
                }
            }
            if (wantsEmailChange) {
                authUpdates.email = String(email).trim()
                authUpdates.email_confirm = true
            }
            if (wantsPasswordChange) {
                if (String(password).trim().length < 6) {
                    return NextResponse.json({ error: 'La contraseña debe tener al menos 6 caracteres' }, { status: 400 })
                }
                authUpdates.password = String(password).trim()
            }

            try {
                const { error: authError } = await supabaseClient.auth.admin.updateUserById(userId, authUpdates)
                if (authError) {
                    return NextResponse.json({ error: 'Error actualizando credenciales: ' + authError.message }, { status: 400 })
                }
            } catch (authEx: any) {
                return NextResponse.json({ error: 'No se pudo actualizar auth.users: ' + (authEx?.message || 'Error de conexión') }, { status: 400 })
            }
        }

        // 2. Update perfiles table
        const isChofer = rol === 'Chofer' || (rol && rol.toLowerCase().includes('chofer'))
        const finalNombre = isChofer && !nombre_completo.includes('(Chofer)') ? `${nombre_completo} (Chofer)` : nombre_completo

        const updatePayload: any = {
            nombre_completo: finalNombre,
            rol: isChofer ? 'Chofer' : rol,
            id_departamento: id_departamento || null,
            departamentos_autorizados: Array.isArray(departamentos_autorizados) ? departamentos_autorizados : []
        }
        if (cleanPhone !== undefined) {
            updatePayload.telefono_consultorio = cleanPhone
        }
        if (wantsEmailChange && email && String(email).trim() !== '') {
            updatePayload.email = String(email).trim()
        }
        if (id_empresa_contratista !== undefined) {
            updatePayload.id_empresa_contratista = id_empresa_contratista || null
        }

        let { error: profileError } = await supabaseClient
            .from('perfiles')
            .update(updatePayload)
            .eq('id', userId)

        if (
            profileError &&
            (profileError.message?.toLowerCase().includes('id_empresa_contratista') ||
                profileError.message?.toLowerCase().includes('email') ||
                profileError.message?.toLowerCase().includes('telefono_consultorio'))
        ) {
            if (profileError.message?.toLowerCase().includes('id_empresa_contratista')) delete updatePayload.id_empresa_contratista
            if (profileError.message?.toLowerCase().includes('email')) delete updatePayload.email
            if (profileError.message?.toLowerCase().includes('telefono_consultorio')) delete updatePayload.telefono_consultorio
            const retryCol = await supabaseClient.from('perfiles').update(updatePayload).eq('id', userId)
            profileError = retryCol.error
        }

        if (profileError && (profileError.message.includes('perfiles_rol_check') || profileError.code === '23514')) {
            const isJefeMed = rol === 'Jefe Médico' || (rol && rol.toLowerCase().includes('médico') && rol.toLowerCase().includes('jefe'))
            const isMed = isJefeMed || rol === 'Médico' || (rol && rol.toLowerCase().includes('médic'))
            const isContratista = rol === 'Contratista'
            const isCaseta = rol === 'Caseta' || rol === 'Seguridad Patrimonial'
            const isSeguridad = rol === 'Seguridad Industrial' || rol === 'Seguridad'
            const isCamp = rol === 'Encargado de Campamento y Comedor'
            const isCorp = rol === 'Superintendente de RH Corporativo'
            const isRHUnidad = rol === 'Jefe de RH Unidad'
            const isSindicato = rol === 'Sindicato'
            const fallbackRol = isMed ? 'Médico' : (isChofer ? 'Chofer' : (isCorp || isRHUnidad ? 'Administrativo' : 'Jefe'))
            let taggedNombre = finalNombre
            if (isJefeMed && !taggedNombre.includes('(Jefe Médico)')) taggedNombre = `${taggedNombre} (Jefe Médico)`
            else if (isContratista && !taggedNombre.includes('(Contratista)')) taggedNombre = `${taggedNombre} (Contratista)`
            else if (isCaseta && !taggedNombre.includes('(Caseta)')) taggedNombre = `${taggedNombre} (Caseta)`
            else if (isSeguridad && !taggedNombre.includes('(Seguridad)')) taggedNombre = `${taggedNombre} (Seguridad)`
            else if (isCamp && !taggedNombre.includes('(Campamento y Comedor)')) taggedNombre = `${taggedNombre} (Campamento y Comedor)`
            else if (isCorp && !taggedNombre.includes('(RH Corporativo)')) taggedNombre = `${taggedNombre} (RH Corporativo)`
            else if (isRHUnidad && !taggedNombre.includes('(Jefe RH Unidad)')) taggedNombre = `${taggedNombre} (Jefe RH Unidad)`
            else if (isSindicato && !taggedNombre.includes('(Sindicato)')) taggedNombre = `${taggedNombre} (Sindicato)`

            const { error: retryErr } = await supabaseClient
                .from('perfiles')
                .update({
                    nombre_completo: taggedNombre,
                    rol: fallbackRol,
                    ...(cleanPhone !== undefined ? { telefono_consultorio: cleanPhone } : {}),
                    id_departamento: id_departamento || null,
                    departamentos_autorizados: departamentos_autorizados || []
                })
                .eq('id', userId)
            if (retryErr) {
                return NextResponse.json({ error: retryErr.message }, { status: 400 })
            }
        } else if (profileError) {
            return NextResponse.json({ error: profileError.message }, { status: 400 })
        }

        return NextResponse.json({ success: true, message: 'Usuario y credenciales actualizados exitosamente' })
    } catch (error: any) {
        console.error('Error in edit-user route:', error)
        return NextResponse.json({ error: error.message }, { status: 500 })
    }
}
