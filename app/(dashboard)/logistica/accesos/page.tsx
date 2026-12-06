'use client'

import dynamic from 'next/dynamic'

const SalidasFirmasDieselView = dynamic(() => import('./SalidasFirmasDieselView'), {
  ssr: false,
  loading: () => (
    <div className="p-10 text-center text-zinc-500 font-bold animate-pulse">
      Cargando módulo de Salidas, Firmas y Diésel...
    </div>
  ),
})

export default function AccesosVehiculosPage() {
  return <SalidasFirmasDieselView />
}
