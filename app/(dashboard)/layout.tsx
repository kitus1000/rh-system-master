'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Sidebar } from '@/components/Sidebar'
import { AuthProvider, useAuth } from '@/components/AuthProvider'
import { AccessRestrictedView } from '@/components/AccessRestrictedView'
import { TEST_AUTH_LEVELS } from '@/utils/testAuthLevels'
import {
  ALL_LEADERS_AND_RH,
  ALL_RH_AND_ADMIN_ROLES,
  getModulesForRole,
  getHierarchyBadgeClasses,
} from '@/utils/rbacHierarchy'
import {
  Menu,
  LayoutDashboard,
  Sparkles,
  Building,
  Sun,
  Moon,
  Users,
  Layers,
  Home,
  CheckSquare,
  FlaskConical,
  RotateCcw,
  Monitor,
  ShieldCheck,
  Network,
} from 'lucide-react'

type FontScaleMode = 'auto' | 'normal' | 'large' | 'xlarge'

function DashboardShell({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [themeMode, setThemeMode] = useState<'bacis' | 'dark'>('bacis')
  const [fontScale, setFontScale] = useState<FontScaleMode>('auto')
  const pathname = usePathname()
  const router = useRouter()
  const {
    profile,
    hasAccess,
    accessDenied,
    hierarchyMeta,
    canUseTestMode,
    testLevelId,
    activeTestLevel,
    isTestModeActive,
    setTestLevel,
  } = useAuth()

  useEffect(() => {
    const savedTheme = localStorage.getItem('bacis_ui_theme') as 'bacis' | 'dark' | null
    const initial = savedTheme === 'dark' ? 'dark' : 'bacis'
    setThemeMode(initial)
    document.documentElement.setAttribute('data-theme', initial)

    const savedScale = localStorage.getItem('bacis_font_scale') as FontScaleMode | null
    const initialScale: FontScaleMode =
      savedScale === 'normal' || savedScale === 'large' || savedScale === 'xlarge' || savedScale === 'auto'
        ? savedScale
        : 'auto'
    setFontScale(initialScale)
    document.documentElement.setAttribute('data-font-scale', initialScale)
  }, [])

  const handleSetTheme = (nextTheme: 'bacis' | 'dark') => {
    setThemeMode(nextTheme)
    localStorage.setItem('bacis_ui_theme', nextTheme)
    document.documentElement.setAttribute('data-theme', nextTheme)
    window.dispatchEvent(new CustomEvent('bacis-theme-change', { detail: nextTheme }))
  }

  const handleSetFontScale = (nextScale: FontScaleMode) => {
    setFontScale(nextScale)
    localStorage.setItem('bacis_font_scale', nextScale)
    document.documentElement.setAttribute('data-font-scale', nextScale)
  }

  const roleModuleStats = useMemo(() => {
    const { allowedModules, restrictedModules } = getModulesForRole(profile?.rol)
    return { allowed: allowedModules.length, restricted: restrictedModules.length }
  }, [profile?.rol])

  const badgeCls = getHierarchyBadgeClasses(hierarchyMeta.badgeColor)

  // Accesos rápidos de la barra superior estrictamente filtrados por jerarquía
  const topNavLinks = [
    { href: '/dashboard', label: 'Mapa', icon: LayoutDashboard, roles: ALL_LEADERS_AND_RH },
    {
      href: '/autorizaciones',
      label: 'Autorizaciones',
      icon: CheckSquare,
      roles: [
        ...ALL_LEADERS_AND_RH,
        'Seguridad Industrial',
        'Seguridad',
        'Encargado de Campamento y Comedor',
        'Médico',
        'Jefe Médico',
        'Sindicato',
      ],
    },
    { href: '/empleados', label: 'Personal', icon: Users, roles: ALL_LEADERS_AND_RH },
    { href: '/movimientos-sindicato', label: 'Escalafón', icon: Layers, roles: [...ALL_LEADERS_AND_RH, 'Sindicato'] },
    {
      href: '/campamentos',
      label: 'Campamentos 3D',
      icon: Home,
      roles: [...ALL_LEADERS_AND_RH, 'Encargado de Campamento y Comedor'],
    },
    { href: '/mi-departamento', label: 'Mi Área', icon: Building, roles: ALL_LEADERS_AND_RH },
    { href: '/empleados/duplicados', label: 'Duplicados', icon: Sparkles, roles: ALL_RH_AND_ADMIN_ROLES, highlight: true },
    { href: '/jerarquias', label: 'Jerarquías', icon: Network, roles: ALL_RH_AND_ADMIN_ROLES, accent: true },
  ].filter((item) => hasAccess(item.roles) || (item.href === '/jerarquias' && canUseTestMode))

  return (
    <div
      data-theme={themeMode}
      className="app-shell-bg flex h-screen w-full max-w-[100vw] overflow-hidden print:block print:h-auto print:overflow-visible print:bg-white transition-colors duration-300"
    >
      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div
          className="print:!hidden print:hidden fixed inset-0 bg-black/60 z-40 md:hidden backdrop-blur-sm transition-opacity"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <Sidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed(!collapsed)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden print:block print:h-auto print:overflow-visible">
        {/* BARRA SUPERIOR GLOBAL */}
        <header
          className={`print:!hidden print:hidden flex items-center justify-between gap-2 px-3.5 sm:px-5 py-2 border-b shrink-0 z-30 shadow-xs transition-colors duration-300 ${
            themeMode === 'dark'
              ? 'bg-zinc-950/95 text-white border-zinc-800'
              : 'bg-zinc-950 text-white border-amber-500/30'
          }`}
        >
          {/* Izquierda: Menú Móvil + Píldoras Filtradas por Jerarquía */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 -ml-1 rounded-lg hover:bg-zinc-800 text-zinc-300 hover:text-white transition-colors shrink-0"
              aria-label="Abrir menú de navegación"
            >
              <Menu className="w-5 h-5" />
            </button>

            <Link href={hierarchyMeta.defaultHome} className="md:hidden flex flex-col shrink-0 mr-1">
              <span className="text-[9px] font-black tracking-tighter text-zinc-400 uppercase italic leading-none">
                GRUPO MINERO
              </span>
              <span className="text-xs font-black tracking-widest text-amber-400 uppercase leading-none">
                BACÍS
              </span>
            </Link>

            <div className="hidden lg:flex items-center gap-1.5 text-[11px] font-black">
              {topNavLinks.map((item) => {
                const Icon = item.icon
                const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname?.startsWith(item.href + '/'))
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 transition-all whitespace-nowrap ${
                      isActive
                        ? 'bg-amber-500 text-zinc-950 shadow-sm'
                        : item.accent
                        ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 hover:bg-indigo-500/30'
                        : item.highlight
                        ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25'
                        : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </Link>
                )
              })}
            </div>
          </div>

          {/* Derecha: INSIGNIA DE JERARQUÍA / MODO PRUEBA + ESCALA + TEMA */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Control de Tamaño de Letra / Adaptación a Monitor */}
            <div
              className="hidden sm:flex items-center gap-0.5 bg-zinc-900 p-1 rounded-xl border border-zinc-800 shrink-0"
              title="Ajusta el tamaño de letra y escala visual según tu monitor"
            >
              <Monitor className="w-3.5 h-3.5 text-amber-400 mx-1 hidden xl:inline" />
              {(
                [
                  { id: 'normal', label: 'A' },
                  { id: 'large', label: 'A+' },
                  { id: 'xlarge', label: 'A++' },
                  { id: 'auto', label: 'Auto' },
                ] as { id: FontScaleMode; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSetFontScale(item.id)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all cursor-pointer ${
                    fontScale === item.id
                      ? 'bg-amber-500 text-zinc-950 shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Selector Global de Vista por Jerarquía (Solo visible para RH / Super Admin real) */}
            {canUseTestMode ? (
              <div className="flex items-center gap-1.5 bg-zinc-900 border border-zinc-800 rounded-xl px-2 py-1">
                <FlaskConical
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isTestModeActive ? 'text-amber-400 animate-pulse' : 'text-zinc-400'
                  }`}
                />
                <span className="hidden xl:inline text-[10px] font-black uppercase text-zinc-400">
                  Simular Jerarquía:
                </span>
                <select
                  value={testLevelId}
                  onChange={(e) => setTestLevel(e.target.value)}
                  className="text-[11px] font-black rounded-lg px-2 py-1 cursor-pointer max-w-[175px] sm:max-w-[230px]"
                  style={{ backgroundColor: '#18181b', color: '#fbbf24', WebkitTextFillColor: '#fbbf24' }}
                  title="Cambia entre las vistas de cada Jerarquía para ver exactamente qué pantallas ve y cuáles bloquea"
                >
                  {TEST_AUTH_LEVELS.map((lvl) => (
                    <option key={lvl.id} value={lvl.id}>
                      {lvl.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div
                className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-black ${badgeCls.bg} ${badgeCls.text} ${badgeCls.border}`}
                title={hierarchyMeta.fullTitle}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[180px]">
                  {hierarchyMeta.iconEmoji} {hierarchyMeta.shortTitle}
                </span>
              </div>
            )}

            {/* Conmutador 2 Vistas (Vista Bacís vs Modo Oscuro) */}
            <div className="flex items-center gap-1 bg-zinc-900 p-1 rounded-xl border border-zinc-800 shrink-0">
              <button
                type="button"
                onClick={() => handleSetTheme('bacis')}
                className={`px-2 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 transition-all cursor-pointer ${
                  themeMode === 'bacis'
                    ? 'bg-gradient-to-r from-amber-500 to-amber-400 text-zinc-950 shadow-md'
                    : 'text-zinc-400 hover:text-white'
                }`}
                title="Vista Institucional con Colores Bacís"
              >
                <Sun className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Bacís</span>
              </button>
              <button
                type="button"
                onClick={() => handleSetTheme('dark')}
                className={`px-2 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 transition-all cursor-pointer ${
                  themeMode === 'dark'
                    ? 'bg-gradient-to-r from-indigo-600 to-zinc-800 text-amber-300 border border-amber-500/40 shadow-md'
                    : 'text-zinc-400 hover:text-white'
                }`}
                title="Modo Oscuro Minero"
              >
                <Moon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Oscuro</span>
              </button>
            </div>
          </div>
        </header>

        {/* CINTA DE SIMULACIÓN DE JERARQUÍA ACTIVA */}
        {isTestModeActive && (
          <div className="print:!hidden print:hidden bg-gradient-to-r from-amber-500 via-amber-400 to-orange-400 text-zinc-950 px-4 py-2 border-b border-amber-600 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs shadow-sm shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-zinc-950 text-amber-400 font-black text-[10px] uppercase tracking-wider">
                🧪 SIMULANDO JERARQUÍA
              </span>
              <span className="font-black uppercase">{activeTestLevel.shortLabel}</span>
              <span className="text-[11px] font-mono bg-black/10 px-2 py-0.5 rounded font-bold">
                Rol: {activeTestLevel.rol} · Área: {activeTestLevel.departamento}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-emerald-950 text-emerald-300 font-bold text-[10px]">
                ✅ {roleModuleStats.allowed} visibles · 🔒 {roleModuleStats.restricted} bloqueadas (aviso RH)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => router.push(hierarchyMeta.defaultHome)}
                className="px-2.5 py-1 rounded-lg bg-zinc-950 text-white hover:bg-zinc-800 font-black text-[11px] cursor-pointer"
              >
                🏠 Ir a su Portal
              </button>
              <Link
                href="/jerarquias"
                className="px-2.5 py-1 rounded-lg bg-white/85 hover:bg-white text-zinc-950 font-black text-[11px]"
              >
                🏛️ Mapa de Jerarquías
              </Link>
              <button
                type="button"
                onClick={() => setTestLevel('REAL_SESSION')}
                className="px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-black text-[11px] flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Salir de Simulación</span>
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-5 md:p-6 lg:p-8 transition-all duration-300 print:overflow-visible print:p-0 print:m-0">
          {accessDenied ? <AccessRestrictedView /> : children}
        </main>
      </div>
    </div>
  )
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <AuthProvider>
      <DashboardShell>{children}</DashboardShell>
    </AuthProvider>
  )
}
