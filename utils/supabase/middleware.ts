import { type NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'

export async function updateSession(request: NextRequest) {
    let supabaseResponse = NextResponse.next({
        request,
    })

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll()
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) => {
                        request.cookies.set(name, value)
                    })

                    supabaseResponse = NextResponse.next({
                        request,
                    })

                    cookiesToSet.forEach(({ name, value, options }) =>
                        supabaseResponse.cookies.set(name, value, options)
                    )
                },
            },
        }
    )

    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (
        !user &&
        request.nextUrl.pathname !== '/' &&
        request.nextUrl.pathname !== '/reservar-viaje' &&
        !request.nextUrl.pathname.startsWith('/bacita') &&
        !request.nextUrl.pathname.startsWith('/registro-locker') &&
        !request.nextUrl.pathname.startsWith('/caseta-qr') &&
        !request.nextUrl.pathname.startsWith('/medico-app') &&
        request.nextUrl.pathname !== '/manifest.json' &&
        request.nextUrl.pathname !== '/sw.js' &&
        !request.nextUrl.pathname.startsWith('/api/pwa-manifest') &&
        !request.nextUrl.pathname.startsWith('/api/pwa-medico-manifest') &&
        !request.nextUrl.pathname.startsWith('/api/whatsapp') &&
        !request.nextUrl.pathname.startsWith('/api/caseta') &&
        !request.nextUrl.pathname.startsWith('/api/contratistas/solicitar-cuenta') &&
        !request.nextUrl.pathname.startsWith('/api/movimientos/responder-correo') &&
        !request.nextUrl.pathname.startsWith('/api/viajes-portal/auth') &&
        !request.nextUrl.pathname.startsWith('/api/viajes-portal/bacita-ia') &&
        !request.nextUrl.pathname.startsWith('/auth')
    ) {
        // no user, redirect to login page (which is now root '/')
        const url = request.nextUrl.clone()
        const targetPath = url.pathname + url.search
        url.pathname = '/'
        url.search = ''
        url.searchParams.set('next', targetPath)
        return NextResponse.redirect(url)
    }

    // If user is logged in and tries to access login (root), redirect to dashboard
    if (user && request.nextUrl.pathname === '/') {
        const url = request.nextUrl.clone()
        url.pathname = '/dashboard'
        return NextResponse.redirect(url)
    }

    return supabaseResponse
}
