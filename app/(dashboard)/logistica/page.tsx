'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import ForaneoTab from './ForaneoTab'
import LocalTab from './LocalTab'
import CatalogosTab from './CatalogosTab'
import MapaTab from './MapaTab'
import { Truck, Map, CalendarRange, Navigation, ShieldCheck } from 'lucide-react'

const SalidasFirmasDieselView = dynamic(() => import('./accesos/SalidasFirmasDieselView'), {
    ssr: false,
    loading: () => (
        <div className="p-10 text-center text-zinc-500 font-bold animate-pulse">
            Cargando Salidas, Firmas y Diésel...
        </div>
    ),
})

export default function LogisticaPage() {
    const [activeTab, setActiveTab] = useState<'salidas' | 'foraneo' | 'local' | 'catalogos' | 'mapa'>('salidas')

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-bold text-zinc-900">Logística de Transporte</h1>
                <p className="text-sm text-zinc-500">Gestione salidas de camionetas con firmas y diésel (Durango ↔ Bacis), transporte foráneo y rotaciones locales</p>
            </div>

            <div className="border-b border-zinc-200 overflow-x-auto">
                <nav className="-mb-px flex space-x-6 min-w-max" aria-label="Tabs">
                    <button
                        onClick={() => setActiveTab('salidas')}
                        className={`
                            whitespace-nowrap py-4 px-1 border-b-2 font-bold text-sm flex items-center
                            ${activeTab === 'salidas'
                                ? 'border-amber-500 text-amber-600'
                                : 'border-transparent text-zinc-500 hover:text-zinc-700 hover:border-zinc-300'
                            }
                        `}
                    >
                        <ShieldCheck className="w-5 h-5 mr-2" />
                        🛻 Salidas, Firmas y Diésel (Durango-Bacis)
                    </button>
                    <button
                        onClick={() => setActiveTab('foraneo')}
                        className={`
                            whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm flex items-center
                            ${activeTab === 'foraneo'
                                ? 'border-amber-500 text-amber-600'
                                : 'border-transparent text-zinc-500 hover:text-zinc-700 hover:border-zinc-300'
                            }
                        `}
                    >
                        <Map className="w-5 h-5 mr-2" />
                        Transporte Foráneo
                    </button>
                    <button
                        onClick={() => setActiveTab('local')}
                        className={`
                            whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm flex items-center
                            ${activeTab === 'local'
                                ? 'border-amber-500 text-amber-600'
                                : 'border-transparent text-zinc-500 hover:text-zinc-700 hover:border-zinc-300'
                            }
                        `}
                    >
                        <CalendarRange className="w-5 h-5 mr-2" />
                        Transporte Local (Rotación)
                    </button>
                    <button
                        onClick={() => setActiveTab('mapa')}
                        className={`
                            whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm flex items-center
                            ${activeTab === 'mapa'
                                ? 'border-amber-500 text-amber-600'
                                : 'border-transparent text-zinc-500 hover:text-zinc-700 hover:border-zinc-300'
                            }
                        `}
                    >
                        <Navigation className="w-5 h-5 mr-2" />
                        Mapa de Rutas
                    </button>
                    <button
                        onClick={() => setActiveTab('catalogos')}
                        className={`
                            whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm flex items-center
                            ${activeTab === 'catalogos'
                                ? 'border-amber-500 text-amber-600'
                                : 'border-transparent text-zinc-500 hover:text-zinc-700 hover:border-zinc-300'
                            }
                        `}
                    >
                        <Truck className="w-5 h-5 mr-2" />
                        Catálogos (Camiones / Puntos)
                    </button>
                </nav>
            </div>

            <div className="mt-4">
                {activeTab === 'salidas' && <SalidasFirmasDieselView />}
                {activeTab === 'foraneo' && <ForaneoTab />}
                {activeTab === 'local' && <LocalTab />}
                {activeTab === 'mapa' && <MapaTab />}
                {activeTab === 'catalogos' && <CatalogosTab />}
            </div>
        </div>
    )
}
