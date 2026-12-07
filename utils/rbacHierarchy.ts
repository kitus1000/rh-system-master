/**
 * Matriz Centralizada de Jerarquías, Permisos y Visualización por Pantalla
 * Grupo Minero Bacís S.A. de C.V. — Fuente única de verdad para Menú, Rutas y Mapa Visual.
 */

export type HierarchyTierGroup =
  | 'DIRECCION_RH'
  | 'JEFATURAS'
  | 'ESPECIALISTAS'
  | 'OPERACION_EXTERNO'

export interface HierarchyDefinition {
  id: string
  tier: number
  group: HierarchyTierGroup
  groupLabel: string
  rolPrincipal: string
  matchedRoles: string[]
  shortTitle: string
  fullTitle: string
  badgeColor: 'amber' | 'indigo' | 'emerald' | 'orange' | 'teal' | 'rose' | 'purple' | 'cyan' | 'slate' | 'zinc'
  iconEmoji: string
  defaultHome: string
  testLevelId: string
  description: string
  canUseTestMode: boolean
  capabilities: string[]
}

export interface SystemModuleRule {
  path: string
  name: string
  group: string
  groupOrder: number
  description: string
  allowedRoles: string[]
  /** Rutas exactas o subrutas bloqueadas para roles específicos (ej. /empleados/nuevo para Jefe de Depto) */
  deniedSubpathsByRole?: Record<string, string[]>
  /** Etiqueta de alcance por rol (ej. 'Solo su departamento') */
  scopeByRole?: Record<string, string>
}

export const SUPER_ADMIN_ROLES = ['Administrativo', 'Administrador', 'Recursos Humanos', 'Sistemas']
export const ALL_RH_AND_ADMIN_ROLES = [
  ...SUPER_ADMIN_ROLES,
  'Jefe de RH Unidad',
  'Superintendente de RH Corporativo',
]
export const ALL_LEADERS_AND_RH = [
  ...ALL_RH_AND_ADMIN_ROLES,
  'Superintendente',
  'Jefe de Departamento',
  'Supervisor',
]

export const HIERARCHY_DEFINITIONS: HierarchyDefinition[] = [
  {
    id: 'SUPER_ADMIN_RH',
    tier: 0,
    group: 'DIRECCION_RH',
    groupLabel: 'Dirección General y RH Global',
    rolPrincipal: 'Administrativo',
    matchedRoles: ['Administrativo', 'Administrador', 'Recursos Humanos', 'Sistemas'],
    shortTitle: 'Nivel 0 · Super Admin / RH Global',
    fullTitle: 'Dirección General / Recursos Humanos Global / Sistemas',
    badgeColor: 'amber',
    iconEmoji: '👑',
    defaultHome: '/dashboard',
    testLevelId: 'REAL_SESSION',
    description:
      'Control total del sistema: configuración de empresa, usuarios, catálogos, mapa de jerarquías, nómina, clínica, logística y todas las bandejas de autorización.',
    canUseTestMode: true,
    capabilities: [
      'Acceso total a los 7 módulos del sistema',
      'Alta/baja de usuarios, jerarquías y configuración',
      'Supervisión y simulación Multi-Vista de cualquier nivel',
    ],
  },
  {
    id: 'RH_CORPORATIVO',
    tier: 1,
    group: 'DIRECCION_RH',
    groupLabel: 'Dirección General y RH Global',
    rolPrincipal: 'Superintendente de RH Corporativo',
    matchedRoles: ['Superintendente de RH Corporativo'],
    shortTitle: 'Nivel 1 · Supt. RH Corporativo',
    fullTitle: 'Superintendente de Recursos Humanos Corporativo',
    badgeColor: 'indigo',
    iconEmoji: '🏛️',
    defaultHome: '/autorizaciones',
    testLevelId: 'NIVEL_2_RH_CORPORATIVO',
    description:
      'Autorización corporativa etapa 2 en escalafón/vacantes, supervisión estratégica de personal, contratistas, clínica, logística y consulta del mapa de jerarquías.',
    canUseTestMode: true,
    capabilities: [
      'Autorización corporativa 2ª instancia',
      'Supervisión de personal, contratistas, campamentos y logística',
      'Consulta de usuarios y mapa de jerarquías (sin config. técnica)',
    ],
  },
  {
    id: 'RH_UNIDAD',
    tier: 2,
    group: 'DIRECCION_RH',
    groupLabel: 'Dirección General y RH Global',
    rolPrincipal: 'Jefe de RH Unidad',
    matchedRoles: ['Jefe de RH Unidad'],
    shortTitle: 'Nivel 2 · Jefe de RH Unidad',
    fullTitle: 'Jefe de Recursos Humanos Unidad El Herrero',
    badgeColor: 'amber',
    iconEmoji: '🏢',
    defaultHome: '/autorizaciones',
    testLevelId: 'NIVEL_1_RH_UNIDAD',
    description:
      'Operación integral de Capital Humano en unidad: validación de contratistas, credenciales QR, escalafón paso 1, pre-nómina, campamentos, clínica y logística.',
    canUseTestMode: true,
    capabilities: [
      'Gestión de personal, pre-nómina y credenciales QR',
      'Validación RH de contratistas, campamentos y pases médicos',
      'Control de salidas vehiculares y mapa de jerarquías',
    ],
  },
  {
    id: 'JEFE_DEPARTAMENTO',
    tier: 3,
    group: 'JEFATURAS',
    groupLabel: 'Jefaturas de Área y Operaciones',
    rolPrincipal: 'Jefe de Departamento',
    matchedRoles: ['Superintendente', 'Jefe de Departamento', 'Supervisor'],
    shortTitle: 'Nivel 3 · Jefe de Departamento / Supt.',
    fullTitle: 'Superintendente / Jefe de Departamento / Supervisor de Área',
    badgeColor: 'emerald',
    iconEmoji: '⛏️',
    defaultHome: '/mi-departamento',
    testLevelId: 'NIVEL_3A_JEFE_MINA',
    description:
      'Administra su departamento (Mina, Planta, Mantenimiento, etc.): autoriza vacaciones, escalafón, contratistas de su área y salidas vehiculares. Sin acceso a clínica médica, usuarios ni configuración.',
    canUseTestMode: false,
    capabilities: [
      'Gestión de su departamento, solicitudes y 1ª firma de permisos',
      'Autorización de contratistas, escalafón y salidas de camionetas',
      'Restringido: Clínica Médica, Usuarios, Catálogos y Configuración',
    ],
  },
  {
    id: 'SEGURIDAD_INDUSTRIAL',
    tier: 4,
    group: 'ESPECIALISTAS',
    groupLabel: 'Áreas Especializadas y Sindicato',
    rolPrincipal: 'Seguridad Industrial',
    matchedRoles: ['Seguridad Industrial', 'Seguridad'],
    shortTitle: 'Nivel 4 · Seguridad Industrial (HSE)',
    fullTitle: 'Coordinación de Seguridad Industrial y Medio Ambiente (HSE)',
    badgeColor: 'orange',
    iconEmoji: '🛡️',
    defaultHome: '/seguridad',
    testLevelId: 'NIVEL_4_SEGURIDAD',
    description:
      'Enfocado en inducciones HSE, liberación DC-3 / EPP y aprobación del factor Seguridad en ingresos de contratistas.',
    canUseTestMode: false,
    capabilities: [
      'Módulo de Inducciones de Seguridad Industrial',
      'Bandeja de Autorizaciones (Factor HSE en Contratistas)',
      'Restringido: Nómina, Clínica, Logística, Usuarios y Config.',
    ],
  },
  {
    id: 'CAMPAMENTO_COMEDOR',
    tier: 5,
    group: 'ESPECIALISTAS',
    groupLabel: 'Áreas Especializadas y Sindicato',
    rolPrincipal: 'Encargado de Campamento y Comedor',
    matchedRoles: ['Encargado de Campamento y Comedor'],
    shortTitle: 'Nivel 5 · Campamentos y Comedor',
    fullTitle: 'Encargado de Campamentos, Lockers y Comedor',
    badgeColor: 'teal',
    iconEmoji: '🏕️',
    defaultHome: '/campamentos',
    testLevelId: 'NIVEL_5_CAMPAMENTO',
    description:
      'Controla asignación de camas/cuartos 3D, servicio de comedor, lockers y confirmación de cupo para contratistas.',
    canUseTestMode: false,
    capabilities: [
      'Campamentos y Camas 3D, Lockers QR y Comedor',
      'Bandeja de Autorizaciones (Factor Campamento)',
      'Restringido: Personal/Nómina, Clínica, Logística y Administración',
    ],
  },
  {
    id: 'MEDICO',
    tier: 6,
    group: 'ESPECIALISTAS',
    groupLabel: 'Áreas Especializadas y Sindicato',
    rolPrincipal: 'Jefe Médico',
    matchedRoles: ['Jefe Médico', 'Médico'],
    shortTitle: 'Nivel 6 · Servicio Médico / Clínica',
    fullTitle: 'Jefe Médico y Médicos de Clínica Unidad Bacís',
    badgeColor: 'rose',
    iconEmoji: '🩺',
    defaultHome: '/medico/consultas',
    testLevelId: 'NIVEL_6_MEDICO',
    description:
      'Opera exclusivamente el ecosistema clínico: consultas, recetas, farmacia, pacientes/beneficiarios, pases médicos, pase de hotel, bot médico y ausencias.',
    canUseTestMode: false,
    capabilities: [
      'Consultas, Pases Médicos, Pase de Hotel, Pacientes y Farmacia',
      'Portal de Ausencias, Bot WhatsApp Médico y Chat Interno',
      'Restringido: Empleados, Nómina, Contratistas, Logística y Config.',
    ],
  },
  {
    id: 'SINDICATO',
    tier: 7,
    group: 'ESPECIALISTAS',
    groupLabel: 'Áreas Especializadas y Sindicato',
    rolPrincipal: 'Sindicato',
    matchedRoles: ['Sindicato'],
    shortTitle: 'Nivel 7 · Sindicato Secc. 45',
    fullTitle: 'Comité Ejecutivo Local S.N.T.M.M.S.S.R.M. Secc. 45',
    badgeColor: 'purple',
    iconEmoji: '🤝',
    defaultHome: '/movimientos-sindicato',
    testLevelId: 'NIVEL_7_SINDICATO',
    description:
      'Seguimiento exclusivo a convocatorias de escalafón (Art. 116 C.C.T.), inscripción de postulantes sindicalizados, autorizaciones y muro interno.',
    canUseTestMode: false,
    capabilities: [
      'Escalafón, Vacantes y Movimientos Sindicales',
      'Bandeja de Autorizaciones y Chat / Muro Interno',
      'Restringido: Nómina, Contratistas, Campamentos, Clínica y Admin',
    ],
  },
  {
    id: 'CHOFER',
    tier: 8,
    group: 'OPERACION_EXTERNO',
    groupLabel: 'Operación en Campo y Externos',
    rolPrincipal: 'Chofer',
    matchedRoles: ['Chofer'],
    shortTitle: 'Nivel 8 · Chofer Operador',
    fullTitle: 'Chofer Operador de Transporte y Logística',
    badgeColor: 'cyan',
    iconEmoji: '🚌',
    defaultHome: '/logistica/choferes',
    testLevelId: 'NIVEL_8_CHOFER',
    description:
      'Opera rutas con escáner QR de pasajeros, confirmación de salidas Durango-Bacis, revisión de vale de diésel y reporte de novedades en camino.',
    canUseTestMode: false,
    capabilities: [
      'Portal Choferes QR, Bitácora de Pasajeros y Viajes Programados',
      'Salidas, Firmas y Diésel (Confirmar salida y reporte en ruta)',
      'Restringido: Capital Humano, Clínica, Campamentos y Admin',
    ],
  },
  {
    id: 'CASETA',
    tier: 9,
    group: 'OPERACION_EXTERNO',
    groupLabel: 'Operación en Campo y Externos',
    rolPrincipal: 'Caseta',
    matchedRoles: ['Caseta', 'Seguridad Patrimonial'],
    shortTitle: 'Nivel 9 · Caseta / Vigilancia',
    fullTitle: 'Caseta de Vigilancia y Seguridad Patrimonial',
    badgeColor: 'slate',
    iconEmoji: '🚧',
    defaultHome: '/caseta',
    testLevelId: 'NIVEL_9_CASETA',
    description:
      'Control físico en accesos de mina: escaneo de credenciales QR de contratistas y validación de códigos de salida/entrada vehicular.',
    canUseTestMode: false,
    capabilities: [
      'Escáner QR de Caseta (Entradas y Salidas de Contratistas)',
      'Consulta de Códigos de Salida Vehicular (SAL/ENT)',
      'Restringido: Todos los módulos administrativos, médicos y de RH',
    ],
  },
  {
    id: 'CONTRATISTA',
    tier: 10,
    group: 'OPERACION_EXTERNO',
    groupLabel: 'Operación en Campo y Externos',
    rolPrincipal: 'Contratista',
    matchedRoles: ['Contratista'],
    shortTitle: 'Nivel 10 · Contratista Externo',
    fullTitle: 'Empresa Contratista Externa (Portal Aislado)',
    badgeColor: 'zinc',
    iconEmoji: '👷',
    defaultHome: '/contratistas-portal',
    testLevelId: 'NIVEL_10_CONTRATISTA',
    description:
      'Acceso estrictamente aislado a su portal externo para subir documentación IMSS/SUA/SAT y gestionar solicitudes de ingreso de su personal.',
    canUseTestMode: false,
    capabilities: [
      'Portal Externo de Contratista (alta de personal y PDFs)',
      'Mi Perfil (cambio de contraseña)',
      'Restringido: Todo el sistema interno de Minas de Bacís',
    ],
  },
]

export const SYSTEM_MODULES: SystemModuleRule[] = [
  // 1. Mando y Mi Área
  {
    path: '/dashboard',
    name: 'Panel General (Mapa)',
    group: '1. Mando y Mi Área',
    groupOrder: 1,
    description: 'Tablero ejecutivo, indicadores generales y mapa de flujos.',
    allowedRoles: ALL_LEADERS_AND_RH,
  },
  {
    path: '/inicio',
    name: 'Escritorio de Aplicaciones',
    group: '1. Mando y Mi Área',
    groupOrder: 1,
    description: 'Lanzador rápido de aplicaciones autorizadas por perfil.',
    allowedRoles: [...ALL_LEADERS_AND_RH, 'Médico', 'Jefe Médico'],
  },
  {
    path: '/mi-departamento',
    name: 'Mi Departamento (Área)',
    group: '1. Mando y Mi Área',
    groupOrder: 1,
    description: 'Plantilla, contratistas y pases médicos filtrados a tu área.',
    allowedRoles: ALL_LEADERS_AND_RH,
    scopeByRole: { 'Jefe de Departamento': 'Solo su departamento' },
  },
  {
    path: '/empleados/duplicados',
    name: 'Depurar Duplicados / Deptos',
    group: '1. Mando y Mi Área',
    groupOrder: 1,
    description: 'Herramienta RH para unificar registros duplicados de empleados.',
    allowedRoles: ALL_RH_AND_ADMIN_ROLES,
  },
  {
    path: '/integracion-rh',
    name: 'Centro Integrado RH 360°',
    group: '1. Mando y Mi Área',
    groupOrder: 1,
    description: 'Sincronización central entre clínica, choferes, comedor y RH.',
    allowedRoles: ALL_RH_AND_ADMIN_ROLES,
  },
  {
    path: '/chat',
    name: 'Chat y Muro Interno',
    group: '1. Mando y Mi Área',
    groupOrder: 1,
    description: 'Avisos institucionales, alertas de salidas y mensajes internos.',
    allowedRoles: [...ALL_LEADERS_AND_RH, 'Sindicato', 'Médico', 'Jefe Médico'],
  },
  {
    path: '/whatsapp-bot',
    name: 'Bot WhatsApp Médico',
    group: '1. Mando y Mi Área',
    groupOrder: 1,
    description: 'Automatización y configuración del bot de WhatsApp clínico.',
    allowedRoles: [...ALL_RH_AND_ADMIN_ROLES, 'Médico', 'Jefe Médico'],
  },
  {
    path: '/mi-perfil',
    name: 'Mi Perfil',
    group: '1. Mando y Mi Área',
    groupOrder: 1,
    description: 'Datos de cuenta y cambio de contraseña del usuario.',
    allowedRoles: [
      ...ALL_LEADERS_AND_RH,
      'Médico',
      'Jefe Médico',
      'Sindicato',
      'Chofer',
      'Encargado de Campamento y Comedor',
      'Contratista',
      'Seguridad Industrial',
      'Seguridad',
      'Caseta',
      'Seguridad Patrimonial',
    ],
  },

  // 2. Personal y Sindicato
  {
    path: '/empleados',
    name: 'Directorio de Empleados',
    group: '2. Personal y Sindicato',
    groupOrder: 2,
    description: 'Padrón maestro de trabajadores, expedientes y adscripciones.',
    allowedRoles: ALL_LEADERS_AND_RH,
    deniedSubpathsByRole: { 'Jefe de Departamento': ['/empleados/nuevo'] },
    scopeByRole: { 'Jefe de Departamento': 'Solo consulta / su área' },
  },
  {
    path: '/empleados/credenciales',
    name: 'Credenciales QR Personal',
    group: '2. Personal y Sindicato',
    groupOrder: 2,
    description: 'Generación e impresión de gafetes QR de trabajadores.',
    allowedRoles: ALL_LEADERS_AND_RH,
  },
  {
    path: '/movimientos-sindicato',
    name: 'Escalafón, Vacantes y Sindicato',
    group: '2. Personal y Sindicato',
    groupOrder: 2,
    description: 'Convocatorias Art. 116 C.C.T., postulantes y movimientos.',
    allowedRoles: [...ALL_LEADERS_AND_RH, 'Sindicato'],
  },
  {
    path: '/solicitudes',
    name: 'Solicitudes y Permisos',
    group: '2. Personal y Sindicato',
    groupOrder: 2,
    description: 'Registro de vacaciones, permisos e incidencias del personal.',
    allowedRoles: ALL_LEADERS_AND_RH,
  },
  {
    path: '/autorizaciones',
    name: 'Bandeja Autorizaciones Multi-Nivel',
    group: '2. Personal y Sindicato',
    groupOrder: 2,
    description: 'Firmas y vistos buenos filtrados según el nivel jerárquico.',
    allowedRoles: [
      ...ALL_LEADERS_AND_RH,
      'Seguridad Industrial',
      'Seguridad',
      'Encargado de Campamento y Comedor',
      'Médico',
      'Jefe Médico',
      'Sindicato',
    ],
  },
  {
    path: '/reportes/prenomina',
    name: 'Pre-Nómina y Asistencia',
    group: '2. Personal y Sindicato',
    groupOrder: 2,
    description: 'Control de checadas, incidencias y reportes de pre-nómina.',
    allowedRoles: ALL_LEADERS_AND_RH,
  },
  {
    path: '/calendario',
    name: 'Calendario Operativo',
    group: '2. Personal y Sindicato',
    groupOrder: 2,
    description: 'Turnos, descansos y eventos operativos.',
    allowedRoles: ALL_LEADERS_AND_RH,
  },
  {
    path: '/documentos',
    name: 'Documentos y Contratos',
    group: '2. Personal y Sindicato',
    groupOrder: 2,
    description: 'Plantillas de contratos, constancias y archivo laboral.',
    allowedRoles: ALL_LEADERS_AND_RH,
  },
  {
    path: '/evaluaciones',
    name: 'Evaluaciones de Desempeño',
    group: '2. Personal y Sindicato',
    groupOrder: 2,
    description: 'Evaluación periódica del personal por departamento.',
    allowedRoles: ALL_LEADERS_AND_RH,
  },

  // 3. Inducción, Contratistas y Caseta
  {
    path: '/seguridad',
    name: '1° Seguridad (Inducciones HSE)',
    group: '3. Inducción, Contratistas y Caseta',
    groupOrder: 3,
    description: 'Cursos de inducción, DC-3 y liberación de seguridad industrial.',
    allowedRoles: [...ALL_LEADERS_AND_RH, 'Seguridad Industrial', 'Seguridad'],
  },
  {
    path: '/contratistas',
    name: '2° Gestión Contratistas',
    group: '3. Inducción, Contratistas y Caseta',
    groupOrder: 3,
    description: 'Empresas contratistas, documentación IMSS/SUA/SAT y prórrogas.',
    allowedRoles: [...ALL_LEADERS_AND_RH, 'Seguridad Industrial', 'Seguridad'],
  },
  {
    path: '/contratistas-portal',
    name: 'Portal Externo Contratista',
    group: '3. Inducción, Contratistas y Caseta',
    groupOrder: 3,
    description: 'Portal exclusivo para que empresas contratistas suban documentos.',
    allowedRoles: [...ALL_RH_AND_ADMIN_ROLES, 'Contratista'],
  },
  {
    path: '/caseta',
    name: '3° Caseta (Escáner QR)',
    group: '3. Inducción, Contratistas y Caseta',
    groupOrder: 3,
    description: 'Control de entrada/salida en caseta de vigilancia con QR.',
    allowedRoles: [...ALL_RH_AND_ADMIN_ROLES, 'Caseta', 'Seguridad Patrimonial'],
  },

  // 4. Campamento, Lockers y Comedor
  {
    path: '/campamentos',
    name: 'Campamentos y Camas 3D',
    group: '4. Campamento, Lockers y Comedor',
    groupOrder: 4,
    description: 'Gestión visual de habitaciones, camas y hospedaje en mina.',
    allowedRoles: [...ALL_LEADERS_AND_RH, 'Encargado de Campamento y Comedor'],
  },
  {
    path: '/lockers',
    name: 'Lockers y Fichas QR',
    group: '4. Campamento, Lockers y Comedor',
    groupOrder: 4,
    description: 'Planograma de casilleros, candados y fichas QR.',
    allowedRoles: [...ALL_LEADERS_AND_RH, 'Encargado de Campamento y Comedor'],
  },
  {
    path: '/comedor',
    name: 'Comedor y Platillos',
    group: '4. Campamento, Lockers y Comedor',
    groupOrder: 4,
    description: 'Control de servicios de comedor y menús diarios.',
    allowedRoles: [...ALL_LEADERS_AND_RH, 'Encargado de Campamento y Comedor'],
  },

  // 5. Clínica Médica y Salud
  {
    path: '/medico/consultas',
    name: 'Consultas Médicas',
    group: '5. Clínica Médica y Salud',
    groupOrder: 5,
    description: 'Atención médica, recetas y vinculación trabajador/beneficiario.',
    allowedRoles: [...ALL_RH_AND_ADMIN_ROLES, 'Médico', 'Jefe Médico'],
  },
  {
    path: '/medico/pases',
    name: 'Pases Médicos',
    group: '5. Clínica Médica y Salud',
    groupOrder: 5,
    description: 'Emisión y seguimiento de traslados médicos y acompañantes.',
    allowedRoles: [...ALL_RH_AND_ADMIN_ROLES, 'Médico', 'Jefe Médico'],
  },
  {
    path: '/medico/hotel',
    name: 'Pase de Hotel',
    group: '5. Clínica Médica y Salud',
    groupOrder: 5,
    description: 'Autorización de hospedaje en Durango para traslados médicos.',
    allowedRoles: [...ALL_RH_AND_ADMIN_ROLES, 'Médico', 'Jefe Médico'],
  },
  {
    path: '/medico/pacientes',
    name: 'Pacientes y Familias',
    group: '5. Clínica Médica y Salud',
    groupOrder: 5,
    description: 'Padrón de beneficiarios (esposa, hijos) y población general.',
    allowedRoles: [...ALL_RH_AND_ADMIN_ROLES, 'Médico', 'Jefe Médico'],
  },
  {
    path: '/medico/inventario',
    name: 'Inventario Farmacia',
    group: '5. Clínica Médica y Salud',
    groupOrder: 5,
    description: 'Stock de medicamentos y transferencias entre consultorios.',
    allowedRoles: [...ALL_RH_AND_ADMIN_ROLES, 'Médico', 'Jefe Médico'],
  },
  {
    path: '/medico/clinicas',
    name: 'Clínicas Externas',
    group: '5. Clínica Médica y Salud',
    groupOrder: 5,
    description: 'Catálogo de hospitales y clínicas externas en convenio.',
    allowedRoles: [...ALL_RH_AND_ADMIN_ROLES, 'Médico', 'Jefe Médico'],
  },
  {
    path: '/consulta-medica',
    name: 'Portal de Ausencias',
    group: '5. Clínica Médica y Salud',
    groupOrder: 5,
    description: 'Seguimiento de incapacidades y ausencias médicas.',
    allowedRoles: [...ALL_LEADERS_AND_RH, 'Médico', 'Jefe Médico'],
  },

  // 6. Transporte y Logística
  {
    path: '/logistica/accesos',
    name: 'Salidas, Firmas y Diésel',
    group: '6. Transporte y Logística',
    groupOrder: 6,
    description: 'Pases vehiculares con firmas, vales de diésel Durango y reporte en vivo.',
    allowedRoles: [...ALL_LEADERS_AND_RH, 'Chofer', 'Caseta', 'Seguridad Patrimonial'],
  },
  {
    path: '/transporte',
    name: 'Viajes Programados',
    group: '6. Transporte y Logística',
    groupOrder: 6,
    description: 'Programación de viajes Durango-Bacis y asignación de asientos.',
    allowedRoles: [...ALL_LEADERS_AND_RH, 'Chofer'],
  },
  {
    path: '/logistica/choferes',
    name: 'Portal Choferes & Pasaje QR',
    group: '6. Transporte y Logística',
    groupOrder: 6,
    description: 'App de choferes: escaneo QR, checklist mecánico y confirmación de salida.',
    allowedRoles: [...ALL_LEADERS_AND_RH, 'Chofer'],
  },
  {
    path: '/logistica/choferes/bitacora',
    name: 'Bitácora de Pasajeros QR',
    group: '6. Transporte y Logística',
    groupOrder: 6,
    description: 'Historial consolidado de pasajeros abordados por ruta.',
    allowedRoles: [...ALL_LEADERS_AND_RH, 'Chofer'],
  },
  {
    path: '/logistica',
    name: 'Control de Flota y Logística',
    group: '6. Transporte y Logística',
    groupOrder: 6,
    description: 'Catálogo de camionetas, transporte foráneo, local y mapa de rutas.',
    allowedRoles: ALL_LEADERS_AND_RH,
  },
  {
    path: '/logistica/reportes',
    name: 'Supervisión y Reportes Logística',
    group: '6. Transporte y Logística',
    groupOrder: 6,
    description: 'Revisión de dictámenes mecánicos y firmas de supervisión.',
    allowedRoles: ALL_LEADERS_AND_RH,
  },

  // 7. Catálogos y Administración
  {
    path: '/jerarquias',
    name: 'Mapa de Jerarquías y Accesos',
    group: '7. Catálogos y Administración',
    groupOrder: 7,
    description: 'Organigrama de niveles, matriz de pantallas y simulador de vistas.',
    allowedRoles: ALL_RH_AND_ADMIN_ROLES,
  },
  {
    path: '/catalogos',
    name: 'Catálogos (Deptos y Roles)',
    group: '7. Catálogos y Administración',
    groupOrder: 7,
    description: 'Mantenimiento de departamentos, puestos y catálogos maestros.',
    allowedRoles: SUPER_ADMIN_ROLES,
  },
  {
    path: '/usuarios',
    name: 'Usuarios y Accesos',
    group: '7. Catálogos y Administración',
    groupOrder: 7,
    description: 'Creación de cuentas, asignación de jerarquías y contraseñas.',
    allowedRoles: ALL_RH_AND_ADMIN_ROLES,
  },
  {
    path: '/configuracion',
    name: 'Configuración Empresa',
    group: '7. Catálogos y Administración',
    groupOrder: 7,
    description: 'Logotipo, nombre institucional y parámetros globales.',
    allowedRoles: SUPER_ADMIN_ROLES,
  },
  {
    path: '/acerca-de',
    name: 'Acerca del Sistema',
    group: '7. Catálogos y Administración',
    groupOrder: 7,
    description: 'Información de versión y soporte técnico.',
    allowedRoles: [
      ...ALL_LEADERS_AND_RH,
      'Sindicato',
      'Médico',
      'Jefe Médico',
      'Seguridad Industrial',
      'Seguridad',
      'Caseta',
      'Seguridad Patrimonial',
      'Encargado de Campamento y Comedor',
      'Chofer',
    ],
  },
]

export function roleMatchesAllowed(userRol: string | null | undefined, allowedRoles: string[]): boolean {
  if (!userRol) return false
  const userRolLower = userRol.toLowerCase().trim()
  return allowedRoles.some((r) => {
    const rLower = r.toLowerCase().trim()
    if (rLower === userRolLower) return true
    if (userRolLower === 'administrador' && rLower === 'administrativo') return true
    if (userRolLower === 'supervisor' && rLower === 'jefe de departamento') return true
    if (
      (userRolLower.includes('médic') || userRolLower.includes('medic') || userRolLower.includes('doctor')) &&
      (rLower.includes('médic') || rLower.includes('medic'))
    ) {
      return true
    }
    return false
  })
}

export function getHierarchyMeta(userRol?: string | null): HierarchyDefinition {
  if (!userRol) return HIERARCHY_DEFINITIONS[3] // Default safe: Jefe de Departamento
  const lower = userRol.toLowerCase().trim()

  for (const def of HIERARCHY_DEFINITIONS) {
    if (def.matchedRoles.some((mr) => mr.toLowerCase() === lower)) {
      return def
    }
  }

  if (lower.includes('admin') || lower.includes('sistemas') || lower === 'recursos humanos') {
    return HIERARCHY_DEFINITIONS[0]
  }
  if (lower.includes('corporativo')) return HIERARCHY_DEFINITIONS[1]
  if (lower.includes('rh unidad')) return HIERARCHY_DEFINITIONS[2]
  if (lower.includes('seguridad industrial') || lower === 'seguridad') return HIERARCHY_DEFINITIONS[4]
  if (lower.includes('campamento') || lower.includes('comedor')) return HIERARCHY_DEFINITIONS[5]
  if (lower.includes('médic') || lower.includes('medic') || lower.includes('doctor')) return HIERARCHY_DEFINITIONS[6]
  if (lower.includes('sindicato')) return HIERARCHY_DEFINITIONS[7]
  if (lower.includes('chofer') || lower.includes('conductor')) return HIERARCHY_DEFINITIONS[8]
  if (lower.includes('caseta') || lower.includes('patrimonial')) return HIERARCHY_DEFINITIONS[9]
  if (lower.includes('contratista')) return HIERARCHY_DEFINITIONS[10]

  return HIERARCHY_DEFINITIONS[3]
}

export function findModuleForPath(pathname: string): SystemModuleRule | null {
  if (!pathname) return null
  // Sort longest path first so /empleados/duplicados matches before /empleados,
  // /logistica/choferes/bitacora matches before /logistica/choferes and /logistica
  const sorted = [...SYSTEM_MODULES].sort((a, b) => b.path.length - a.path.length)
  for (const mod of sorted) {
    if (pathname === mod.path || pathname.startsWith(mod.path + '/')) {
      return mod
    }
  }
  return null
}

export interface RouteAccessEvaluation {
  allowed: boolean
  moduleName: string
  groupName: string
  modulePath: string
  allowedHierarchyLabels: string[]
  defaultHome: string
  userHierarchy: HierarchyDefinition
  reason: string
}

export function evaluateRouteAccess(
  userRol: string | null | undefined,
  pathname: string
): RouteAccessEvaluation {
  const userHierarchy = getHierarchyMeta(userRol)
  const matchedModule = findModuleForPath(pathname)

  if (!matchedModule) {
    // Unknown route inside dashboard: allow only Super Admin/RH, otherwise restrict cleanly
    const isAdminOrRh = roleMatchesAllowed(userRol, ALL_RH_AND_ADMIN_ROLES)
    return {
      allowed: isAdminOrRh,
      moduleName: pathname,
      groupName: 'Área Restringida',
      modulePath: pathname,
      allowedHierarchyLabels: ['Nivel 0 · Super Admin / RH Global'],
      defaultHome: userHierarchy.defaultHome,
      userHierarchy,
      reason: isAdminOrRh
        ? 'Acceso concedido.'
        : 'Esta sección no forma parte de los módulos asignados a tu jerarquía.',
    }
  }

  let allowed = roleMatchesAllowed(userRol, matchedModule.allowedRoles)

  // Check fine-grained denied subpaths (e.g. /empleados/nuevo for Jefe de Departamento)
  if (allowed && matchedModule.deniedSubpathsByRole && userRol) {
    for (const [roleKey, deniedPaths] of Object.entries(matchedModule.deniedSubpathsByRole)) {
      if (roleMatchesAllowed(userRol, [roleKey])) {
        if (deniedPaths.some((dp) => pathname === dp || pathname.startsWith(dp + '/'))) {
          allowed = false
        }
      }
    }
  }

  const allowedHierarchyLabels = HIERARCHY_DEFINITIONS.filter((h) =>
    h.matchedRoles.some((mr) => roleMatchesAllowed(mr, matchedModule.allowedRoles))
  ).map((h) => `${h.iconEmoji} ${h.shortTitle}`)

  return {
    allowed,
    moduleName: matchedModule.name,
    groupName: matchedModule.group,
    modulePath: matchedModule.path,
    allowedHierarchyLabels,
    defaultHome: userHierarchy.defaultHome,
    userHierarchy,
    reason: allowed
      ? 'Acceso autorizado para tu jerarquía.'
      : `Tu jerarquía actual (${userHierarchy.shortTitle}) no corresponde al área "${matchedModule.name}".`,
  }
}

export function getModulesForRole(userRol: string | null | undefined) {
  const allowedModules: SystemModuleRule[] = []
  const restrictedModules: SystemModuleRule[] = []

  for (const mod of SYSTEM_MODULES) {
    if (roleMatchesAllowed(userRol, mod.allowedRoles)) {
      allowedModules.push(mod)
    } else {
      restrictedModules.push(mod)
    }
  }

  return { allowedModules, restrictedModules }
}

export function getHierarchyBadgeClasses(color: HierarchyDefinition['badgeColor']) {
  const map: Record<HierarchyDefinition['badgeColor'], { bg: string; text: string; border: string; solid: string }> = {
    amber: { bg: 'bg-amber-500/15', text: 'text-amber-400', border: 'border-amber-500/40', solid: 'bg-amber-500 text-black' },
    indigo: { bg: 'bg-indigo-500/15', text: 'text-indigo-400', border: 'border-indigo-500/40', solid: 'bg-indigo-600 text-white' },
    emerald: { bg: 'bg-emerald-500/15', text: 'text-emerald-400', border: 'border-emerald-500/40', solid: 'bg-emerald-600 text-white' },
    orange: { bg: 'bg-orange-500/15', text: 'text-orange-400', border: 'border-orange-500/40', solid: 'bg-orange-500 text-black' },
    teal: { bg: 'bg-teal-500/15', text: 'text-teal-400', border: 'border-teal-500/40', solid: 'bg-teal-600 text-white' },
    rose: { bg: 'bg-rose-500/15', text: 'text-rose-400', border: 'border-rose-500/40', solid: 'bg-rose-600 text-white' },
    purple: { bg: 'bg-purple-500/15', text: 'text-purple-400', border: 'border-purple-500/40', solid: 'bg-purple-600 text-white' },
    cyan: { bg: 'bg-cyan-500/15', text: 'text-cyan-400', border: 'border-cyan-500/40', solid: 'bg-cyan-500 text-black' },
    slate: { bg: 'bg-slate-500/15', text: 'text-slate-300', border: 'border-slate-500/40', solid: 'bg-slate-600 text-white' },
    zinc: { bg: 'bg-zinc-500/15', text: 'text-zinc-300', border: 'border-zinc-500/40', solid: 'bg-zinc-700 text-white' },
  }
  return map[color] || map.amber
}
