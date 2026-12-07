'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ShieldAlert,
  Lock,
  Building2,
  Home,
  MessageCircle,
  RotateCcw,
  Layers,
  CheckCircle2,
  ArrowRight,
  PhoneCall,
} from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import {
  getModulesForRole,
  getHierarchyBadgeClasses,
  type RouteAccessEvaluation,
} from '@/utils/rbacHierarchy'

interface AccessRestrictedViewProps {
  /** Si se pasa, renderiza una vista previa simulada (ej. en el Mapa de Jerarquías) */
  previewEvaluation?: RouteAccessEvaluation
  previewUserName?: string
  previewDepartment?: string
}

export function AccessRestrictedView({
  previewEvaluation,
  previewUserName,
  previewDepartment,
}: AccessRestrictedViewProps) {
  const router = useRouter()
  const {
    profile,
    deniedInfo,
    isTestModeActive,
    canUseTestMode,
    setTestLevel,
  } = useAuth()

  const isPreview = Boolean(previewEvaluation)
  const info = previewEvaluation || deniedInfo
  if (!info) return null

  const userName = previewUserName || profile?.nombre_completo || 'Usuario'
  const userDept = previewDepartment || profile?.departamento_simulado || ''
  const hierarchy = info.userHierarchy
  const badgeCls = getHierarchyBadgeClasses(hierarchy.badgeColor)
  const { allowedModules } = getModulesForRole(hierarchy.rolPrincipal)
  const canChat = allowedModules.some((m) => m.path === '/chat')
  const quickAllowed = allowedModules.filter((m) => m.path !== '/mi-perfil' && m.path !== '/acerca-de').slice(0, 6)

  return (
    <div className="max-w-3xl mx-auto py-4 sm:py-8 animate-in fade-in zoom-in-95 duration-300">
      <div className="bg-white rounded-3xl border-2 border-rose-200 shadow-xl overflow-hidden">
        {/* Encabezado Institucional */}
        <div className="bg-zinc-950 text-white p-6 sm:p-8 relative overflow-hidden">
          <div className="absolute -right-8 -top-8 w-40 h-40 rounded-full bg-rose-500/10 blur-2xl pointer-events-none" />
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 relative z-10">
            <div className="w-16 h-16 rounded-2xl bg-rose-500/15 border-2 border-rose-500/40 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-9 h-9 text-rose-400" />
            </div>
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-black uppercase tracking-widest">
                <Lock className="w-3 h-3" /> Acceso Restringido por Jerarquía
              </span>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                No puedes visualizar este sitio
              </h1>
              <p className="text-xs sm:text-sm text-zinc-400">
                Esta pantalla no corresponde a tu nivel jerárquico ni a tu área asignada dentro de Grupo Minero Bacís.
              </p>
            </div>
          </div>
        </div>

        {/* Cuerpo Detallado */}
        <div className="p-6 sm:p-8 space-y-6">
          {/* Comparativa: Tu Jerarquía vs Área Solicitada */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-4 space-y-2">
              <div className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
                Tu Jerarquía Actual
              </div>
              <div className="flex items-center gap-2">
                <span className={`px-2.5 py-1 rounded-lg text-xs font-black ${badgeCls.solid}`}>
                  {hierarchy.iconEmoji} {hierarchy.shortTitle}
                </span>
              </div>
              <div className="text-xs font-bold text-zinc-800">{userName}</div>
              {userDept && (
                <div className="text-[11px] text-zinc-500 flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-zinc-400" /> Área: <strong>{userDept}</strong>
                </div>
              )}
            </div>

            <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-4 space-y-2">
              <div className="text-[10px] font-black uppercase tracking-wider text-rose-600">
                Área Solicitada (Bloqueada)
              </div>
              <div className="text-sm font-black text-rose-950 flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{info.moduleName}</span>
              </div>
              <div className="text-[11px] text-rose-800">
                Sección: <strong>{info.groupName}</strong>
              </div>
              <div className="text-[10px] font-mono text-rose-600/80 bg-white/80 px-2 py-0.5 rounded inline-block border border-rose-200">
                Ruta: {info.modulePath}
              </div>
            </div>
          </div>

          {/* Aviso Principal: Comunicarse con Recursos Humanos */}
          <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-5 flex flex-col sm:flex-row gap-4 items-start">
            <div className="w-11 h-11 rounded-xl bg-amber-500 text-black flex items-center justify-center shrink-0 shadow-sm">
              <PhoneCall className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-sm sm:text-base font-black text-zinc-900">
                ¿Necesitas acceso a esta sección? Comunícate a Recursos Humanos (RH)
              </h2>
              <p className="text-xs sm:text-sm text-zinc-700 leading-relaxed">
                Por políticas de control interno y jerarquías, únicamente el personal autorizado puede ingresar a{' '}
                <strong>{info.moduleName}</strong>. Si tus funciones requieren acceso a esta pantalla, favor de{' '}
                <strong>comunicarte con el departamento de Recursos Humanos (RH Unidad o RH Corporativo)</strong>{' '}
                indicando tu nombre, departamento y el área solicitada.
              </p>
              {info.allowedHierarchyLabels.length > 0 && (
                <div className="pt-2">
                  <div className="text-[10px] font-black uppercase text-amber-900 mb-1.5">
                    Jerarquías autorizadas para ver esta sección:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {info.allowedHierarchyLabels.map((lbl) => (
                      <span
                        key={lbl}
                        className="px-2 py-0.5 rounded-lg bg-white border border-amber-300 text-zinc-800 text-[10px] font-black"
                      >
                        {lbl}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Tus Áreas Autorizadas */}
          {quickAllowed.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-xs font-black uppercase tracking-wider text-zinc-600 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Áreas disponibles para tu jerarquía ({allowedModules.length} pantallas autorizadas):
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {quickAllowed.map((mod) =>
                  isPreview ? (
                    <div
                      key={mod.path}
                      className="px-3.5 py-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs font-bold text-emerald-950 flex items-center justify-between"
                    >
                      <span className="truncate">{mod.name}</span>
                      <span className="text-[10px] font-mono text-emerald-700">{mod.path}</span>
                    </div>
                  ) : (
                    <Link
                      key={mod.path}
                      href={mod.path}
                      className="px-3.5 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-bold text-emerald-950 flex items-center justify-between transition-colors"
                    >
                      <span className="truncate">{mod.name}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    </Link>
                  )
                )}
              </div>
            </div>
          )}

          {/* Banner informativo si está en Modo Prueba Vista */}
          {!isPreview && isTestModeActive && (
            <div className="bg-zinc-900 text-amber-300 border border-amber-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs font-bold">
                🧪 <strong>Modo Prueba Activo:</strong> Así es exactamente como un usuario de{' '}
                <span className="underline">{hierarchy.shortTitle}</span> verá el bloqueo si entra aquí.
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <Link
                  href="/jerarquias"
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-black text-xs"
                >
                  🏛️ Mapa Jerarquías
                </Link>
                <button
                  type="button"
                  onClick={() => setTestLevel('REAL_SESSION')}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black text-xs flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Salir de Prueba
                </button>
              </div>
            </div>
          )}

          {/* Botones de Acción */}
          {!isPreview && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-zinc-200">
              <button
                type="button"
                onClick={() => router.push(info.defaultHome)}
                className="px-6 py-3 bg-zinc-950 hover:bg-zinc-800 text-white font-black text-xs sm:text-sm rounded-xl flex items-center gap-2 shadow-md cursor-pointer transition-all"
              >
                <Home className="w-4 h-4 text-amber-400" />
                Volver a mi Portal Autorizado
              </button>

              <div className="flex flex-wrap gap-2">
                {canChat && (
                  <Link
                    href="/chat"
                    className="px-4 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs rounded-xl flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-4 h-4" /> Contactar a RH en Chat
                  </Link>
                )}
                {canUseTestMode && (
                  <Link
                    href="/jerarquias"
                    className="px-4 py-3 bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-black text-xs rounded-xl flex items-center gap-1.5"
                  >
                    <Layers className="w-4 h-4" /> Ver Jerarquías
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
