'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/utils/supabase/client'
import { useAuth } from '@/components/AuthProvider'
import { AccessRestrictedView } from '@/components/AccessRestrictedView'
import {
  HIERARCHY_DEFINITIONS,
  SYSTEM_MODULES,
  getHierarchyMeta,
  getHierarchyBadgeClasses,
  getModulesForRole,
  roleMatchesAllowed,
  evaluateRouteAccess,
  type HierarchyDefinition,
  type HierarchyTierGroup,
} from '@/utils/rbacHierarchy'
import {
  Network,
  ShieldCheck,
  Lock,
  CheckCircle2,
  Eye,
  Users,
  Search,
  Layers,
  ShieldAlert,
  ArrowRight,
  RotateCcw,
  Sparkles,
  Grid,
  Check,
} from 'lucide-react'

const TIER_GROUPS: { id: HierarchyTierGroup; title: string; subtitle: string; accent: string }[] = [
  {
    id: 'DIRECCION_RH',
    title: 'Nivel Estratégico · Dirección General y RH',
    subtitle: 'Control global, administración de usuarios, autorizaciones corporativas y operación RH.',
    accent: 'border-amber-400 bg-amber-50/40',
  },
  {
    id: 'JEFATURAS',
    title: 'Nivel Intermedio · Jefaturas de Departamento y Operaciones',
    subtitle: 'Mina, Planta de Beneficio, Mantenimiento y áreas operativas (acceso enfocado a su personal y operación).',
    accent: 'border-emerald-400 bg-emerald-50/40',
  },
  {
    id: 'ESPECIALISTAS',
    title: 'Nivel Especializado · Seguridad, Campamentos, Clínica y Sindicato',
    subtitle: 'Áreas técnicas con acceso estrictamente delimitado a su dominio de trabajo.',
    accent: 'border-indigo-400 bg-indigo-50/40',
  },
  {
    id: 'OPERACION_EXTERNO',
    title: 'Nivel Operativo de Campo y Externos · Choferes, Caseta y Contratistas',
    subtitle: 'Portales simplificados y aislados para operación en campo y empresas contratistas.',
    accent: 'border-zinc-400 bg-zinc-50',
  },
]

export default function JerarquiasPage() {
  const router = useRouter()
  const { setTestLevel, isTestModeActive, activeTestLevel, canUseTestMode } = useAuth()

  const [activeTab, setActiveTab] = useState<'piramide' | 'matriz' | 'preview'>('piramide')
  const [selectedHierarchyId, setSelectedHierarchyId] = useState<string>('JEFE_DEPARTAMENTO')
  const [perfiles, setPerfiles] = useState<any[]>([])
  const [loadingUsers, setLoadingUsers] = useState(true)

  // Filtros de matriz
  const [matrixSearch, setMatrixSearch] = useState('')
  const [matrixGroupFilter, setMatrixGroupFilter] = useState('TODOS')

  // Estado del simulador de bloqueo (Tab 3)
  const [previewHierarchyId, setPreviewHierarchyId] = useState<string>('MEDICO')
  const [previewModulePath, setPreviewModulePath] = useState<string>('/usuarios')

  useEffect(() => {
    const loadPerfiles = async () => {
      setLoadingUsers(true)
      try {
        const { data } = await supabase
          .from('perfiles')
          .select('id, nombre_completo, rol, email, cat_departamentos(departamento)')
          .order('nombre_completo')
        if (data) setPerfiles(data)
      } catch (err) {
        console.error('Error cargando perfiles para jerarquías:', err)
      } finally {
        setLoadingUsers(false)
      }
    }
    loadPerfiles()
  }, [])

  // Agrupar usuarios reales por nivel jerárquico
  const usersByHierarchy = useMemo(() => {
    const map: Record<string, any[]> = {}
    HIERARCHY_DEFINITIONS.forEach((h) => {
      map[h.id] = []
    })
    perfiles.forEach((p) => {
      const meta = getHierarchyMeta(p.rol)
      if (!map[meta.id]) map[meta.id] = []
      map[meta.id].push(p)
    })
    return map
  }, [perfiles])

  const selectedHierarchy: HierarchyDefinition = useMemo(() => {
    return HIERARCHY_DEFINITIONS.find((h) => h.id === selectedHierarchyId) || HIERARCHY_DEFINITIONS[0]
  }, [selectedHierarchyId])

  const selectedModules = useMemo(() => {
    return getModulesForRole(selectedHierarchy.rolPrincipal)
  }, [selectedHierarchy])

  const previewHierarchy = useMemo(() => {
    return HIERARCHY_DEFINITIONS.find((h) => h.id === previewHierarchyId) || HIERARCHY_DEFINITIONS[6]
  }, [previewHierarchyId])

  const previewRestrictedList = useMemo(() => {
    return getModulesForRole(previewHierarchy.rolPrincipal).restrictedModules
  }, [previewHierarchy])

  useEffect(() => {
    if (previewRestrictedList.length > 0 && !previewRestrictedList.some((m) => m.path === previewModulePath)) {
      setPreviewModulePath(previewRestrictedList[0].path)
    }
  }, [previewRestrictedList, previewModulePath])

  const previewEvaluation = useMemo(() => {
    return evaluateRouteAccess(previewHierarchy.rolPrincipal, previewModulePath)
  }, [previewHierarchy, previewModulePath])

  const moduleGroups = useMemo(() => {
    return Array.from(new Set(SYSTEM_MODULES.map((m) => m.group)))
  }, [])

  const filteredMatrixModules = useMemo(() => {
    return SYSTEM_MODULES.filter((m) => {
      if (matrixGroupFilter !== 'TODOS' && m.group !== matrixGroupFilter) return false
      if (matrixSearch.trim()) {
        const q = matrixSearch.toLowerCase()
        return (
          m.name.toLowerCase().includes(q) ||
          m.path.toLowerCase().includes(q) ||
          m.group.toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [matrixSearch, matrixGroupFilter])

  const handleSimulateHierarchy = (hierarchy: HierarchyDefinition, targetPath?: string) => {
    if (!canUseTestMode) return
    setTestLevel(hierarchy.testLevelId)
    router.push(targetPath || hierarchy.defaultHome)
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* Encabezado Principal */}
      <div className="bg-zinc-950 text-white p-6 rounded-3xl shadow-xl border border-zinc-800 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-amber-400 text-xs font-black uppercase tracking-widest mb-1">
              <Network className="w-4 h-4" /> Gobierno de Accesos · Grupo Minero Bacís
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Visualización de Jerarquías, Pantallas y Control de Acceso
            </h1>
            <p className="text-zinc-400 text-xs sm:text-sm mt-1 max-w-3xl">
              Explora los 11 niveles jerárquicos del sistema, revisa exactamente qué pantallas puede ver cada rol y comprueba el aviso institucional de &ldquo;Comunicarse a RH&rdquo; en áreas restringidas.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            <div className="bg-zinc-900 border border-zinc-800 px-4 py-2 rounded-2xl text-center">
              <div className="text-xl font-black text-amber-400">{HIERARCHY_DEFINITIONS.length}</div>
              <div className="text-[10px] font-bold text-zinc-400 uppercase">Jerarquías</div>
            </div>
            <div className="bg-zinc-900 border border-zinc-800 px-4 py-2 rounded-2xl text-center">
              <div className="text-xl font-black text-emerald-400">{SYSTEM_MODULES.length}</div>
              <div className="text-[10px] font-bold text-zinc-400 uppercase">Pantallas</div>
            </div>
            <div className="bg-zinc-900 border border-zinc-800 px-4 py-2 rounded-2xl text-center">
              <div className="text-xl font-black text-cyan-400">{loadingUsers ? '...' : perfiles.length}</div>
              <div className="text-[10px] font-bold text-zinc-400 uppercase">Usuarios</div>
            </div>
          </div>
        </div>

        {/* Pestañas */}
        <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-zinc-800">
          <button
            type="button"
            onClick={() => setActiveTab('piramide')}
            className={`px-4 py-2.5 rounded-xl font-black text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'piramide'
                ? 'bg-amber-500 text-black shadow-lg shadow-amber-500/20'
                : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-700'
            }`}
          >
            <Layers className="w-4 h-4" />
            🏛️ 1. Organigrama de Jerarquías
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('matriz')}
            className={`px-4 py-2.5 rounded-xl font-black text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'matriz'
                ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/20'
                : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-700'
            }`}
          >
            <Grid className="w-4 h-4" />
            📊 2. Matriz Pantallas × Jerarquía
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('preview')}
            className={`px-4 py-2.5 rounded-xl font-black text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'preview'
                ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/20'
                : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-700'
            }`}
          >
            <ShieldAlert className="w-4 h-4" />
            🔒 3. Proceso y Aviso &ldquo;Comunícate a RH&rdquo;
          </button>

          {isTestModeActive && (
            <button
              type="button"
              onClick={() => setTestLevel('REAL_SESSION')}
              className="ml-auto px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Salir de Simulación ({activeTestLevel.shortLabel})
            </button>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: ORGANIGRAMA / PIRÁMIDE DE JERARQUÍAS + DETALLE                 */}
      {/* ===================================================================== */}
      {activeTab === 'piramide' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Izquierda: Pirámide de 4 niveles */}
          <div className="xl:col-span-7 space-y-5">
            {TIER_GROUPS.map((tg) => {
              const items = HIERARCHY_DEFINITIONS.filter((h) => h.group === tg.id)
              return (
                <div key={tg.id} className={`rounded-3xl border-2 p-4 sm:p-5 space-y-3 ${tg.accent}`}>
                  <div>
                    <h2 className="text-sm sm:text-base font-black text-zinc-900">{tg.title}</h2>
                    <p className="text-xs text-zinc-600">{tg.subtitle}</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {items.map((h) => {
                      const isSelected = h.id === selectedHierarchy.id
                      const cls = getHierarchyBadgeClasses(h.badgeColor)
                      const { allowedModules, restrictedModules } = getModulesForRole(h.rolPrincipal)
                      const userCount = (usersByHierarchy[h.id] || []).length

                      return (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => setSelectedHierarchyId(h.id)}
                          className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer bg-white space-y-2.5 ${
                            isSelected
                              ? 'border-zinc-950 shadow-lg ring-2 ring-amber-400/60'
                              : 'border-zinc-200 hover:border-zinc-400 shadow-xs'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className={`px-2.5 py-1 rounded-lg text-[11px] font-black ${cls.solid}`}>
                              {h.iconEmoji} Nivel {h.tier}
                            </span>
                            <span className="text-[11px] font-black bg-zinc-100 text-zinc-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                              <Users className="w-3 h-3" /> {userCount}
                            </span>
                          </div>

                          <div>
                            <div className="font-black text-zinc-900 text-sm leading-snug">{h.rolPrincipal}</div>
                            <div className="text-[11px] text-zinc-500 line-clamp-2 mt-0.5">{h.description}</div>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-zinc-100 text-[11px] font-black">
                            <span className="text-emerald-700">✅ {allowedModules.length} pantallas</span>
                            <span className="text-rose-600">🔒 {restrictedModules.length} bloqueadas</span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Derecha: Detalle de Visualización de la Jerarquía Seleccionada */}
          <div className="xl:col-span-5 xl:sticky xl:top-4 bg-white rounded-3xl border border-zinc-200 shadow-lg overflow-hidden">
            <div className="bg-zinc-950 text-white p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className={`px-3 py-1 rounded-xl text-xs font-black ${getHierarchyBadgeClasses(selectedHierarchy.badgeColor).solid}`}>
                  {selectedHierarchy.iconEmoji} {selectedHierarchy.shortTitle}
                </span>
                <span className="text-xs font-mono text-zinc-400">
                  Portal: {selectedHierarchy.defaultHome}
                </span>
              </div>
              <h3 className="text-lg font-black leading-tight">{selectedHierarchy.fullTitle}</h3>
              <p className="text-xs text-zinc-400">{selectedHierarchy.description}</p>

              {canUseTestMode && (
                <button
                  type="button"
                  onClick={() => handleSimulateHierarchy(selectedHierarchy)}
                  className="w-full py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-amber-500/20 transition-all"
                >
                  <Eye className="w-4 h-4" />
                  👁️ Probar el Sistema con esta Jerarquía (Ver su Menú y Bloqueos)
                </button>
              )}
            </div>

            <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto">
              {/* Capacidades */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-black uppercase tracking-wider text-zinc-500">
                  Alcance de esta Jerarquía
                </div>
                <ul className="space-y-1">
                  {selectedHierarchy.capabilities.map((cap) => (
                    <li key={cap} className="text-xs font-bold text-zinc-800 flex items-start gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Usuarios reales en este nivel */}
              <div className="space-y-2">
                <div className="text-[11px] font-black uppercase tracking-wider text-zinc-500">
                  Usuarios Registrados en este Nivel ({(usersByHierarchy[selectedHierarchy.id] || []).length})
                </div>
                {(usersByHierarchy[selectedHierarchy.id] || []).length === 0 ? (
                  <div className="text-xs text-zinc-400 bg-zinc-50 border border-zinc-200 rounded-xl p-3">
                    Aún no hay cuentas asignadas a este nivel.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {(usersByHierarchy[selectedHierarchy.id] || []).slice(0, 12).map((u: any) => (
                      <span
                        key={u.id}
                        className="px-2.5 py-1 rounded-lg bg-zinc-100 border border-zinc-200 text-[11px] font-bold text-zinc-800"
                      >
                        {u.nombre_completo || u.email}
                      </span>
                    ))}
                    {(usersByHierarchy[selectedHierarchy.id] || []).length > 12 && (
                      <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 text-[11px] font-black">
                        +{(usersByHierarchy[selectedHierarchy.id] || []).length - 12} más
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Pantallas PERMITIDAS */}
              <div className="space-y-2">
                <div className="text-[11px] font-black uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Pantallas que SÍ ve ({selectedModules.allowedModules.length})
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {selectedModules.allowedModules.map((mod) => (
                    <div
                      key={mod.path}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-emerald-950 truncate">{mod.name}</div>
                        <div className="text-[10px] text-emerald-700 truncate">{mod.group}</div>
                      </div>
                      {canUseTestMode && (
                        <button
                          type="button"
                          onClick={() => handleSimulateHierarchy(selectedHierarchy, mod.path)}
                          className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-600 hover:text-white text-emerald-800 border border-emerald-300 text-[10px] font-black shrink-0 cursor-pointer transition-colors"
                        >
                          Abrir vista ➔
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Pantallas BLOQUEADAS */}
              <div className="space-y-2">
                <div className="text-[11px] font-black uppercase tracking-wider text-rose-600 flex items-center gap-1.5">
                  <Lock className="w-4 h-4" />
                  Pantallas Restringidas — Aviso &ldquo;Comunícate a RH&rdquo; ({selectedModules.restrictedModules.length})
                </div>
                {selectedModules.restrictedModules.length === 0 ? (
                  <div className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                    👑 Esta jerarquía tiene acceso completo a todas las pantallas del sistema.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-1.5">
                    {selectedModules.restrictedModules.map((mod) => (
                      <div
                        key={mod.path}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-rose-50/70 border border-rose-200 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-rose-950 truncate flex items-center gap-1.5">
                            <Lock className="w-3 h-3 text-rose-500 shrink-0" /> {mod.name}
                          </div>
                          <div className="text-[10px] text-rose-700 truncate">{mod.group}</div>
                        </div>
                        {canUseTestMode && (
                          <button
                            type="button"
                            onClick={() => handleSimulateHierarchy(selectedHierarchy, mod.path)}
                            className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-600 hover:text-white text-rose-700 border border-rose-300 text-[10px] font-black shrink-0 cursor-pointer transition-colors"
                          >
                            Probar bloqueo
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: MATRIZ COMPLETA DE PANTALLAS × JERARQUÍA                       */}
      {/* ===================================================================== */}
      {activeTab === 'matriz' && (
        <div className="bg-white rounded-3xl border border-zinc-200 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-zinc-200 flex flex-col md:flex-row gap-3 items-center justify-between bg-zinc-50">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-2.5" />
              <input
                type="text"
                value={matrixSearch}
                onChange={(e) => setMatrixSearch(e.target.value)}
                placeholder="Buscar pantalla o ruta (ej. empleados, médico, salidas, usuarios)..."
                className="w-full pl-10 pr-4 py-2 rounded-xl border border-zinc-200 bg-white text-xs font-bold"
              />
            </div>

            <select
              value={matrixGroupFilter}
              onChange={(e) => setMatrixGroupFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-zinc-200 bg-white text-xs font-bold text-zinc-800 w-full md:w-auto"
            >
              <option value="TODOS">Todas las secciones (1 - 7)</option>
              {moduleGroups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 text-[11px] font-bold text-amber-950 flex flex-wrap items-center justify-between gap-2">
            <span>
              💡 Haz clic en cualquier celda <strong className="text-emerald-700">✅</strong> o{' '}
              <strong className="text-rose-700">🔒</strong> para simular en vivo cómo ve esa pantalla esa jerarquía.
            </span>
            <div className="flex items-center gap-3">
              <span className="text-emerald-700 font-black">✅ Acceso permitido</span>
              <span className="text-rose-600 font-black">🔒 Bloqueado (Aviso RH)</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-zinc-200 text-xs">
              <thead className="bg-zinc-950 text-white">
                <tr>
                  <th className="px-4 py-3 text-left font-black uppercase tracking-wider sticky left-0 bg-zinc-950 z-10 min-w-[230px]">
                    Pantalla / Módulo
                  </th>
                  {HIERARCHY_DEFINITIONS.map((h) => (
                    <th key={h.id} className="px-2.5 py-3 text-center font-black min-w-[92px]">
                      <div className="text-base leading-none">{h.iconEmoji}</div>
                      <div className="text-[10px] text-amber-400 mt-1">N{h.tier}</div>
                      <div className="text-[9px] text-zinc-300 font-semibold leading-tight mt-0.5 line-clamp-2">
                        {h.rolPrincipal}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredMatrixModules.map((mod) => (
                  <tr key={mod.path} className="hover:bg-zinc-50">
                    <td className="px-4 py-2.5 sticky left-0 bg-white border-r border-zinc-100 z-10">
                      <div className="font-black text-zinc-900">{mod.name}</div>
                      <div className="text-[10px] text-zinc-500 flex items-center gap-1.5">
                        <span>{mod.group}</span>
                        <span className="font-mono text-zinc-400">({mod.path})</span>
                      </div>
                    </td>
                    {HIERARCHY_DEFINITIONS.map((h) => {
                      const allowed = roleMatchesAllowed(h.rolPrincipal, mod.allowedRoles)
                      return (
                        <td key={h.id} className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleSimulateHierarchy(h, mod.path)}
                            title={
                              allowed
                                ? `Simular ${h.rolPrincipal} abriendo ${mod.name} (Permitido)`
                                : `Simular ${h.rolPrincipal} intentando abrir ${mod.name} (Bloqueado -> Aviso RH)`
                            }
                            className={`w-9 h-8 rounded-xl inline-flex items-center justify-center font-black transition-all cursor-pointer border ${
                              allowed
                                ? 'bg-emerald-50 hover:bg-emerald-500 text-emerald-700 hover:text-white border-emerald-200'
                                : 'bg-rose-50 hover:bg-rose-600 text-rose-500 hover:text-white border-rose-200'
                            }`}
                          >
                            {allowed ? <Check className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: FLUJO DE SEGURIDAD Y VISTA PREVIA DEL AVISO "COMUNÍCATE A RH"  */}
      {/* ===================================================================== */}
      {activeTab === 'preview' && (
        <div className="space-y-6">
          {/* Proceso en 3 pasos */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-3xl border border-zinc-200 p-5 space-y-2 shadow-xs">
              <div className="w-9 h-9 rounded-xl bg-amber-500 text-black font-black flex items-center justify-center">
                1
              </div>
              <h3 className="font-black text-zinc-900 text-sm">Menú y Barra Inteligentes</h3>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Cada usuario ve en su barra lateral y barra superior únicamente las pantallas que corresponden a su jerarquía (con su insignia de nivel visible en todo momento).
              </p>
            </div>

            <div className="bg-white rounded-3xl border border-zinc-200 p-5 space-y-2 shadow-xs">
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white font-black flex items-center justify-center">
                2
              </div>
              <h3 className="font-black text-zinc-900 text-sm">Escudo de Ruta en Tiempo Real</h3>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Si un usuario intenta entrar por enlace directo o URL a un área que no corresponde a su nivel (ej. un Chofer a Empleados o un Médico a Usuarios), el sistema intercepta la ruta antes de mostrar información.
              </p>
            </div>

            <div className="bg-white rounded-3xl border border-zinc-200 p-5 space-y-2 shadow-xs">
              <div className="w-9 h-9 rounded-xl bg-rose-600 text-white font-black flex items-center justify-center">
                3
              </div>
              <h3 className="font-black text-zinc-900 text-sm">Aviso Institucional a RH</h3>
              <p className="text-xs text-zinc-600 leading-relaxed">
                En lugar de un error técnico, el usuario ve una pantalla clara explicando su jerarquía actual, el área bloqueada y la indicación de comunicarse a Recursos Humanos, más botones a sus áreas autorizadas.
              </p>
            </div>
          </div>

          {/* Controles de vista previa en vivo */}
          <div className="bg-white rounded-3xl border border-zinc-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-100 pb-4">
              <div>
                <h2 className="text-base font-black text-zinc-900 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-rose-600" />
                  Vista Previa Interactiva del Mensaje de Restricción
                </h2>
                <p className="text-xs text-zinc-500">
                  Elige cualquier jerarquía y cualquier área restringida para ver exactamente el mensaje que recibirá ese usuario.
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-zinc-500 mb-1">
                    Jerarquía del Usuario
                  </label>
                  <select
                    value={previewHierarchyId}
                    onChange={(e) => setPreviewHierarchyId(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-zinc-200 bg-zinc-50 text-xs font-bold"
                  >
                    {HIERARCHY_DEFINITIONS.filter((h) => h.tier > 0).map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.iconEmoji} {h.shortTitle}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-zinc-500 mb-1">
                    Área Restringida que Intenta Ver
                  </label>
                  <select
                    value={previewModulePath}
                    onChange={(e) => setPreviewModulePath(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-zinc-200 bg-zinc-50 text-xs font-bold"
                  >
                    {previewRestrictedList.map((m) => (
                      <option key={m.path} value={m.path}>
                        🔒 {m.name} ({m.path})
                      </option>
                    ))}
                  </select>
                </div>

                {canUseTestMode && (
                  <button
                    type="button"
                    onClick={() => handleSimulateHierarchy(previewHierarchy, previewModulePath)}
                    className="self-end px-4 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 text-amber-400 font-black text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    Probar en Vivo <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="bg-zinc-100/80 rounded-2xl p-2 sm:p-4 border border-zinc-200">
              <AccessRestrictedView
                previewEvaluation={previewEvaluation}
                previewUserName={`Usuario Ejemplo (${previewHierarchy.rolPrincipal})`}
                previewDepartment={previewHierarchy.groupLabel}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
