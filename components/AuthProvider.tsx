'use client'

import React, { createContext, useContext, useEffect, useState, useMemo } from 'react'
import { supabase } from '@/utils/supabase/client'
import { useRouter, usePathname } from 'next/navigation'
import { TEST_AUTH_LEVELS, getTestAuthLevel, type TestAuthLevel } from '@/utils/testAuthLevels'
import {
  HIERARCHY_DEFINITIONS,
  getHierarchyMeta,
  roleMatchesAllowed,
  evaluateRouteAccess,
  type HierarchyDefinition,
  type RouteAccessEvaluation,
} from '@/utils/rbacHierarchy'

type Role = 'Administrativo' | 'Superintendente' | 'Jefe de Departamento' | string

interface AuthProfile {
  id: string
  nombre_completo: string
  rol: Role
  email?: string
  id_departamento?: string
  departamento_simulado?: string
  departamentos_autorizados?: string[]
  id_empresa_contratista?: string | null
}

interface AuthContextType {
  user: any | null
  profile: AuthProfile | null
  realProfile: AuthProfile | null
  loading: boolean
  hasAccess: (allowedRoles: Role[]) => boolean
  accessDenied: boolean
  deniedInfo: RouteAccessEvaluation | null
  hierarchyMeta: HierarchyDefinition
  canUseTestMode: boolean
  testLevelId: string
  activeTestLevel: TestAuthLevel
  isTestModeActive: boolean
  setTestLevel: (levelId: string) => void
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  realProfile: null,
  loading: true,
  hasAccess: () => false,
  accessDenied: false,
  deniedInfo: null,
  hierarchyMeta: HIERARCHY_DEFINITIONS[0],
  canUseTestMode: false,
  testLevelId: 'REAL_SESSION',
  activeTestLevel: TEST_AUTH_LEVELS[0],
  isTestModeActive: false,
  setTestLevel: () => {},
})

export function useAuth() {
  return useContext(AuthContext)
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null)
  const [profile, setProfile] = useState<AuthProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [testLevelId, setTestLevelId] = useState<string>('REAL_SESSION')
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('bacis_test_auth_level')
      if (saved && TEST_AUTH_LEVELS.some((l) => l.id === saved)) {
        setTestLevelId(saved)
      }
    }
  }, [])

  const realHierarchy = useMemo(() => getHierarchyMeta(profile?.rol), [profile?.rol])
  const canUseTestMode = Boolean(profile && realHierarchy.canUseTestMode)

  const setTestLevel = (levelId: string) => {
    const valid = TEST_AUTH_LEVELS.some((l) => l.id === levelId) ? levelId : 'REAL_SESSION'
    setTestLevelId(valid)
    if (typeof window !== 'undefined') {
      localStorage.setItem('bacis_test_auth_level', valid)
      window.dispatchEvent(new CustomEvent('bacis-test-level-change', { detail: valid }))
    }
  }

  useEffect(() => {
    let mounted = true
    async function fetchAuth() {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession()
        if (!session) {
          if (mounted) {
            setUser(null)
            setProfile(null)
            setLoading(false)
          }
          return
        }

        if (mounted) setUser(session.user)

        const { data: profData } = await supabase
          .from('perfiles')
          .select('*')
          .eq('id', session.user.id)
          .single()

        if (mounted) {
          if (profData) {
            const metaRol = (session.user.user_metadata?.rol || '') as string
            const metaEmpresa = (session.user.user_metadata?.id_empresa_contratista || null) as string | null
            let normalizedRol = profData.rol || metaRol || 'Jefe de Departamento'
            const rolLower = normalizedRol.toLowerCase()
            const metaRolLower = metaRol.toLowerCase()
            const nameLower = (profData.nombre_completo || '').toLowerCase()
            const isChoferName =
              nameLower.includes('pinales') ||
              nameLower.includes('yañez') ||
              nameLower.includes('yanez') ||
              nameLower.includes('vazquez') ||
              nameLower.includes('linares') ||
              nameLower.includes('madriles') ||
              nameLower.includes('saucedo') ||
              nameLower.includes('chofer')
            if (rolLower.includes('contratista') || metaRolLower.includes('contratista') || nameLower.includes('(contratista)'))
              normalizedRol = 'Contratista'
            else if (
              rolLower.includes('corporativo') ||
              metaRolLower.includes('corporativo') ||
              nameLower.includes('(rh corporativo)')
            )
              normalizedRol = 'Superintendente de RH Corporativo'
            else if (
              rolLower.includes('jefe de rh unidad') ||
              rolLower.includes('rh unidad') ||
              metaRolLower.includes('rh unidad') ||
              nameLower.includes('(jefe rh unidad)')
            )
              normalizedRol = 'Jefe de RH Unidad'
            else if (rolLower.includes('sindicato') || metaRolLower.includes('sindicato') || nameLower.includes('(sindicato)'))
              normalizedRol = 'Sindicato'
            else if (rolLower === 'jefe' || rolLower.includes('jefe de departamento'))
              normalizedRol = 'Jefe de Departamento'
            else if (
              rolLower.includes('caseta') ||
              rolLower.includes('patrimonial') ||
              metaRolLower.includes('caseta') ||
              metaRolLower.includes('patrimonial') ||
              nameLower.includes('(caseta)')
            )
              normalizedRol = 'Caseta'
            else if (rolLower.includes('seguridad') || metaRolLower.includes('seguridad') || nameLower.includes('(seguridad)'))
              normalizedRol = 'Seguridad Industrial'
            else if (rolLower.includes('chofer') || rolLower.includes('conductor') || rolLower.includes('operador') || isChoferName)
              normalizedRol = 'Chofer'
            else if (
              rolLower.includes('jefe médico') ||
              rolLower.includes('jefe medico') ||
              nameLower.includes('jefe médico') ||
              nameLower.includes('jefe medico')
            )
              normalizedRol = 'Jefe Médico'
            else if (
              rolLower.includes('médico') ||
              rolLower.includes('medico') ||
              nameLower.includes('médico') ||
              nameLower.includes('medico')
            )
              normalizedRol = 'Médico'
            else if (
              rolLower.includes('campamento') ||
              rolLower.includes('comedor') ||
              rolLower.includes('encargado de campamento') ||
              metaRolLower.includes('campamento') ||
              nameLower.includes('(campamento y comedor)')
            )
              normalizedRol = 'Encargado de Campamento y Comedor'
            else if (rolLower.includes('recursos humanos')) normalizedRol = 'Recursos Humanos'
            else if (rolLower.includes('admin')) normalizedRol = 'Administrativo'
            else if (rolLower.includes('superintendente')) normalizedRol = 'Superintendente'
            else if (rolLower.includes('supervisor')) normalizedRol = 'Supervisor'

            setProfile({
              ...profData,
              email: session.user.email || profData.email,
              rol: normalizedRol,
              id_empresa_contratista: profData.id_empresa_contratista || metaEmpresa,
            } as AuthProfile)
          } else {
            const newProfile = {
              id: session.user.id,
              nombre_completo: session.user.user_metadata?.full_name || session.user.email || 'Usuario de Emergencia',
              rol: 'Administrativo',
            }
            await supabase.from('perfiles').insert(newProfile)
            setProfile({
              ...newProfile,
              email: session.user.email,
            } as AuthProfile)
          }
        }
      } catch (err) {
        console.error('Auth error:', err)
      } finally {
        if (mounted) setLoading(false)
      }
    }

    fetchAuth()

    const { data: listener } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_OUT') {
        setUser(null)
        setProfile(null)
        router.push('/')
      } else if (session) {
        fetchAuth()
      }
    })

    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [router])

  const effectiveTestLevelId = canUseTestMode ? testLevelId : 'REAL_SESSION'
  const activeTestLevel = useMemo(() => getTestAuthLevel(effectiveTestLevelId), [effectiveTestLevelId])
  const isTestModeActive = effectiveTestLevelId !== 'REAL_SESSION'

  const effectiveUser = useMemo(() => {
    if (!user) return null
    if (!isTestModeActive) return user
    return {
      ...user,
      email: activeTestLevel.email || user.email,
      user_metadata: {
        ...(user.user_metadata || {}),
        full_name: activeTestLevel.nombre_completo,
        rol: activeTestLevel.rol,
        departamento: activeTestLevel.departamento,
      },
    }
  }, [user, isTestModeActive, activeTestLevel])

  const effectiveProfile = useMemo<AuthProfile | null>(() => {
    if (!profile) return null
    if (!isTestModeActive) return profile
    return {
      ...profile,
      nombre_completo: activeTestLevel.nombre_completo,
      rol: activeTestLevel.rol,
      email: activeTestLevel.email || profile.email,
      departamento_simulado: activeTestLevel.departamento,
    }
  }, [profile, isTestModeActive, activeTestLevel])

  const hierarchyMeta = useMemo(() => getHierarchyMeta(effectiveProfile?.rol), [effectiveProfile?.rol])

  // Ahora hasAccess evalúa SIEMPRE el rol efectivo (incluyendo Modo Prueba Vista) para mostrar el menú real de cada jerarquía
  const hasAccess = (allowedRoles: Role[]) => {
    if (!effectiveProfile) return false
    return roleMatchesAllowed(effectiveProfile.rol, allowedRoles)
  }

  // Evaluación RBAC centralizada en tiempo real (aplica tanto a usuarios reales como en simulación de jerarquías)
  const routeEval = useMemo<RouteAccessEvaluation | null>(() => {
    if (loading || !effectiveProfile || !pathname) return null
    // Permitir al Super Admin/RH volver al Mapa de Jerarquías aunque esté simulando otra vista
    if (canUseTestMode && isTestModeActive && (pathname === '/jerarquias' || pathname.startsWith('/jerarquias/'))) {
      return {
        ...evaluateRouteAccess(effectiveProfile.rol, pathname),
        allowed: true,
      }
    }
    return evaluateRouteAccess(effectiveProfile.rol, pathname)
  }, [loading, effectiveProfile, pathname, canUseTestMode, isTestModeActive])

  const accessDenied = Boolean(routeEval && !routeEval.allowed)
  const deniedInfo = accessDenied ? routeEval : null

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-100">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-black" />
      </div>
    )
  }

  return (
    <AuthContext.Provider
      value={{
        user: effectiveUser,
        profile: effectiveProfile,
        realProfile: profile,
        loading,
        hasAccess,
        accessDenied,
        deniedInfo,
        hierarchyMeta,
        canUseTestMode,
        testLevelId: effectiveTestLevelId,
        activeTestLevel,
        isTestModeActive,
        setTestLevel,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
