'use client'

import { useState, useEffect } from 'react'
import dynamic from 'next/dynamic'
import { supabase } from '@/utils/supabase/client'
import { 
    Search, Mail, Phone, ShieldAlert, CheckCircle, Calendar, 
    Clock, Bus, Plane, Car, Lock, Cpu, ChevronRight, 
    Printer, X, LogOut, MapPin, User, Users, RefreshCw, AlertCircle, AlertTriangle,
    ArrowRight, Armchair, HelpCircle, HardHat, FileText, Check, ArrowLeft, Truck
} from 'lucide-react'
import Link from 'next/link'

const ChoferSalidasDurangoWidget = dynamic(
    () => import('@/app/(dashboard)/logistica/choferes/ChoferSalidasDurangoWidget'),
    {
        ssr: false,
        loading: () => <div className="p-8 text-center text-xs text-amber-400 font-bold">Cargando panel de choferes Durango-Bacis...</div>,
    }
)

export default function ReservarViajePublico() {
    // Mode: 'menu' | 'request' | 'query' | 'pass' | 'own_travel' | 'driver_salida'
    const [mode, setMode] = useState<'menu' | 'request' | 'query' | 'pass' | 'own_travel' | 'driver_salida'>('menu')
    const [savedPhone, setSavedPhone] = useState(false)
    const [loading, setLoading] = useState(false)
    const [errorMsg, setErrorMsg] = useState('')
    const [successMsg, setSuccessMsg] = useState('')

    // Request Form State
    const [requestForm, setRequestForm] = useState({
        nombre_completo: '',
        departamento: '',
        celular_whatsapp: '',
        tipo_vehiculo: 'Autobús',
        fecha_sugerida: new Date().toISOString().split('T')[0]
    })
    const [requestFolio, setRequestFolio] = useState('')

    // Query Form State
    const [queryForm, setQueryForm] = useState({
        celular_whatsapp: '',
        clave_confirmacion: ''
    })

    // Own Travel Form State
    const [ownTravelForm, setOwnTravelForm] = useState({
        nombre_completo: '',
        departamento: '',
        celular_whatsapp: '',
        fecha_viaje: new Date().toISOString().split('T')[0],
        observaciones: ''
    })

    // Boarding Pass Data
    const [passData, setPassData] = useState<any>(null)
    const [dateAvailability, setDateAvailability] = useState<{ checked: boolean; available: boolean; message: string } | null>(null)

    useEffect(() => {
        const phone = localStorage.getItem('rh_viaje_celular')
        if (phone) {
            setRequestForm(prev => ({ ...prev, celular_whatsapp: phone }))
            setQueryForm(prev => ({ ...prev, celular_whatsapp: phone }))
            setOwnTravelForm(prev => ({ ...prev, celular_whatsapp: phone }))
            setSavedPhone(true)
        }
    }, [])

    useEffect(() => {
        if (mode !== 'request' || !requestForm.fecha_sugerida || !requestForm.tipo_vehiculo) {
            setDateAvailability(null)
            return
        }

        let isMounted = true
        const checkAvailability = async () => {
            try {
                const { data, error } = await supabase
                    .from('transporte_personal_viajes')
                    .select('id_viaje, tipo_vehiculo, nombre_ruta, fecha, estado')
                    .eq('fecha', requestForm.fecha_sugerida)
                    .neq('estado', 'Cancelado')

                if (!isMounted) return

                if (error || !data) {
                    setDateAvailability(null)
                    return
                }

                const matchingTrips = data.filter(t => (t.tipo_vehiculo || '').toLowerCase() === requestForm.tipo_vehiculo.toLowerCase())
                const dateParts = requestForm.fecha_sugerida.split('-')
                const formattedDate = `${dateParts[2]}/${dateParts[1]}/${dateParts[0]}`

                if (data.length === 0) {
                    setDateAvailability({
                        checked: true,
                        available: false,
                        message: requestForm.tipo_vehiculo === 'Avioneta'
                            ? `⚠️ No hay vuelos de avioneta ni viajes programados para el ${formattedDate}.`
                            : `⚠️ No hay viajes de ${requestForm.tipo_vehiculo} programados para el ${formattedDate}.`
                    })
                } else if (matchingTrips.length === 0) {
                    setDateAvailability({
                        checked: true,
                        available: false,
                        message: requestForm.tipo_vehiculo === 'Avioneta'
                            ? `⚠️ No hay vuelos de avioneta programados para el ${formattedDate} (existen otros transportes terrestres ese día).`
                            : `⚠️ No hay viajes de ${requestForm.tipo_vehiculo} programados para el ${formattedDate}.`
                    })
                } else {
                    const tripNames = matchingTrips.map(t => t.nombre_ruta).join(', ')
                    setDateAvailability({
                        checked: true,
                        available: true,
                        message: `🟢 ${matchingTrips.length} viaje(s) de ${requestForm.tipo_vehiculo} programado(s) para esta fecha (${tripNames}).`
                    })
                }
            } catch (e) {
                if (isMounted) setDateAvailability(null)
            }
        }

        const timer = setTimeout(checkAvailability, 300)
        return () => {
            isMounted = false
            clearTimeout(timer)
        }
    }, [requestForm.fecha_sugerida, requestForm.tipo_vehiculo, mode])

    const handlePhoneChange = (value: string, formSetter: any) => {
        formSetter((prev: any) => ({ ...prev, celular_whatsapp: value }))
        localStorage.setItem('rh_viaje_celular', value)
        setSavedPhone(true)
    }

    const clearSavedPhone = (formSetter: any) => {
        localStorage.removeItem('rh_viaje_celular')
        formSetter((prev: any) => ({ ...prev, celular_whatsapp: '' }))
        setSavedPhone(false)
    }

    const handleCreateRequest = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!requestForm.nombre_completo.trim() || !requestForm.departamento.trim() || !requestForm.celular_whatsapp.trim()) {
            setErrorMsg('Por favor llena todos los campos obligatorios.')
            return
        }

        setLoading(true)
        setErrorMsg('')
        setSuccessMsg('')

        try {
            // Re-verify if a scheduled trip exists for this date & vehicle type
            const { data: scheduledTrips, error: checkError } = await supabase
                .from('transporte_personal_viajes')
                .select('id_viaje, tipo_vehiculo, fecha, estado')
                .eq('fecha', requestForm.fecha_sugerida)
                .neq('estado', 'Cancelado')

            if (checkError) {
                console.error(checkError)
            } else {
                const dateParts = requestForm.fecha_sugerida.split('-')
                const formattedDate = `${dateParts[2]}/${dateParts[1]}/${dateParts[0]}`
                const matchingTrips = (scheduledTrips || []).filter(
                    t => (t.tipo_vehiculo || '').toLowerCase() === requestForm.tipo_vehiculo.toLowerCase()
                )

                if (!scheduledTrips || scheduledTrips.length === 0) {
                    const msg = requestForm.tipo_vehiculo === 'Avioneta'
                        ? `No hay vuelos programados para la fecha seleccionada (${formattedDate}). Por favor elige otra fecha o consulta con Administración/RH.`
                        : `No hay viajes de ${requestForm.tipo_vehiculo} programados para la fecha seleccionada (${formattedDate}). Por favor selecciona otra fecha.`
                    setErrorMsg(msg)
                    setLoading(false)
                    return
                }

                if (matchingTrips.length === 0) {
                    const msg = requestForm.tipo_vehiculo === 'Avioneta'
                        ? `No hay vuelos de avioneta programados para la fecha seleccionada (${formattedDate}). Por favor elige otra fecha.`
                        : `No hay viajes de ${requestForm.tipo_vehiculo} programados para la fecha seleccionada (${formattedDate}). Por favor selecciona otra fecha.`
                    setErrorMsg(msg)
                    setLoading(false)
                    return
                }
            }

            // Clean phone number
            const cleanPhone = requestForm.celular_whatsapp.replace(/\D/g, '')

            const { data, error } = await supabase
                .from('transporte_personal_solicitudes')
                .insert([{
                    nombre_completo: requestForm.nombre_completo.trim(),
                    departamento: requestForm.departamento.trim(),
                    celular_whatsapp: cleanPhone,
                    tipo_vehiculo: requestForm.tipo_vehiculo,
                    fecha_sugerida: requestForm.fecha_sugerida,
                    estatus: 'Pendiente'
                }])
                .select('id_solicitud')
                .single()

            if (error) throw error

            if (data) {
                const folio = data.id_solicitud.substring(0, 8).toUpperCase()
                setRequestFolio(folio)
                setSuccessMsg(`¡Solicitud registrada con éxito! Tu folio de seguimiento es: ${folio}.`)
                setMode('request') // Stay on request page but show success banner
                // Reset form
                setRequestForm({
                    nombre_completo: '',
                    departamento: '',
                    celular_whatsapp: '',
                    tipo_vehiculo: 'Autobús',
                    fecha_sugerida: new Date().toISOString().split('T')[0]
                })
            }
        } catch (err: any) {
            console.error(err)
            setErrorMsg('Error al guardar la solicitud en el servidor: ' + (err.message || err))
        } finally {
            setLoading(false)
        }
    }

    const handleOwnTravelSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!ownTravelForm.nombre_completo.trim() || !ownTravelForm.departamento.trim() || !ownTravelForm.celular_whatsapp.trim()) {
            setErrorMsg('Por favor llena los campos obligatorios.')
            return
        }

        setLoading(true)
        setErrorMsg('')
        setSuccessMsg('')

        try {
            const cleanPhone = ownTravelForm.celular_whatsapp.replace(/\D/g, '')

            const { data: insertData, error } = await supabase
                .from('transporte_personal_solicitudes')
                .insert([{
                    nombre_completo: ownTravelForm.nombre_completo.trim(),
                    departamento: ownTravelForm.departamento.trim(),
                    celular_whatsapp: cleanPhone,
                    tipo_vehiculo: 'Particular',
                    estatus: 'Por cuenta propia',
                    fecha_sugerida: ownTravelForm.fecha_viaje,
                }])
                .select('id_solicitud')
                .single()

            if (error) throw error

            // Intentar guardar observaciones si la columna ya existe en la BD
            if (insertData && ownTravelForm.observaciones.trim()) {
                await supabase
                    .from('transporte_personal_solicitudes')
                    .update({ observaciones: ownTravelForm.observaciones.trim() })
                    .eq('id_solicitud', insertData.id_solicitud)
                    .then(() => {}) // ignorar error si la columna aún no existe
            }


            localStorage.setItem('rh_viaje_celular', ownTravelForm.celular_whatsapp)
            setSavedPhone(true)

            setSuccessMsg('✅ Aviso registrado. El administrador fue notificado. Recibirás un WhatsApp de confirmación a tu número.')
            setMode('own_travel')
            setOwnTravelForm({
                nombre_completo: '',
                departamento: '',
                celular_whatsapp: '',
                fecha_viaje: new Date().toISOString().split('T')[0],
                observaciones: ''
            })
        } catch (err: any) {
            console.error(err)
            setErrorMsg('Error al guardar el aviso: ' + (err.message || err))
        } finally {
            setLoading(false)
        }
    }

    const handleQueryPass = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!queryForm.celular_whatsapp.trim() || !queryForm.clave_confirmacion.trim()) {
            setErrorMsg('Llena ambos campos para consultar.')
            return
        }

        setLoading(true)
        setErrorMsg('')

        try {
            const cleanPhone = queryForm.celular_whatsapp.replace(/\D/g, '')
            const cleanClave = queryForm.clave_confirmacion.trim()

            // Query request
            const { data: solData, error: solError } = await supabase
                .from('transporte_personal_solicitudes')
                .select(`
                    *,
                    viajes:transporte_personal_viajes(nombre_ruta, fecha, hora, tipo_vehiculo)
                `)
                .eq('celular_whatsapp', cleanPhone)
                .eq('clave_confirmacion', cleanClave)
                .single()

            if (solError || !solData) {
                setErrorMsg('No se encontró ningún viaje asignado con ese número de celular y clave. Verifica tus datos o contacta al administrador.')
                setLoading(false)
                return
            }

            if (solData.estatus !== 'Asignado' || !solData.viajes) {
                setErrorMsg('Tu solicitud aún está pendiente de asignación o fue rechazada. Te enviaremos tu clave por WhatsApp en cuanto se te asigne un lugar.')
                setLoading(false)
                return
            }

            setPassData(solData)
            setMode('pass')
        } catch (err: any) {
            console.error(err)
            setErrorMsg('Error al consultar el pase de abordaje.')
        } finally {
            setLoading(false)
        }
    }

    const handlePrintPass = () => {
        window.print()
    }

    const handleCancelBooking = async () => {
        if (!passData) return
        if (!confirm("⚠️ ¿Estás seguro de que deseas cancelar esta reservación de viaje? Tu asiento se liberará y esta acción no se puede deshacer.")) return

        setLoading(true)
        try {
            // 1. Delete occupied seat
            const { error: seatErr } = await supabase
                .from('transporte_personal_asientos')
                .delete()
                .eq('id_viaje', passData.id_viaje)
                .eq('numero_asiento', passData.numero_asiento)

            if (seatErr) throw seatErr

            // 2. Mark request as Cancelled in solicitudes table
            const { error: solErr } = await supabase
                .from('transporte_personal_solicitudes')
                .update({
                    estatus: 'Cancelado',
                    clave_confirmacion: null,
                    id_viaje: null,
                    numero_asiento: null,
                    chofer_nombre: null
                })
                .eq('id_solicitud', passData.id_solicitud)

            if (solErr) throw solErr

            alert("Tu reservación ha sido cancelada con éxito y tu asiento ha sido liberado.")
            setMode('menu')
            setPassData(null)
            setQueryForm({ celular_whatsapp: '', clave_confirmacion: '' })
        } catch (err: any) {
            console.error(err)
            alert("Error al cancelar la reservación: " + (err.message || err))
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="min-h-screen bg-[#07080a] text-zinc-300 font-mono relative overflow-x-hidden flex flex-col justify-between">
            {/* Cyberpunk HUD grid overlay */}
            <div className="absolute inset-0 z-0 opacity-[0.03] pointer-events-none bg-[linear-gradient(to_right,#808080_1px,transparent_1px),linear-gradient(to_bottom,#808080_1px,transparent_1px)] bg-[size:24px_24px]" />
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-500/20 to-transparent shadow-[0_0_10px_rgba(34,211,238,0.3)] animate-pulse pointer-events-none" />

            {/* Header */}
            <header className="border-b border-zinc-900 bg-zinc-950/80 backdrop-blur-md py-4 px-6 z-10 flex justify-between items-center shrink-0">
                <div className="flex items-center gap-3">
                    <div className="h-8 w-8 rounded bg-cyan-500/20 border border-cyan-500 flex items-center justify-center text-cyan-400">
                        <HardHat className="w-5 h-5" />
                    </div>
                    <div>
                        <span className="text-[8px] text-zinc-500 font-bold uppercase tracking-widest block leading-none">SISTEMA BACIS</span>
                        <span className="text-sm font-black text-white uppercase tracking-wider block">PORTAL AUTO-SERVICIO VIAJES</span>
                    </div>
                </div>
                <div>
                    <span className="text-[9px] text-zinc-600 border border-zinc-800 px-2 py-1 rounded bg-zinc-900/40">ONLINE</span>
                </div>
            </header>

            {/* Main Area */}
            <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 md:p-8 flex items-center justify-center z-10">
                
                {/* 1. SELECTION MENU */}
                {mode === 'menu' && (
                    <div className="w-full max-w-lg space-y-6 animate-in fade-in duration-500">
                        <div className="text-center space-y-2 mb-8">
                            <h1 className="text-3xl font-black text-white uppercase tracking-wider">¿Qué deseas realizar hoy?</h1>
                            <p className="text-xs text-zinc-500">Selecciona una opción para programar tu viaje o consultar tu boleto asignado.</p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {/* Request ride option */}
                            <button
                                onClick={() => { setMode('request'); setErrorMsg(''); setSuccessMsg(''); }}
                                className="bg-zinc-900/60 hover:bg-zinc-900 border border-zinc-850 hover:border-cyan-500/50 p-6 rounded-2xl text-left transition-all duration-300 group flex flex-col justify-between h-48 relative overflow-hidden"
                            >
                                <div className="absolute top-0 right-0 w-24 h-24 bg-cyan-500/5 rounded-full blur-xl group-hover:bg-cyan-500/10 transition-all" />
                                <div className="p-3 bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 rounded-xl w-fit">
                                    <Bus className="w-6 h-6" />
                                </div>
                                <div>
                                    <h3 className="text-md font-bold text-white uppercase tracking-wider group-hover:text-cyan-400 transition-colors">1. Solicitar Viaje</h3>
                                    <p className="text-[10px] text-zinc-500 mt-1 leading-relaxed">Registra tus datos de contacto y fecha deseada. Nosotros te asignamos tu lugar.</p>
                                </div>
                            </button>

                            {/* Query ticket option */}
                            <button
                                onClick={() => { setMode('query'); setErrorMsg(''); setSuccessMsg(''); }}
                                className="bg-zinc-900/60 hover:bg-zinc-900 border border-zinc-850 hover:border-amber-500/50 p-6 rounded-2xl text-left transition-all duration-300 group flex flex-col justify-between h-48 relative overflow-hidden"
                            >
                                <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/5 rounded-full blur-xl group-hover:bg-amber-500/10 transition-all" />
                                <div className="p-3 bg-amber-500/10 border border-amber-500/20 text-amber-500 rounded-xl w-fit">
                                    <Lock className="w-6 h-6" />
                                </div>
                                <div>
                                    <h3 className="text-md font-bold text-white uppercase tracking-wider group-hover:text-amber-400 transition-colors">2. Consultar Boleto</h3>
                                    <p className="text-[10px] text-zinc-500 mt-1 leading-relaxed">Ingresa la clave que te enviamos por WhatsApp para ver tu asiento, fecha y chofer asignado.</p>
                                </div>
                            </button>

                            {/* Own travel option */}
                            <button
                                onClick={() => { setMode('own_travel'); setErrorMsg(''); setSuccessMsg(''); }}
                                className="sm:col-span-2 bg-zinc-900/60 hover:bg-zinc-900 border border-zinc-850 hover:border-emerald-500/50 p-6 rounded-2xl text-left transition-all duration-300 group flex flex-col justify-between h-44 relative overflow-hidden"
                            >
                                <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full blur-xl group-hover:bg-emerald-500/10 transition-all" />
                                <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 rounded-xl w-fit">
                                    <Car className="w-6 h-6" />
                                </div>
                                <div>
                                    <h3 className="text-md font-bold text-white uppercase tracking-wider group-hover:text-emerald-400 transition-colors">3. Viajar por mi cuenta</h3>
                                    <p className="text-[10px] text-zinc-500 mt-1 leading-relaxed">Avisa que viajarás independiente a Durango. Te confirmaremos por WhatsApp.</p>
                                </div>
                            </button>

                            {/* Driver salida Durango-Bacis option */}
                            <button
                                onClick={() => { setMode('driver_salida'); setErrorMsg(''); setSuccessMsg(''); }}
                                className="sm:col-span-2 bg-zinc-900/80 hover:bg-zinc-900 border border-amber-500/30 hover:border-amber-400 p-6 rounded-2xl text-left transition-all duration-300 group flex flex-col justify-between h-44 relative overflow-hidden"
                            >
                                <div className="absolute top-0 right-0 w-28 h-28 bg-amber-500/10 rounded-full blur-xl group-hover:bg-amber-500/20 transition-all" />
                                <div className="p-3 bg-amber-500/15 border border-amber-500/30 text-amber-400 rounded-xl w-fit">
                                    <Truck className="w-6 h-6" />
                                </div>
                                <div>
                                    <h3 className="text-md font-bold text-amber-400 uppercase tracking-wider group-hover:text-amber-300 transition-colors">4. 🛻 Salida de Camioneta / Chofer (Durango - Bacis)</h3>
                                    <p className="text-[10px] text-zinc-400 mt-1 leading-relaxed">Confirma que ya vas de salida, revisa tu vale de diésel en Durango y reporta qué show hay en el camino.</p>
                                </div>
                            </button>
                        </div>

                        <div className="mt-8 text-center pt-4 border-t border-zinc-900">
                            <Link href="/" className="text-[10px] text-zinc-600 hover:text-cyan-400 transition-colors uppercase">
                                [ Acceso Administrativo / RH ]
                            </Link>
                        </div>
                    </div>
                )}

                {/* 2. REQUEST TRAVEL FORM */}
                {mode === 'request' && (
                    <div className="w-full max-w-lg bg-zinc-900/50 border border-zinc-850 rounded-3xl p-6 sm:p-8 relative shadow-2xl animate-in zoom-in-95 duration-400">
                        <div className="absolute -top-1.5 -left-1.5 w-4 h-4 border-t-2 border-l-2 border-cyan-500" />
                        <div className="absolute -top-1.5 -right-1.5 w-4 h-4 border-t-2 border-r-2 border-cyan-500" />
                        <div className="absolute -bottom-1.5 -left-1.5 w-4 h-4 border-b-2 border-l-2 border-cyan-500" />
                        <div className="absolute -bottom-1.5 -right-1.5 w-4 h-4 border-b-2 border-r-2 border-cyan-500" />

                        <div className="flex justify-between items-center mb-6 pb-4 border-b border-zinc-850">
                            <button 
                                onClick={() => setMode('menu')}
                                className="text-xs font-bold text-zinc-500 hover:text-white flex items-center gap-1 transition-colors uppercase"
                            >
                                <ArrowLeft className="w-3.5 h-3.5" /> Atrás
                            </button>
                            <h2 className="text-md font-bold text-white uppercase tracking-wider">Nueva Solicitud de Viaje</h2>
                        </div>

                        {successMsg ? (
                            <div className="space-y-6 py-4 text-center">
                                <div className="w-12 h-12 bg-cyan-500/10 border border-cyan-500 text-cyan-400 rounded-full flex items-center justify-center mx-auto animate-bounce">
                                    <Check className="w-6 h-6" />
                                </div>
                                <div className="space-y-2">
                                    <h3 className="text-lg font-bold text-white uppercase">Registro Guardado</h3>
                                    <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
                                        {successMsg}
                                    </p>
                                    <p className="text-[10px] text-zinc-500 max-w-xs mx-auto pt-2">
                                        Te enviaremos un mensaje de WhatsApp a tu número de celular registrado cuando hayamos asignado tu transporte, indicando tu clave de confirmación, asiento y chofer.
                                    </p>
                                </div>
                                <button 
                                    onClick={() => { setSuccessMsg(''); setMode('menu'); }}
                                    className="px-6 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-black font-black rounded-xl text-xs uppercase"
                                >
                                    Volver al Menú
                                </button>
                            </div>
                        ) : (
                            <form onSubmit={handleCreateRequest} className="space-y-4">
                                {/* Name */}
                                <div className="space-y-1">
                                    <label className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Nombre Completo</label>
                                    <input 
                                        type="text" 
                                        required
                                        placeholder="Ej. Juan Pérez M."
                                        value={requestForm.nombre_completo}
                                        onChange={e => setRequestForm({...requestForm, nombre_completo: e.target.value})}
                                        className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl py-3 px-4 text-white text-xs focus:outline-none focus:ring-1 focus:ring-cyan-500"
                                    />
                                </div>

                                {/* Department */}
                                <div className="space-y-1">
                                    <label className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Departamento</label>
                                    <input 
                                        type="text" 
                                        required
                                        placeholder="Ej. Operaciones, Geología, Administración"
                                        value={requestForm.departamento}
                                        onChange={e => setRequestForm({...requestForm, departamento: e.target.value})}
                                        className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl py-3 px-4 text-white text-xs focus:outline-none focus:ring-1 focus:ring-cyan-500"
                                    />
                                </div>

                                {/* WhatsApp Cellphone */}
                                <div className="space-y-1">
                                    <label className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Celular (WhatsApp)</label>
                                    <div className="relative">
                                        <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-655 text-zinc-600" />
                                        <input 
                                            type="tel" 
                                            required
                                            placeholder="10 dígitos (ej. 6181234567)"
                                            value={requestForm.celular_whatsapp}
                                            onChange={e => handlePhoneChange(e.target.value, setRequestForm)}
                                            className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl py-3 pl-10 pr-4 text-white text-xs focus:outline-none focus:ring-1 focus:ring-cyan-500"
                                        />
                                    </div>
                                    {savedPhone && requestForm.celular_whatsapp && (
                                        <div className="text-[10px] text-zinc-500 pt-1">
                                            📱 Número recordado · <button type="button" onClick={() => clearSavedPhone(setRequestForm)} className="text-cyan-500 hover:underline">Borrarlo</button>
                                        </div>
                                    )}
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    {/* Vehicle type */}
                                    <div className="space-y-1">
                                        <label className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Transporte</label>
                                        <select 
                                            value={requestForm.tipo_vehiculo}
                                            onChange={e => setRequestForm({...requestForm, tipo_vehiculo: e.target.value})}
                                            className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl py-3 px-4 text-white text-xs focus:outline-none focus:ring-1 focus:ring-cyan-500 font-bold"
                                        >
                                            <option value="Autobús">Autobús (Camión)</option>
                                            <option value="Combi">Combi (14 Lugares)</option>
                                            <option value="Avioneta">Avioneta (Vuelo)</option>
                                            <option value="Alterna">Alterna (Contratistas / Particular)</option>
                                        </select>
                                    </div>

                                    {/* Travel date */}
                                    <div className="space-y-1">
                                        <label className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Fecha de Viaje</label>
                                        <input 
                                            type="date" 
                                            required
                                            value={requestForm.fecha_sugerida}
                                            onChange={e => setRequestForm({...requestForm, fecha_sugerida: e.target.value})}
                                            className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl py-3 px-4 text-white text-xs focus:outline-none focus:ring-1 focus:ring-cyan-500"
                                        />
                                    </div>
                                </div>

                                {dateAvailability && (
                                    <div className={`p-3 rounded-xl border text-[11px] font-bold transition-all leading-relaxed ${
                                        dateAvailability.available 
                                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' 
                                            : 'bg-rose-500/10 border-rose-500/30 text-rose-400 animate-pulse'
                                    }`}>
                                        {dateAvailability.message}
                                    </div>
                                )}

                                {errorMsg && (
                                    <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-[10px] p-2.5 rounded-lg text-center font-bold">
                                        {errorMsg}
                                    </div>
                                )}

                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 text-black font-black py-3.5 rounded-xl transition-all flex items-center justify-center gap-2 text-xs shadow-lg shadow-cyan-500/10 disabled:opacity-50"
                                >
                                    {loading ? 'REGISTRANDO SOLICITUD...' : 'ENVIAR SOLICITUD DE VIAJE'}
                                    {!loading && <ArrowRight className="w-4 h-4" />}
                                </button>
                            </form>
                        )}
                    </div>
                )}

                {/* 3. QUERY PASSCODE FORM */}
                {mode === 'query' && (
                    <div className="w-full max-w-md bg-zinc-900/50 border border-zinc-850 rounded-3xl p-6 sm:p-8 relative shadow-2xl animate-in zoom-in-95 duration-400">
                        <div className="absolute -top-1.5 -left-1.5 w-4 h-4 border-t-2 border-l-2 border-amber-500" />
                        <div className="absolute -top-1.5 -right-1.5 w-4 h-4 border-t-2 border-r-2 border-amber-500" />
                        <div className="absolute -bottom-1.5 -left-1.5 w-4 h-4 border-b-2 border-l-2 border-amber-500" />
                        <div className="absolute -bottom-1.5 -right-1.5 w-4 h-4 border-b-2 border-r-2 border-amber-500" />

                        <div className="flex justify-between items-center mb-6 pb-4 border-b border-zinc-850">
                            <button 
                                onClick={() => setMode('menu')}
                                className="text-xs font-bold text-zinc-500 hover:text-white flex items-center gap-1 transition-colors uppercase"
                            >
                                <ArrowLeft className="w-3.5 h-3.5" /> Atrás
                            </button>
                            <h2 className="text-md font-bold text-white uppercase tracking-wider">Consultar Boleto</h2>
                        </div>

                        <form onSubmit={handleQueryPass} className="space-y-4">
                            <div className="space-y-1.5">
                                <label className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Número de Celular (WhatsApp)</label>
                                <div className="relative">
                                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-655 text-zinc-650 text-zinc-600" />
                                    <input 
                                        type="tel" 
                                        required
                                        placeholder="Ingresa tus 10 dígitos"
                                        value={queryForm.celular_whatsapp}
                                        onChange={e => handlePhoneChange(e.target.value, setQueryForm)}
                                        className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl py-3.5 pl-10 pr-4 text-white text-xs focus:outline-none focus:ring-1 focus:ring-amber-500"
                                    />
                                </div>
                                {savedPhone && queryForm.celular_whatsapp && (
                                    <div className="text-[10px] text-zinc-500 pt-1">
                                        📱 Número recordado · <button type="button" onClick={() => clearSavedPhone(setQueryForm)} className="text-amber-500 hover:underline">Borrarlo</button>
                                    </div>
                                )}
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Clave de Confirmación</label>
                                <div className="relative">
                                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-650 text-zinc-600" />
                                    <input 
                                        type="text" 
                                        required
                                        placeholder="Ej. BC-1234"
                                        value={queryForm.clave_confirmacion}
                                        onChange={e => setQueryForm({...queryForm, clave_confirmacion: e.target.value})}
                                        className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl py-3.5 pl-10 pr-4 text-white text-xs focus:outline-none focus:ring-1 focus:ring-amber-500 font-mono tracking-widest"
                                    />
                                </div>
                            </div>

                            {errorMsg && (
                                <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-[10px] p-2.5 rounded-lg text-center font-bold">
                                    {errorMsg}
                                </div>
                            )}

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full bg-amber-500 hover:bg-amber-400 text-black font-black py-3.5 rounded-xl transition-all flex items-center justify-center gap-2 text-xs shadow-lg shadow-amber-500/10"
                            >
                                {loading ? 'CONSULTANDO...' : 'CONSULTAR PASE'}
                                {!loading && <ArrowRight className="w-4 h-4" />}
                            </button>
                        </form>
                    </div>
                )}

                {/* 4. DIGITAL BOARDING PASS VIEW */}
                {mode === 'pass' && passData && (
                    <div className="w-full max-w-lg mx-auto space-y-6">
                        
                        {/* Sci-Fi Cyberpunk Boarding Pass Card */}
                        <div id="boarding-pass" className="bg-[#0b0c10] border border-cyan-500/50 rounded-3xl p-6 sm:p-8 relative shadow-[0_0_50px_rgba(6,182,212,0.15)] overflow-hidden print:border-black print:text-black print:bg-white print:shadow-none">
                            {/* Glowing lines decorative */}
                            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-cyan-500 via-purple-500 to-cyan-500 print:hidden" />
                            <div className="absolute top-6 right-6 text-cyan-500/40 text-[9px] font-mono tracking-widest uppercase print:hidden">BOARDING_PASS_GEN_V2</div>

                            {/* Ticket Header */}
                            <div className="flex justify-between items-start border-b border-zinc-800 pb-6 print:border-zinc-300">
                                <div>
                                    <h3 className="text-xs font-bold text-cyan-400 tracking-wider uppercase font-mono">PASE DE TRANSPORTE CONFIRMADO</h3>
                                    <h2 className="text-2xl font-black text-white uppercase tracking-tighter mt-1 print:text-black">
                                        SISTEMA BACIS
                                    </h2>
                                    <p className="text-[8px] text-zinc-500 tracking-widest font-mono mt-1 uppercase">SISTEMA INTEGRAL DE TRANSPORTE MINERO</p>
                                </div>
                                <div className="text-right">
                                    <span className="text-[10px] text-zinc-500 uppercase font-mono">CLAVE_TICKET</span>
                                    <div className="text-lg font-bold text-amber-400 font-mono uppercase tracking-widest mt-1 print:text-black">
                                        {passData.clave_confirmacion}
                                    </div>
                                </div>
                            </div>

                            {/* Contingencia Warning Notice */}
                            {passData.viajes.nombre_ruta.toUpperCase().includes('CONTINGENCIA') && (
                                <div className="mt-4 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 flex items-start gap-2.5 animate-pulse print:border-black print:text-black">
                                    <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5 print:hidden" />
                                    <div className="text-[10px] font-black text-rose-400 print:text-black uppercase tracking-wider leading-relaxed">
                                        ⚠️ NOTA: ESTE VIAJE ERA DE AVIONETA PERO SE HARA EN CAMIONETA
                                    </div>
                                </div>
                            )}

                            {/* Passenger Details */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 my-6">
                                <div className="space-y-4">
                                    <div>
                                        <span className="text-[9px] text-zinc-500 uppercase block font-mono">PASAJERO / SOLICITANTE</span>
                                        <span className="text-sm font-bold text-white uppercase font-mono print:text-black">
                                            {passData.nombre_completo}
                                        </span>
                                    </div>
                                    <div>
                                        <span className="text-[9px] text-zinc-500 uppercase block font-mono">DEPARTAMENTO</span>
                                        <span className="text-xs text-zinc-300 uppercase block font-mono print:text-black">
                                            {passData.departamento}
                                        </span>
                                    </div>
                                </div>
                                <div className="space-y-4">
                                    <div>
                                        <span className="text-[9px] text-zinc-500 uppercase block font-mono">TIPO DE VEHÍCULO</span>
                                        <span className="text-sm font-bold text-cyan-400 uppercase font-mono print:text-black flex items-center gap-1.5">
                                            {passData.tipo_vehiculo === 'Autobús' && <Bus className="w-4 h-4 shrink-0" />}
                                            {passData.tipo_vehiculo === 'Combi' && <Car className="w-4 h-4 shrink-0" />}
                                            {passData.tipo_vehiculo === 'Avioneta' && <Plane className="w-4 h-4 shrink-0" />}
                                            {passData.tipo_vehiculo === 'Camioneta' && <Car className="w-4 h-4 shrink-0" />}
                                            {passData.tipo_vehiculo === 'Alterna' && <Users className="w-4 h-4 shrink-0" />}
                                            {passData.tipo_vehiculo}
                                        </span>
                                    </div>
                                    <div>
                                        <span className="text-[9px] text-zinc-500 uppercase block font-mono">ASIENTO ASIGNADO</span>
                                        <span className="text-lg font-extrabold text-amber-400 uppercase font-mono print:text-black">
                                            ASIENTO #{passData.numero_asiento}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Route & Trip Details */}
                            <div className="bg-zinc-950 p-4 rounded-2xl border border-zinc-900 my-6 print:bg-zinc-100 print:border-zinc-300 print:text-black">
                                <div className="text-[9px] text-zinc-500 uppercase block font-mono mb-2">RUTA ASIGNADA</div>
                                <div className="text-md font-bold text-white uppercase tracking-tight mb-4 print:text-black flex items-center gap-2">
                                    <MapPin className="w-4 h-4 text-cyan-400 shrink-0" />
                                    {passData.viajes.nombre_ruta}
                                </div>
                                <div className="grid grid-cols-3 gap-4 text-xs font-mono">
                                    <div>
                                        <span className="text-[9px] text-zinc-500 uppercase block">FECHA DE SALIDA</span>
                                        <span className="font-bold text-white print:text-black">{new Date(passData.viajes.fecha + 'T12:00:00').toLocaleDateString()}</span>
                                    </div>
                                    <div>
                                        <span className="text-[9px] text-zinc-500 uppercase block">HORA EMBARQUE</span>
                                        <span className="font-bold text-white print:text-black">{passData.viajes.hora.substring(0, 5)} Hrs</span>
                                    </div>
                                    <div>
                                        <span className="text-[9px] text-zinc-500 uppercase block">CHOFER</span>
                                        <span className="font-bold text-white print:text-black truncate block">{passData.chofer_nombre || 'POR CONFIRMAR'}</span>
                                    </div>
                                </div>
                            </div>

                            {/* Barcode Mock */}
                            <div className="flex flex-col items-center justify-center mt-8 pt-6 border-t border-zinc-900 print:border-zinc-300">
                                <div className="h-10 w-full max-w-sm bg-[repeating-linear-gradient(90deg,#000_0px,#000_2px,transparent_2px,transparent_6px,#000_6px,#000_10px,transparent_10px,transparent_12px)] opacity-80 print:opacity-100" />
                                <span className="text-[9px] text-zinc-600 font-mono uppercase tracking-[0.4em] mt-2 block">
                                    *{passData.id_solicitud.substring(0, 18)}*
                                </span>
                            </div>
                        </div>

                        {/* Back / Print Actions */}
                        <div className="flex flex-col sm:flex-row gap-3 justify-center items-center print:hidden">
                            <button
                                onClick={handlePrintPass}
                                className="w-full sm:w-auto bg-cyan-500 hover:bg-cyan-400 text-black font-black px-6 py-3.5 rounded-xl transition-all text-xs flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/10"
                            >
                                <Printer className="w-4 h-4" />
                                IMPRIMIR COMPROBANTE
                            </button>
                            <button
                                onClick={handleCancelBooking}
                                className="w-full sm:w-auto bg-rose-950/20 border border-rose-500/40 hover:bg-rose-600 hover:text-white text-rose-400 font-bold px-6 py-3.5 rounded-xl transition-all text-xs flex items-center justify-center gap-1.5"
                            >
                                <X className="w-4 h-4" />
                                CANCELAR VIAJE
                            </button>
                            <button
                                onClick={() => {
                                    setMode('menu')
                                    setPassData(null)
                                }}
                                className="w-full sm:w-auto bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-white font-bold px-6 py-3.5 rounded-xl transition-all text-xs"
                            >
                                VOLVER AL MENÚ
                            </button>
                        </div>

                    </div>
                )}

                {/* 5. OWN TRAVEL FORM */}
                {mode === 'own_travel' && (
                    <div className="w-full max-w-lg bg-zinc-900/50 border border-zinc-850 rounded-3xl p-6 sm:p-8 relative shadow-2xl animate-in zoom-in-95 duration-400">
                        <div className="absolute -top-1.5 -left-1.5 w-4 h-4 border-t-2 border-l-2 border-emerald-500" />
                        <div className="absolute -top-1.5 -right-1.5 w-4 h-4 border-t-2 border-r-2 border-emerald-500" />
                        <div className="absolute -bottom-1.5 -left-1.5 w-4 h-4 border-b-2 border-l-2 border-emerald-500" />
                        <div className="absolute -bottom-1.5 -right-1.5 w-4 h-4 border-b-2 border-r-2 border-emerald-500" />

                        <div className="flex justify-between items-center mb-6 pb-4 border-b border-zinc-850">
                            <button 
                                onClick={() => setMode('menu')}
                                className="text-xs font-bold text-zinc-500 hover:text-white flex items-center gap-1 transition-colors uppercase"
                            >
                                <ArrowLeft className="w-3.5 h-3.5" /> Atrás
                            </button>
                            <h2 className="text-md font-bold text-white uppercase tracking-wider flex items-center gap-2">
                                <Car className="w-5 h-5 text-emerald-500" /> Por mi cuenta
                            </h2>
                        </div>

                        {successMsg ? (
                            <div className="space-y-6 py-4 text-center">
                                <div className="w-12 h-12 bg-emerald-500/10 border border-emerald-500 text-emerald-400 rounded-full flex items-center justify-center mx-auto animate-bounce">
                                    <Check className="w-6 h-6" />
                                </div>
                                <div className="space-y-2">
                                    <h3 className="text-lg font-bold text-white uppercase">Aviso Registrado</h3>
                                    <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
                                        {successMsg}
                                    </p>
                                    <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-3 mt-4 text-left">
                                        <p className="text-[10px] text-amber-500 font-bold uppercase mb-1 flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> Aviso Importante</p>
                                        <p className="text-xs text-amber-500/80 leading-relaxed">
                                            Te recordamos amablemente que por tu seguridad, los únicos vehículos autorizados y monitoreados por la compañía son los de nuestra flotilla oficial. Te invitamos a tomar precauciones si viajas por otros medios.
                                        </p>
                                    </div>
                                </div>
                                <button 
                                    onClick={() => { setSuccessMsg(''); setMode('menu'); }}
                                    className="px-6 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black rounded-xl text-xs uppercase"
                                >
                                    Volver al Menú
                                </button>
                            </div>
                        ) : (
                            <form onSubmit={handleOwnTravelSubmit} className="space-y-4">
                                <div className="space-y-1">
                                    <label className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Nombre Completo</label>
                                    <input 
                                        type="text" 
                                        required
                                        placeholder="Ej. Juan Pérez M."
                                        value={ownTravelForm.nombre_completo}
                                        onChange={e => setOwnTravelForm({...ownTravelForm, nombre_completo: e.target.value})}
                                        className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl py-3 px-4 text-white text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Departamento</label>
                                    <input 
                                        type="text" 
                                        required
                                        placeholder="Ej. Operaciones"
                                        value={ownTravelForm.departamento}
                                        onChange={e => setOwnTravelForm({...ownTravelForm, departamento: e.target.value})}
                                        className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl py-3 px-4 text-white text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Celular (WhatsApp)</label>
                                    <div className="relative">
                                        <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-655 text-zinc-600" />
                                        <input 
                                            type="tel" 
                                            required
                                            placeholder="10 dígitos (ej. 6181234567)"
                                            value={ownTravelForm.celular_whatsapp}
                                            onChange={e => handlePhoneChange(e.target.value, setOwnTravelForm)}
                                            className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl py-3 pl-10 pr-4 text-white text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                                        />
                                    </div>
                                    {savedPhone && ownTravelForm.celular_whatsapp && (
                                        <div className="text-[10px] text-zinc-500 pt-1">
                                            📱 Número recordado · <button type="button" onClick={() => clearSavedPhone(setOwnTravelForm)} className="text-emerald-500 hover:underline">Borrarlo</button>
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Fecha de Viaje</label>
                                    <input 
                                        type="date" 
                                        required
                                        value={ownTravelForm.fecha_viaje}
                                        onChange={e => setOwnTravelForm({...ownTravelForm, fecha_viaje: e.target.value})}
                                        className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl py-3 px-4 text-white text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Observaciones (Opcional)</label>
                                    <textarea 
                                        placeholder="Ej: Tengo cita, regreso el viernes"
                                        rows={2}
                                        value={ownTravelForm.observaciones}
                                        onChange={e => setOwnTravelForm({...ownTravelForm, observaciones: e.target.value})}
                                        className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl py-3 px-4 text-white text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500 resize-none"
                                    />
                                </div>

                                {errorMsg && (
                                    <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-[10px] p-2.5 rounded-lg text-center font-bold">
                                        {errorMsg}
                                    </div>
                                )}

                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-black font-black py-3.5 rounded-xl transition-all flex items-center justify-center gap-2 text-xs shadow-lg shadow-emerald-500/10 disabled:opacity-50 mt-4"
                                >
                                    {loading ? 'AVISANDO...' : 'AVISAR QUE VIAJARÉ POR MI CUENTA'}
                                    {!loading && <ArrowRight className="w-4 h-4" />}
                                </button>
                            </form>
                        )}
                    </div>
                )}

                {/* 6. DRIVER SALIDA / DURANGO-BACIS LIVE CONFIRMATION */}
                {mode === 'driver_salida' && (
                    <div className="w-full max-w-3xl space-y-4 animate-in fade-in duration-300">
                        <div className="flex items-center justify-between bg-zinc-900/80 border border-zinc-800 rounded-2xl px-4 py-3">
                            <button
                                onClick={() => setMode('menu')}
                                className="flex items-center gap-2 text-xs font-bold text-amber-400 hover:text-amber-300"
                            >
                                <ArrowLeft className="w-4 h-4" /> Volver al Menú
                            </button>
                            <span className="text-[10px] font-black uppercase text-zinc-400 tracking-wider">
                                Confirmación de Salidas Durango ↔ Bacis
                            </span>
                        </div>
                        <ChoferSalidasDurangoWidget darkTheme />
                    </div>
                )}

            </main>

            {/* Footer */}
            <footer className="border-t border-zinc-900 bg-zinc-950/80 backdrop-blur-md py-4 px-6 z-10 text-center text-[9px] text-zinc-600 font-mono tracking-widest shrink-0 flex flex-col sm:flex-row justify-between items-center gap-2">
                <span>CONEXIÓN CIFRADA / MINERA BACIS SA</span>
                <span>DESARROLLADO PARA RECURSOS HUMANOS &copy; 2026</span>
            </footer>
        </div>
    )
}
