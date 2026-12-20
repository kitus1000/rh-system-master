'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/utils/supabase/client'
import { useAuth } from '@/components/AuthProvider'
import { jsPDF } from 'jspdf'
import { safeAddLogoToPDF, safeSavePDF, printHtmlDocumentSafely } from '@/utils/pdfPrintHelpers'
import { 
    Hospital, Plus, Search, Users, Trash2, ShieldAlert,
    Printer, Plane, Stethoscope, Building, Lock, Unlock, FolderLock,
    Copy, Check, FileSpreadsheet
} from 'lucide-react'

// Helper function to normalize parentesco and extract worker name if input is like "hijo de ..."
const parseRelationAndWorker = (parentescoStr: string, defaultWorkerName: string) => {
    let cleanParentesco = 'ELLA MISMA';
    let cleanWorker = defaultWorkerName || '';

    if (parentescoStr) {
        const raw = parentescoStr.toUpperCase().trim();
        
        // Check for worker/titular
        if (raw.includes('TITULAR') || raw.includes('ELLA MISMA') || raw.includes('ELLO MISMO') || raw === 'TRABAJADOR') {
            cleanParentesco = 'ELLA MISMA';
            return { parentesco: cleanParentesco, nombre_trabajador: cleanWorker };
        }
        
        // Detect the relation keyword
        if (raw.includes('HIJA')) cleanParentesco = 'HIJA';
        else if (raw.includes('HIJO')) cleanParentesco = 'HIJO';
        else if (raw.includes('ESPOSA') || raw.includes('CONCUBINA')) cleanParentesco = 'ESPOSA';
        else if (raw.includes('ESPOSO')) cleanParentesco = 'ESPOSO';
        else if (raw.includes('MADRE') || raw.includes('MAMA')) cleanParentesco = 'MADRE';
        else if (raw.includes('PADRE') || raw.includes('PAPA')) cleanParentesco = 'PADRE';
        else if (raw.includes('ACOMPAÑANTE')) cleanParentesco = 'ACOMPAÑANTE';
        else cleanParentesco = raw; // fallback
        
        // Extract the worker name from the string (e.g. "HIJO DE: ARAGON REYES VICENTE" or "HIJO DE ARAGON REYES VICENTE")
        const match = raw.match(/(?:HIJO|HIJA|ESPOSA|ESPOSO|CONCUBINA|MADRE|PADRE|MAMA|PAPA|ACOMPAÑANTE)\s*(?:\/|\s+CONCUBINA)?\s*DE\s*:\s*(.+)$/) ||
                      raw.match(/(?:HIJO|HIJA|ESPOSA|ESPOSO|CONCUBINA|MADRE|PADRE|MAMA|PAPA|ACOMPAÑANTE)\s*(?:\/|\s+CONCUBINA)?\s*DE\s+(.+)$/) ||
                      raw.match(/(?:HIJO|HIJA|ESPOSA|ESPOSO|CONCUBINA|MADRE|PADRE|MAMA|PAPA|ACOMPAÑANTE)\s*:\s*(.+)$/);
                      
        if (match && match[1]) {
            cleanWorker = match[1].trim();
        }
    }
    
    // Clean up any remaining leading punctuation from cleanWorker
    cleanWorker = cleanWorker.replace(/^[:\-\s]+/, '').trim();
    
    return { parentesco: cleanParentesco, nombre_trabajador: cleanWorker };
}

const calculateAge = (dateStr: string) => {
    if (!dateStr) return '';
    const birth = new Date(dateStr);
    const today = new Date();
    let years = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
        years--;
    }
    return `${years} AÑOS`;
}

export default function PasesPage() {
    const { profile } = useAuth()
    const [pases, setPases] = useState<any[]>([])
    const [pacientes, setPacientes] = useState<any[]>([])
    const [clinicas, setClinicas] = useState<any[]>([])
    const [empleados, setEmpleados] = useState<any[]>([])
    const [medicos, setMedicos] = useState<any[]>([])
    const [loading, setLoading] = useState(true)
    const [logoBase64, setLogoBase64] = useState<string | null>(null)
    const [showForm, setShowForm] = useState(false)
    const [editFolioManual, setEditFolioManual] = useState(false)
    const [searchQuery, setSearchQuery] = useState('')
    const [filterPatientName, setFilterPatientName] = useState('')
    const [filterMode, setFilterMode] = useState<'todos' | 'compartidos' | 'solo_medicos'>('todos')

    const filteredPacientesForDropdown = pacientes.filter(p => 
        (p.nombre_completo || '').toLowerCase().includes(filterPatientName.toLowerCase())
    )

    const [formData, setFormData] = useState({
        id_paciente: '',
        id_clinica_origen: '',
        id_clinica_destino: '',
        motivo: '',
        requiere_hotel: false,
        hotel_nombre: '',
        fecha_salida: '',
        fecha_retorno: '',
        folio: '',
        urgencia: 'NO',
        parentesco: '',
        nombre_trabajador: '',
        edad: '',
        unidad_refiere: 'UNIDAD MEDICA BACIS',
        unidad_se_refiere: 'CONSULTORIO MEDICO INDUSTRIAL',
        servicio_se_envia: '',
        medico_acepta: '',
        acompanante: 'NO REQUIERE',
        
        // Vital signs
        sv_ta: '',
        sv_temp: '',
        sv_fr: '',
        sv_fc: '',
        sv_peso: '',
        sv_talla: '',
        
        // Diagnostics
        padecimiento_actual: '',
        estudios_paraclinicos: 'LOS NECESARIOS PARA SU PADECIMIENTO',
        impresion_diagnostica: '',
        comentarios: 'SE ENVIA PARA SEGUIMIENTO Y TRATAMIENTO',
        
        // Doctor & Travel details
        medico_refiere: '',
        cedula_refiere: '',
        fecha_salida_unidad: '',
        medio_transporte: 'VIA TERRESTRE',
        fecha_consulta: '',
        fecha_presento_consulta: '',
        medico_responsable_unidad: '',
        cedula_responsable_unidad: '',
        requiere_especialista: false,
        fecha_cita: '',
        
        // Custom UI helpers (we strip these before insert)
        fecha_nacimiento_trabajador: '',
        edad_trabajador: '',
        antiguedad: '',
        
        // Visibility
        compartido_departamentos: true
    })

    useEffect(() => {
        fetchPases()
        fetchCatalogos()
        
        const loadLogo = async () => {
            const { data } = await supabase.from('configuracion_empresa').select('logo_base64').single()
            if (data && data.logo_base64) {
                setLogoBase64(data.logo_base64)
            }
        }
        loadLogo()
    }, [])

    useEffect(() => {
        if (medicos.length > 0 && !formData.medico_responsable_unidad) {
            const defaultDoc = medicos.find(m => m.rol === 'Jefe Médico') || medicos.find(m => m.nombre_completo.toLowerCase().includes('adriana')) || medicos[0];
            if (defaultDoc) {
                setFormData(prev => ({
                    ...prev,
                    medico_responsable_unidad: defaultDoc.nombre_completo,
                    cedula_responsable_unidad: defaultDoc.cedula_profesional || ''
                }));
            }
        }
    }, [medicos]);

    useEffect(() => {
        if (profile) {
            setFormData(prev => ({
                ...prev,
                id_clinica_origen: (profile as any).id_clinica || '',
                medico_refiere: profile.nombre_completo || '',
                cedula_refiere: (profile as any).cedula_profesional || ''
            }))
        }
    }, [profile])

    const generateNextFolio = (existingPases: any[]) => {
        const currentYear = new Date().getFullYear()
        let maxNumber = 0
        
        if (existingPases && Array.isArray(existingPases)) {
            existingPases.forEach(p => {
                if (p.folio) {
                    const match = String(p.folio).match(/(\d+)$/)
                    if (match) {
                        const num = parseInt(match[1], 10)
                        if (!isNaN(num) && num > maxNumber) {
                            maxNumber = num
                        }
                    }
                }
            })
        }
        
        return `PM-${currentYear}-${String(maxNumber + 1).padStart(4, '0')}`
    }

    const fetchCatalogos = async () => {
        const { data: pData } = await supabase.from('pacientes').select('*').order('nombre_completo')
        if (pData) setPacientes(pData)

        const { data: cData } = await supabase.from('cat_clinicas').select('*').order('nombre')
        if (cData) setClinicas(cData)

        const { data: eData } = await supabase.from('empleados').select('*').order('nombre')
        if (eData) setEmpleados(eData)

        const { data: mData } = await supabase.from('perfiles').select('*').order('nombre_completo')
        if (mData) setMedicos(mData.filter((u: any) => u.rol === 'Médico' || u.rol === 'Jefe Médico' || u.rol === 'Administrativo'))
    }

    const fetchPases = async () => {
        setLoading(true)
        let { data, error } = await supabase.from('pases_medicos').select(`
            *,
            pacientes (nombre_completo, parentesco, es_poblacion_general, id_empleado, acompanante),
            clinica_origen:cat_clinicas!pases_medicos_id_clinica_origen_fkey (nombre, ubicacion),
            clinica_destino:cat_clinicas!pases_medicos_id_clinica_destino_fkey (nombre, ubicacion)
        `).order('creado_el', { ascending: false })
        
        if (error) {
            console.warn("Attempting fallback fetch for pases:", error);
            const fallback = await supabase.from('pases_medicos').select(`
                *,
                pacientes (nombre_completo, parentesco, es_poblacion_general, id_empleado),
                clinica_origen:cat_clinicas!pases_medicos_id_clinica_origen_fkey (nombre, ubicacion),
                clinica_destino:cat_clinicas!pases_medicos_id_clinica_destino_fkey (nombre, ubicacion)
            `).order('creado_el', { ascending: false })
            
            if (fallback.data) {
                setPases(fallback.data)
                if (showForm && !formData.folio) {
                    setFormData(prev => ({ ...prev, folio: generateNextFolio(fallback.data) }))
                }
            }
        } else if (data) {
            setPases(data)
            if (showForm && !formData.folio) {
                setFormData(prev => ({ ...prev, folio: generateNextFolio(data) }))
            }
        }
        setLoading(false)
    }

    const handlePacienteChange = (pacId: string) => {
        const pac = pacientes.find(p => p.id_paciente === pacId)
        if (!pac) return

        let edadStr = ''
        if (pac.fecha_nacimiento) {
            edadStr = calculateAge(pac.fecha_nacimiento)
        }

        const parentesco = pac.parentesco || (pac.es_poblacion_general ? 'PÚBLICO GENERAL' : 'ELLA MISMA')
        
        let workerName = ''
        let workerBirth = ''
        let workerAge = ''
        if (pac.id_empleado) {
            const emp = empleados.find(e => e.id_empleado === pac.id_empleado)
            if (emp) {
                workerName = `${emp.nombre || ''} ${emp.apellido_paterno || ''} ${emp.apellido_materno || ''}`.trim().toUpperCase()
                workerBirth = emp.fecha_nacimiento || ''
                if (emp.fecha_nacimiento) {
                    workerAge = calculateAge(emp.fecha_nacimiento)
                }
            }
        } else if (pac.es_poblacion_general) {
            workerName = 'PÚBLICO GENERAL'
        }

        const parsed = parseRelationAndWorker(parentesco, workerName)

        setFormData(prev => ({
            ...prev,
            id_paciente: pacId,
            edad: edadStr,
            parentesco: parsed.parentesco,
            nombre_trabajador: parsed.nombre_trabajador,
            fecha_nacimiento_trabajador: workerBirth,
            edad_trabajador: workerAge,
            acompanante: pac.acompanante || prev.acompanante || 'NO REQUIERE',
            antiguedad: ''
        }))
    }

    const handleDoctorRefiereSelect = (docName: string) => {
        const doc = medicos.find(m => m.nombre_completo === docName)
        setFormData(prev => ({
            ...prev,
            medico_refiere: docName,
            cedula_refiere: doc ? doc.cedula_profesional || '' : ''
        }))
    }

    const handleDoctorResponsableSelect = (docName: string) => {
        const doc = medicos.find(m => m.nombre_completo === docName)
        setFormData(prev => ({
            ...prev,
            medico_responsable_unidad: docName,
            cedula_responsable_unidad: doc ? doc.cedula_profesional || '' : ''
        }))
    }

    const handleWorkerBirthdateChange = (dateVal: string) => {
        const pac = pacientes.find(p => p.id_paciente === formData.id_paciente)
        const ageVal = calculateAge(dateVal)
        setFormData(prev => ({
            ...prev,
            fecha_nacimiento_trabajador: dateVal,
            edad_trabajador: ageVal
        }))
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        const pac = pacientes.find(p => p.id_paciente === formData.id_paciente)
        const employeeId = pac?.id_empleado || null

        // Save worker birthdate back to DB
        if (employeeId && formData.fecha_nacimiento_trabajador) {
            await supabase
                .from('empleados')
                .update({ fecha_nacimiento: formData.fecha_nacimiento_trabajador })
                .eq('id_empleado', employeeId)
        }

        const sanitizedData = { ...formData } as any
        const dateFields = ['fecha_salida', 'fecha_retorno', 'fecha_salida_unidad', 'fecha_consulta', 'fecha_presento_consulta', 'fecha_cita']
        dateFields.forEach(field => {
            if (sanitizedData[field] === '') {
                sanitizedData[field] = null
            }
        })

        // Delete UI-only attributes
        delete sanitizedData.fecha_nacimiento_trabajador
        delete sanitizedData.edad_trabajador

        const { error } = await supabase.from('pases_medicos').insert([{
            ...sanitizedData,
            id_empleado: employeeId,
            hotel_nombre: formData.requiere_hotel ? formData.hotel_nombre : null
        }])
        
        if (!error) {
            setShowForm(false)
            setEditFolioManual(false)
            const updatedPases = [{ folio: formData.folio }, ...pases]
            const nextAutoFolio = generateNextFolio(updatedPases)
            setFormData(prev => ({
                id_paciente: '', id_clinica_origen: prev.id_clinica_origen, id_clinica_destino: '',
                motivo: '', requiere_hotel: false, hotel_nombre: '',
                fecha_salida: '', fecha_retorno: '',
                folio: nextAutoFolio, urgencia: 'NO', parentesco: '', nombre_trabajador: '', edad: '',
                unidad_refiere: 'UNIDAD MEDICA BACIS', unidad_se_refiere: 'CONSULTORIO MEDICO INDUSTRIAL',
                servicio_se_envia: '', medico_acepta: '', acompanante: 'NO REQUIERE',
                sv_ta: '', sv_temp: '', sv_fr: '', sv_fc: '', sv_peso: '', sv_talla: '',
                padecimiento_actual: '', estudios_paraclinicos: 'LOS NECESARIOS PARA SU PADECIMIENTO',
                impresion_diagnostica: '', comentarios: 'SE ENVIA PARA SEGUIMIENTO Y TRATAMIENTO',
                medico_refiere: prev.medico_refiere, cedula_refiere: prev.cedula_refiere, fecha_salida_unidad: '',
                medio_transporte: 'VIA TERRESTRE', fecha_consulta: '', fecha_presento_consulta: '',
                medico_responsable_unidad: '', cedula_responsable_unidad: '', requiere_especialista: false,
                fecha_cita: '', compartido_departamentos: false,
                fecha_nacimiento_trabajador: '', edad_trabajador: '', antiguedad: ''
            }))
            fetchPases()
        } else {
            console.error('Error saving medical pass:', error)
            alert('Error al guardar el pase médico: ' + error.message)
        }
    }

    const deletePase = async (id: string, folio: string) => {
        if (!confirm(`¿Seguro que desea eliminar el pase médico folio ${folio}?`)) return
        const { error } = await supabase.from('pases_medicos').delete().eq('id_pase', id)
        if (!error) {
            fetchPases()
        } else {
            alert('Error al eliminar pase médico: ' + error.message)
        }
    }

    const exportToPDF = (pase: any) => {
        try {
            const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
            safeAddLogoToPDF(doc, logoBase64, 14, 10, 30, 15);

            doc.setFontSize(14);
            doc.setTextColor(24, 24, 27);
            doc.text("GRUPO MINERO BACIS S.A. DE C.V.", 108, 16, { align: "center" });
            doc.setFontSize(12);
            doc.text("PASE MEDICO OFICIAL DE REFERENCIA", 108, 23, { align: "center" });

            doc.setFontSize(10);
            doc.setTextColor(185, 28, 28);
            doc.text(`FOLIO: ${pase.folio || 'S/N'}`, 196, 16, { align: "right" });

            doc.setDrawColor(200, 200, 200);
            doc.line(14, 30, 198, 30);

            doc.setTextColor(0, 0, 0);
            doc.setFontSize(10.5);
            let y = 39;
            const lineSpacing = 7;

            const parsedRel = parseRelationAndWorker(pase.parentesco, pase.nombre_trabajador);
            const pacienteNombre = (pase.pacientes?.nombre_completo || parsedRel.nombre_trabajador || 'SIN ESPECIFICAR').toUpperCase();
            const displayWorkerName = (parsedRel.nombre_trabajador || pase.nombre_trabajador || '').toUpperCase();
            const displayParentesco = (parsedRel.parentesco || pase.parentesco || 'TITULAR').toUpperCase();
            const clinicaOrigen = (pase.clinica_origen?.nombre || pase.unidad_refiere || 'UNIDAD MEDICA BACIS').toUpperCase();
            const clinicaDestino = (pase.unidad_se_refiere || pase.clinica_destino?.nombre || 'CONSULTORIO MEDICO INDUSTRIAL').toUpperCase();
            const diagnostico = String(pase.impresion_diagnostica || pase.motivo || 'SE ENVIA PARA VALORACION Y SEGUIMIENTO').trim();
            const formattedFecha = pase.fecha_salida
                ? new Date(pase.fecha_salida + 'T12:00:00').toLocaleDateString('es-MX')
                : new Date().toLocaleDateString('es-MX');

            const addWrappedLine = (label: string, value: string) => {
                const lines = doc.splitTextToSize(`${label}: ${value || '-'}`, 180);
                doc.text(lines, 14, y);
                y += Math.max(lineSpacing, lines.length * 5.5 + 2);
            };

            addWrappedLine("Paciente", pacienteNombre);
            addWrappedLine("Trabajador Titular", displayWorkerName || pacienteNombre);
            addWrappedLine("Parentesco", displayParentesco);
            addWrappedLine("Fecha de Salida", formattedFecha);
            addWrappedLine("Unidad que Refiere", clinicaOrigen);
            addWrappedLine("Clínica Destino", clinicaDestino);
            addWrappedLine("Urgencia", (pase.urgencia || 'NO').toUpperCase());
            if (pase.acompanante && pase.acompanante !== 'NO REQUIERE') {
                addWrappedLine("Acompañante", String(pase.acompanante).toUpperCase());
            }
            if (pase.requiere_hotel) {
                addWrappedLine("Hospedaje Autorizado", (pase.hotel_nombre || 'HOTEL DEL CENTRO').toUpperCase());
            }
            addWrappedLine("Diagnóstico / Motivo", diagnostico);

            y = Math.max(y + 18, 155);
            doc.line(20, y, 90, y);
            doc.line(120, y, 190, y);
            doc.setFontSize(9);
            doc.text((pase.medico_refiere || "Firma del Médico que Refiere").toUpperCase(), 55, y + 6, { align: "center" });
            doc.text((pase.medico_responsable_unidad || "Vo.Bo. Jefe Médico de Unidad").toUpperCase(), 155, y + 6, { align: "center" });

            safeSavePDF(doc, `Pase_Medico_${pase.folio || 'SN'}`);
        } catch (err: any) {
            console.error('Error exportando Pase Médico PDF:', err);
            alert('Ocurrió un error al descargar el PDF del Pase Médico: ' + (err?.message || err));
        }
    }

    const handlePrintPase = async (pase: any) => {
        // Parse relation and worker to always ensure clean printing matching guidelines
        const parsedRel = parseRelationAndWorker(pase.parentesco, pase.nombre_trabajador);
        const displayParentesco = parsedRel.parentesco;
        const displayWorkerName = parsedRel.nombre_trabajador;

        // Fetch full doctor profiles to retrieve signatures with fallback for existing/older passes
        let doctorRefiereProfile = medicos.find(m => {
            if (!m) return false
            const pRef = (pase.medico_refiere || '').toLowerCase()
            const mName = (m.nombre_completo || '').toLowerCase()
            if (pRef && (mName === pRef || mName.includes(pRef) || pRef.includes(mName))) return true
            if (m.cedula_profesional && pase.cedula_refiere && m.cedula_profesional === pase.cedula_refiere) return true
            return false
        })

        if (!doctorRefiereProfile && medicos.length > 0) {
            doctorRefiereProfile = medicos.find(m => m.rol === 'Médico' || (m.rol || '').toLowerCase().includes('médic')) || medicos[0]
        }

        let doctorRespProfile = medicos.find(m => {
            if (!m) return false
            const isJefeMed = m.rol === 'Jefe Médico' || (m.rol || '').toLowerCase().includes('jefe médico') || (m.nombre_completo || '').toLowerCase().includes('jefe médico')
            const pResp = (pase.medico_responsable_unidad || '').toLowerCase()
            const mName = (m.nombre_completo || '').toLowerCase()
            if (pResp && (mName === pResp || mName.includes(pResp) || pResp.includes(mName))) return true
            if (m.cedula_profesional && pase.cedula_responsable_unidad && m.cedula_profesional === pase.cedula_responsable_unidad) return true
            return isJefeMed
        })

        if (!doctorRespProfile && medicos.length > 0) {
            doctorRespProfile = medicos.find(m => m.rol === 'Jefe Médico' || (m.rol || '').toLowerCase().includes('jefe médico') || (m.nombre_completo || '').toLowerCase().includes('jefe médico')) || medicos[0]
        }

        const resolvedLogoSrc = logoBase64 || `${window.location.origin}/logo-bacis.png`

        const formattedFecha = pase.fecha_salida ? new Date(pase.fecha_salida + 'T12:00:00').toLocaleDateString('es-ES', {
            year: 'numeric', month: '2-digit', day: '2-digit'
        }) : ''

        const formattedFechaSalidaUnidad = pase.fecha_salida_unidad ? new Date(pase.fecha_salida_unidad + 'T12:00:00').toLocaleDateString('es-ES', {
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
        }) : 'NO REGISTRADA'

        const formattedFechaConsulta = pase.fecha_consulta ? new Date(pase.fecha_consulta + 'T12:00:00').toLocaleDateString('es-ES', {
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
        }) : 'NO REGISTRADA'

        const formattedFechaPresentoConsulta = pase.fecha_presento_consulta ? new Date(pase.fecha_presento_consulta + 'T12:00:00').toLocaleDateString('es-ES', {
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
        }) : 'NO REGISTRADA'

        const formattedFechaCita = pase.fecha_cita ? new Date(pase.fecha_cita + 'T12:00:00').toLocaleDateString('es-ES', {
            weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
        }) : ''

        const origenNombre = pase.clinica_origen?.nombre || ''
        const origenUbicacion = pase.clinica_origen?.ubicacion ? ' (' + pase.clinica_origen.ubicacion + ')' : ''
        const unidadRefiereTexto = (pase.unidad_refiere && pase.unidad_refiere !== 'UNIDAD MEDICA BACIS')
            ? pase.unidad_refiere.toUpperCase()
            : (origenNombre ? (origenNombre + origenUbicacion) : (pase.unidad_refiere || 'UNIDAD MÉDICA BACIS / MINA')).toUpperCase()

        const destinoNombre = pase.clinica_destino?.nombre || ''
        const destinoUbicacion = pase.clinica_destino?.ubicacion ? ' - ' + pase.clinica_destino.ubicacion : ''
        const unidadSeRefiereTexto = (pase.unidad_se_refiere && pase.unidad_se_refiere !== 'CONSULTORIO MEDICO INDUSTRIAL')
            ? pase.unidad_se_refiere.toUpperCase()
            : (destinoNombre ? (destinoNombre + destinoUbicacion) : (pase.unidad_se_refiere || 'CONSULTORIO MÉDICO INDUSTRIAL / DURANGO')).toUpperCase()

        // Safely extract signature HTML and cédulas
        const cedulaResp = pase.cedula_responsable_unidad || doctorRespProfile?.cedula_profesional || ''
        const cedulaRef = pase.cedula_refiere || doctorRefiereProfile?.cedula_profesional || ''
        const nombreResp = (pase.medico_responsable_unidad || doctorRespProfile?.nombre_completo || 'JEFE MÉDICO RESPONSABLE DE UNIDAD').replace(/\s*\(Jefe Médico\)\s*/gi, '').toUpperCase()
        const nombreRef = (pase.medico_refiere || doctorRefiereProfile?.nombre_completo || 'MÉDICO QUE REALIZÓ LA CONSULTA').replace(/\s*\(Jefe Médico\)\s*/gi, '').replace(/\s*\(Chofer\)\s*/gi, '').toUpperCase()

        const hasRespSignature = Boolean(doctorRespProfile?.firma && doctorRespProfile.firma.trim().length > 50)
        const hasRefSignature = Boolean(doctorRefiereProfile?.firma && doctorRefiereProfile.firma.trim().length > 50)

        // HTML for Page 1 Signatures
        const sigRespHTML = hasRespSignature 
            ? `<div style="text-align:center;"><img src="${doctorRespProfile.firma}" class="signature-image" /><br/><span style="font-size:7.5px; color:#16a34a; font-weight:bold;">[ FIRMADO DIGITALMENTE POR JEFE MÉDICO ]</span></div>`
            : `<div style="height:45px; display:flex; align-items:center; justify-content:center;"><span style="color:#dc2626; font-size:8.5px; font-weight:bold; font-style:italic;">(PENDIENTE: FALTA FIRMA DEL JEFE MÉDICO)</span></div>`

        const sigRefiereHTML = hasRefSignature 
            ? `<div style="text-align:center;"><img src="${doctorRefiereProfile.firma}" class="signature-image" /><br/><span style="font-size:7.5px; color:#1d4ed8; font-weight:bold;">[ FIRMADO POR MÉDICO ]</span></div>`
            : `<div style="height:45px; display:flex; align-items:center; justify-content:center;"><span style="color:#6b7280; font-size:8.5px; font-weight:bold; font-style:italic;">(PENDIENTE: FALTA FIRMA DEL MÉDICO QUE REFIERE)</span></div>`

        // Signature for Page 2
        const sigRespP2HTML = hasRespSignature
            ? `<div style="text-align:right;"><img src="${doctorRespProfile.firma}" class="signature-image" style="max-height: 35px;" /><br/><span style="font-size:7px; color:#16a34a; font-weight:bold;">[ FIRMADO JEFE MÉDICO ]</span></div>`
            : `<div style="text-align:right;"><span style="color:#dc2626; font-size:7.5px; font-weight:bold; font-style:italic;">(FALTA FIRMA Y CÉDULA DE JEFE MÉDICO)</span></div>`

        const sigRefP2PresentoHTML = pase.fecha_presento_consulta && doctorRefiereProfile?.firma ? '<div style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); opacity: 0.85; pointer-events: none;"><img src="' + doctorRefiereProfile.firma + '" style="max-height: 38px;" /></div>' : '';

        const htmlContent = `
            <html>
                <head>
                    <title>Pase Médico - ${pase.pacientes?.nombre_completo || ''}</title>
                    <style>
                        @page {
                            size: letter;
                            margin: 0;
                        }
                        body {
                            font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
                            margin: 0;
                            padding: 0;
                            color: #000;
                            background: #fff;
                            font-size: 10px;
                            line-height: 1.3;
                        }
                        .page {
                            width: 216mm;
                            height: 279mm;
                            box-sizing: border-box;
                            padding: 15mm 20mm;
                            position: relative;
                            page-break-after: always;
                            display: flex;
                            flex-direction: column;
                            justify-content: space-between;
                        }
                        
                        /* Layout elements */
                        .header-table {
                            width: 100%;
                            border-collapse: collapse;
                            margin-bottom: 5px;
                        }
                        .header-logo {
                            width: 80px;
                            text-align: left;
                        }
                        .logo-img {
                            height: 55px;
                            max-width: 140px;
                            object-fit: contain;
                        }
                        .header-title {
                            text-align: center;
                            font-weight: bold;
                            font-size: 14px;
                            letter-spacing: 0.5px;
                        }
                        .header-subtitle {
                            font-size: 11px;
                            font-weight: bold;
                            margin-top: 2px;
                        }
                        .header-department {
                            font-size: 11px;
                            font-weight: bold;
                            margin-top: 2px;
                        }
                        .document-title {
                            text-align: center;
                            font-weight: bold;
                            font-size: 13px;
                            margin: 10px 0;
                            letter-spacing: 1px;
                            text-transform: uppercase;
                        }
                        
                        /* Folio block */
                        .folio-block {
                            text-align: right;
                            margin-bottom: 10px;
                        }
                        .folio-lbl {
                            color: red;
                            font-size: 13px;
                            font-weight: bold;
                        }
                        
                        /* P1 Fields Table (Underlines, no boxes) */
                        .p1-fields-table {
                            width: 100%;
                            border-collapse: collapse;
                            margin-bottom: 8px;
                        }
                        .p1-fields-table td {
                            padding: 4px 6px;
                            vertical-align: middle;
                            border: none;
                        }
                        .p1-field-label {
                            font-weight: bold;
                            text-transform: uppercase;
                            font-size: 8.5px;
                            color: #000;
                        }
                        .p1-field-value {
                            font-weight: bold;
                            color: blue;
                            font-size: 9.5px;
                            border-bottom: 1.5px solid #000 !important;
                            text-transform: uppercase;
                        }
                        
                        /* P2 Fields Table (Borders, boxes) */
                        .fields-table {
                            width: 100%;
                            border-collapse: collapse;
                            margin-bottom: 8px;
                        }
                        .fields-table td {
                            padding: 4px 6px;
                            vertical-align: middle;
                            border: 1px solid #000;
                        }
                        .field-label {
                            font-weight: bold;
                            text-transform: uppercase;
                            font-size: 8.5px;
                            color: #000;
                            background-color: #fff;
                        }
                        .field-value {
                            font-weight: bold;
                            color: blue;
                            font-size: 9.5px;
                        }
                        
                        /* Block text areas */
                        .text-block-title {
                            font-weight: bold;
                            text-transform: uppercase;
                            font-size: 9px;
                            color: #000;
                            margin-top: 8px;
                            margin-bottom: 2px;
                        }
                        .text-block-box {
                            border: 1px solid #000;
                            min-height: 80px;
                            padding: 8px;
                            font-size: 9.5px;
                            font-weight: bold;
                            text-transform: uppercase;
                            margin-bottom: 10px;
                        }
                        .text-block-box-small {
                            border: 1px solid #000;
                            min-height: 25px;
                            padding: 5px;
                            font-size: 9.5px;
                            font-weight: bold;
                            text-transform: uppercase;
                            margin-bottom: 10px;
                        }
                        
                        /* Signatures */
                        .signature-table {
                            width: 100%;
                            border-collapse: collapse;
                            margin-top: 15px;
                        }
                        .signature-cell {
                            text-align: center;
                            vertical-align: bottom;
                            padding-top: 15px;
                        }
                        .signature-line {
                            width: 80%;
                            margin: 0 auto;
                            border-top: 1.5px solid #000;
                            padding-top: 4px;
                            font-size: 9px;
                            font-weight: bold;
                        }
                        .signature-sub {
                            font-size: 8px;
                            color: #000;
                            margin-top: 2px;
                            font-weight: bold;
                        }
                        
                        /* Page 2 Specific tables */
                        .p2-table {
                            width: 100%;
                            border-collapse: collapse;
                            margin-bottom: 10px;
                        }
                        .p2-table th, .p2-table td {
                            border: 1px solid #000;
                            padding: 6px;
                            text-align: center;
                            font-weight: bold;
                        }
                        .p2-table th {
                            background-color: #fff;
                            font-size: 8.5px;
                        }
                        .signature-image {
                            max-height: 45px;
                            object-fit: contain;
                            margin-bottom: -5px;
                            background: transparent;
                        }
                    </style>
                </head>
                <body>
                    <!-- PAGE 1: HOJA DE REFERENCIA -->
                    <div class="page">
                        <div>
                            <table class="header-table">
                                <tr>
                                    <td class="header-logo">
                                        <img src="${resolvedLogoSrc}" class="logo-img" alt="Logo Institucional" />
                                    </td>
                                    <td class="header-title">
                                        GRUPO MINERO BACIS
                                        <div class="header-subtitle">UNIDAD "EL HERRERO"</div>
                                        <div class="header-department">SERVICIOS MÉDICOS</div>
                                    </td>
                                    <td style="width: 80px;"></td>
                                </tr>
                            </table>
                            
                            <div class="document-title">Hoja de Referencia</div>
                            
                            <div class="folio-block" style="display:flex; justify-content:space-between; align-items:flex-end;">
                                <div style="font-size:9.5px; font-weight:bold; text-align:left;">
                                    Num Expediente: <span style="text-decoration:underline; font-weight:bold;">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</span>
                                </div>
                                <div style="text-align:right;">
                                    <span class="folio-lbl" style="color: #dc2626; font-size: 14px; font-weight: 900; letter-spacing: 0.5px;">FOLIO &nbsp; ${pase.folio || ''}</span>
                                </div>
                            </div>
                            
                            <table class="p1-fields-table">
                                <tr>
                                    <td class="p1-field-label" style="width: 15%;">Fecha</td>
                                    <td class="p1-field-value" style="width: 35%;">${formattedFecha}</td>
                                    <td class="p1-field-label" style="width: 15%; padding-left:20px;">Urgencia</td>
                                    <td style="width: 35%; vertical-align: middle;">
                                        <span style="background-color: #4b5563; color: #fff; padding: 2px 10px; font-weight: bold; border-radius: 2px; font-size: 10px;">${(pase.urgencia || 'NO').toUpperCase()}</span>
                                    </td>
                                </tr>
                                <tr>
                                    <td class="p1-field-label">Nombre de Paciente</td>
                                    <td class="p1-field-value" style="font-size:10px;">${(pase.pacientes?.nombre_completo || '').toUpperCase()}</td>
                                    <td class="p1-field-label" style="padding-left:20px;">Parentesco</td>
                                    <td class="p1-field-value">${displayParentesco.toUpperCase()}</td>
                                </tr>
                                <tr>
                                    <td class="p1-field-label">Nombre de Trabajador</td>
                                    <td class="p1-field-value">${displayWorkerName.toUpperCase()}</td>
                                    <td class="p1-field-label" style="padding-left:20px;">Salida</td>
                                    <td class="p1-field-value">${formattedFecha}</td>
                                </tr>
                                <tr>
                                    <td class="p1-field-label">Edad</td>
                                    <td class="p1-field-value">${(pase.edad || '').toUpperCase()}</td>
                                    <td class="p1-field-label" style="padding-left:20px;">Unidad a la que se refiere</td>
                                    <td class="p1-field-value">${unidadSeRefiereTexto}</td>
                                </tr>
                                <tr>
                                    <td class="p1-field-label">Unidad que refiere</td>
                                    <td class="p1-field-value">${unidadRefiereTexto}</td>
                                    <td class="p1-field-label" style="padding-left:20px;">Médico que acepta la referencia</td>
                                    <td class="p1-field-value">${(pase.medico_acepta || '').toUpperCase()}</td>
                                </tr>
                                <tr>
                                    <td class="p1-field-label">Servicio al que se envía</td>
                                    <td class="p1-field-value">${(pase.servicio_se_envia || '').toUpperCase()}</td>
                                    <td class="p1-field-label" style="padding-left:20px;">Acompañante</td>
                                    <td class="p1-field-value">${(pase.acompanante || '').toUpperCase()}</td>
                                </tr>
                            </table>
                            
                            <table style="width: 100%; border-collapse: collapse; margin-top: 10px; border-bottom: 2.5px solid #000; border-top: 2.5px solid #000; padding: 5px 0; margin-bottom: 12px;">
                                <tr>
                                    <td style="font-weight: bold; font-size: 10px; padding: 6px 0; letter-spacing: 0.5px;">
                                        <span style="font-weight: 900; margin-right: 15px;">SV:</span>
                                        TA: <span style="border-bottom: 1.5px solid #000; padding: 0 20px; color: blue; font-weight: bold; font-size: 10.5px;">${pase.sv_ta || '90/50'}</span> &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
                                        Temp: <span style="border-bottom: 1.5px solid #000; padding: 0 20px; color: blue; font-weight: bold; font-size: 10.5px;">${pase.sv_temp || '0'}</span> &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
                                        FR: <span style="border-bottom: 1.5px solid #000; padding: 0 20px; color: blue; font-weight: bold; font-size: 10.5px;">${pase.sv_fr || '0'}</span> &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
                                        FC: <span style="border-bottom: 1.5px solid #000; padding: 0 20px; color: blue; font-weight: bold; font-size: 10.5px;">${pase.sv_fc || '106'}</span> &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
                                        PESO <span style="border-bottom: 1.5px solid #000; padding: 0 20px; color: blue; font-weight: bold; font-size: 10.5px;">${pase.sv_peso || '53'}</span> &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
                                        TALLA <span style="border-bottom: 1.5px solid #000; padding: 0 20px; color: blue; font-weight: bold; font-size: 10.5px;">${pase.sv_talla || '0'}</span>
                                    </td>
                                </tr>
                            </table>
                            
                            <div class="text-block-title">Padecimiento actual:</div>
                            <div class="text-block-box">${(pase.padecimiento_actual || '').toUpperCase()}</div>
                            
                            <div class="text-block-title">Estudios paraclínicos:</div>
                            <div class="text-block-box-small">${(pase.estudios_paraclinicos || 'LOS NECESARIOS PARA EL PADECIMIENTO').toUpperCase()}</div>
                            
                            <div class="text-block-title">Impresión diagnóstica:</div>
                            <div class="text-block-box-small" style="color: blue; font-weight: bold;">${(pase.impresion_diagnostica || '').toUpperCase()}</div>
                            
                            <div class="text-block-title">Comentarios:</div>
                            <div class="text-block-box-small">${(pase.comentarios || '').toUpperCase()}</div>
                        </div>
                        
                        <div>
                            <table class="signature-table">
                                <tr>
                                    <td class="signature-cell" style="width: 50%;">
                                        ${sigRespHTML}
                                        <div class="signature-line">${nombreResp}</div>
                                        <div class="signature-sub">
                                            Nombre y firma de quien autoriza (Médico Responsable)<br/>
                                            <span style="color: blue; font-weight: bold;">CÉDULA PROFESIONAL: ${cedulaResp ? cedulaResp : '<span style="color:#dc2626;">(FALTA CÉDULA JEFE MÉDICO)</span>'}</span>
                                        </div>
                                    </td>
                                    <td class="signature-cell" style="width: 50%;">
                                        ${sigRefiereHTML}
                                        <div class="signature-line">${nombreRef}</div>
                                        <div class="signature-sub">
                                            Nombre y firma del médico que realizó la consulta / refiere<br/>
                                            <span style="color: blue; font-weight: bold;">CÉDULA PROFESIONAL: ${cedulaRef ? cedulaRef : '<span style="color:#6b7280;">(PENDIENTE)</span>'}</span>
                                        </div>
                                    </td>
                                </tr>
                            </table>
                        </div>
                    </div>
                    
                    <!-- PAGE 2: PASE MÉDICO / VIÁTICOS -->
                    <div class="page">
                        <div>
                            <table class="header-table">
                                <tr>
                                    <td class="header-logo">
                                        <img src="${resolvedLogoSrc}" class="logo-img" alt="Logo Institucional" />
                                    </td>
                                    <td class="header-title" style="text-align: left; padding-left: 15px;">
                                        Grupo Minero Bacís S.A. de C.V.
                                        <div class="header-subtitle">Unidad "El Herrero"</div>
                                    </td>
                                    <td style="vertical-align: top; text-align: right; width: 140px;">
                                        <div style="border: 2px solid #dc2626; padding: 4px 12px; font-weight: 900; font-size: 12px; display: inline-block; text-align: center; color: #dc2626;">
                                            FOLIO &nbsp; ${pase.folio || ''}
                                        </div>
                                    </td>
                                </tr>
                            </table>
                            
                            <table style="width: 100%; border-collapse: collapse; margin-top: 10px;">
                                <tr>
                                    <td style="border: 1px solid #000; padding: 5px; width: 75%;">
                                        <div style="font-size: 7.5px; font-weight: bold; color: #555; text-transform: uppercase;">Nombre del paciente</div>
                                        <div style="font-size: 10px; color: blue; font-weight: 800; text-transform: uppercase; margin-top: 1px;">${(pase.pacientes?.nombre_completo || '').toUpperCase()}</div>
                                    </td>
                                    <td style="border: 1px solid #000; padding: 5px; width: 25%;">
                                        <div style="font-size: 7.5px; font-weight: bold; color: #555; text-transform: uppercase;">Edad:</div>
                                        <div style="font-size: 10px; color: blue; font-weight: 800; text-transform: uppercase; margin-top: 1px;">${(pase.edad || '').toUpperCase()}</div>
                                    </td>
                                </tr>
                                <tr>
                                    <td style="border: 1px solid #000; padding: 5px;">
                                        <div style="font-size: 7.5px; font-weight: bold; color: #555; text-transform: uppercase;">Nombre del trabajador</div>
                                        <div style="font-size: 10px; color: blue; font-weight: 800; text-transform: uppercase; margin-top: 1px;">${displayWorkerName.toUpperCase()}</div>
                                    </td>
                                    <td style="border: 1px solid #000; padding: 5px;">
                                        <div style="font-size: 7.5px; font-weight: bold; color: #555; text-transform: uppercase;">Edad:</div>
                                        <div style="font-size: 10px; color: blue; font-weight: 800; text-transform: uppercase; margin-top: 1px;">&nbsp;</div>
                                    </td>
                                </tr>
                                <tr>
                                    <td style="border: 1px solid #000; padding: 5px;" colspan="2">
                                        <table style="width: 100%; border-collapse: collapse; border: none;">
                                            <tr>
                                                <td style="border: none; padding: 0; width: 33%; font-size: 9px; font-weight: bold;">
                                                    <span style="color: #555; font-size: 8px; text-transform: uppercase;">Puesto:</span> 
                                                    <span style="color: blue; font-size: 9px; font-weight: 800; margin-left: 5px; text-transform: uppercase;">${(pase.empleados?.puesto || '').toUpperCase()}</span>
                                                </td>
                                                <td style="border: none; padding: 0; width: 33%; font-size: 9px; font-weight: bold;">
                                                    <span style="color: #555; font-size: 8px; text-transform: uppercase;">Departamento:</span> 
                                                    <span style="color: blue; font-size: 9px; font-weight: 800; margin-left: 5px; text-transform: uppercase;">${(pase.departamento_pasajero || '').toUpperCase()}</span>
                                                </td>
                                                <td style="border: none; padding: 0; width: 34%; font-size: 9px; font-weight: bold;">
                                                    <span style="color: #555; font-size: 8px; text-transform: uppercase;">Antigüedad:</span> 
                                                    <span style="color: blue; font-size: 9px; font-weight: 800; margin-left: 5px; text-transform: uppercase;">${(pase.antiguedad || '').toUpperCase()}</span>
                                                </td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                            </table>
                            
                            <table class="p2-table" style="margin-top: 12px; width: 100%;">
                                <thead>
                                    <tr>
                                        <th style="width: 50%; font-size: 8.5px; border: 1.2px solid #000;">Fecha de salida de la unidad</th>
                                        <th style="width: 50%; font-size: 8.5px; border: 1.2px solid #000;">Medio de transporte</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td style="color: blue; padding: 6px; font-size: 10px; border: 1.2px solid #000;">${formattedFechaSalidaUnidad.toUpperCase()}</td>
                                        <td style="color: blue; padding: 6px; font-size: 10px; border: 1.2px solid #000;">${(pase.medio_transporte || 'VIA TERRESTRE').toUpperCase()}</td>
                                    </tr>
                                </tbody>
                            </table>
                            
                            <table class="p2-table" style="margin-top: 8px; width: 100%;">
                                <thead>
                                    <tr>
                                        <th style="width: 50%; font-size: 8.5px; border: 1.2px solid #000;">Fecha que debe presentarse a consulta</th>
                                        <th style="width: 50%; font-size: 8.5px; border: 1.2px solid #000;">Fecha en que se presentó a consulta</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td style="color: blue; padding: 6px; font-size: 10px; border: 1.2px solid #000; text-align: center;">${formattedFechaConsulta.toUpperCase()}</td>
                                        <td style="color: blue; padding: 6px; font-size: 10px; border: 1.2px solid #000; text-align: center; height: 35px;">
                                            ${pase.fecha_presento_consulta ? formattedFechaPresentoConsulta.toUpperCase() : '&nbsp;'}
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                            
                            <table style="width: 100%; border-collapse: collapse; margin-top: 12px; border: 1px solid #000;">
                                <tr>
                                    <td style="border: 1px solid #000; padding: 5px; width: 40%; font-weight: bold; font-size: 9px;">Nombre Firma y cédula de Médico responsable de Unidad</td>
                                    <td style="border: 1px solid #000; padding: 5px; width: 60%; font-size: 9.5px; color: blue; font-weight: bold;">
                                        <div style="display: flex; justify-content: space-between; align-items: center;">
                                            <div>
                                                <div>${nombreResp}</div>
                                                <div style="font-size: 8.5px; color: blue; margin-top: 2px;">CÉDULA PROFESIONAL: ${cedulaResp ? cedulaResp : '<span style="color:#dc2626;">(FALTA CÉDULA JEFE MÉDICO)</span>'}</div>
                                            </div>
                                            ${sigRespP2HTML}
                                        </div>
                                    </td>
                                </tr>
                                <tr>
                                    <td style="border: 1px solid #000; padding: 5px; font-weight: bold; font-size: 9px;">Se requiere atención de especialista:</td>
                                    <td style="border: 1px solid #000; padding: 5px; font-size: 9.5px; color: blue; font-weight: bold;">
                                        Si &nbsp; <span style="font-size: 12px; font-family: sans-serif; font-weight: normal;">${pase.requiere_especialista ? '❶' : '◯'}</span> &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; No &nbsp; <span style="font-size: 12px; font-family: sans-serif; font-weight: normal;">${!pase.requiere_especialista ? '❶' : '◯'}</span>
                                    </td>
                                </tr>
                            </table>

                            <div style="border: 1px solid #000; border-top: none; padding: 8px; font-weight: bold; font-size: 9px;">
                                Fecha de cita y Observaciones Médicas:
                                <div style="min-height: 65px; color: blue; font-size: 10.5px; padding: 6px 0; font-weight: bold;">
                                    ${formattedFechaCita.toUpperCase()}
                                    <div style="color: blue; font-size: 10px; font-weight: normal; margin-top: 6px; line-height: 1.4;">
                                        ${(pase.comentarios || '').toUpperCase()}
                                    </div>
                                </div>
                            </div>

                            <div style="border: 1px solid #000; border-top: none; padding: 8px; font-weight: bold; font-size: 9px;">
                                Firma y sello de Consultorio Médico Industrial:
                                <div style="min-height: 105px; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #666; font-size: 10px; font-weight: bold; border: 1.5px dashed #aaa; margin-top: 6px; border-radius: 4px; padding: 10px;">
                                    <div>[ CONSULTORIO MÉDICO INDUSTRIAL SANTA MARÍA - SELLO Y FIRMA DE ATENCIÓN ]</div>
                                    <div style="font-size: 8px; font-weight: normal; margin-top: 4px; color: #888;">ESPACIO EXCLUSIVO PARA SELLO DE ASISTENCIA Y RECIBIDO EN CLÍNICA / HOSPITAL</div>
                                </div>
                            </div>
                        </div>
                        
                        <!-- SECCIÓN EXCLUSIVA DE CONTABILIDAD Y R.H. -->
                        <div style="margin-top: 12px;">
                            <!-- Barra superior de Título con borde -->
                            <div style="border: 2px solid #555; background-color: #e5e7eb; padding: 2px 0; text-align: center; font-weight: 900; font-size: 10px; color: #000; margin-bottom: 4px;">
                                Uso exclusivo de Contabilidad y R.H.
                            </div>

                            <!-- Tabla Principal enmarcada en negro -->
                            <table style="width: 100%; border-collapse: collapse; border: 2px solid #000; background: #fff;">
                                <!-- Fila 1: Header Subrayado -->
                                <tr>
                                    <th colspan="4" style="border: 1px solid #000; padding: 4px; font-weight: 900; font-size: 9px; text-align: center; background-color: #fff; color: #000;">
                                        <u>Viáticos proporcionados en Unidad el Herrero</u>
                                    </th>
                                </tr>

                                <!-- Fila 2: Column Headers -->
                                <tr style="height: 24px;">
                                    <td style="border: 1px solid #000; width: 28%; text-align: center; font-weight: bold; font-size: 8.5px; vertical-align: middle; color: #000;">
                                        Días de viáticos
                                    </td>
                                    <td style="border: 1px solid #000; width: 27%; text-align: center; font-weight: bold; font-size: 8.5px; vertical-align: middle; color: #000;">
                                        Cantidad diaria
                                    </td>
                                    <td style="border: 1px solid #000; width: 33%;"></td>
                                    <td rowspan="2" style="border: 1px solid #000; width: 12%; text-align: center; vertical-align: top; padding-top: 4px; font-weight: bold; font-size: 9px; color: #000;">
                                        Total
                                    </td>
                                </tr>

                                <!-- Fila 3: Values Row -->
                                <tr style="height: 32px;">
                                    <td style="border: 1px solid #000;"></td>
                                    <td style="border: 1px solid #000;"></td>
                                    <td style="border: 1px solid #000;"></td>
                                </tr>

                                <!-- Fila 4: Nombre y firma de recibido 1 -->
                                <tr style="height: 32px;">
                                    <td colspan="2" style="border: 1px solid #000; text-align: center; vertical-align: bottom; padding-bottom: 3px; font-weight: bold; font-size: 8.5px; color: #000;">
                                        Nombre y firma de recibido
                                    </td>
                                    <td colspan="2" style="border: 1px solid #000;"></td>
                                </tr>

                                <!-- Fila 5: Nombre y firma de recibido 2 / Autorizó -->
                                <tr style="height: 32px;">
                                    <td colspan="2" style="border: 1px solid #000; text-align: center; vertical-align: bottom; padding-bottom: 3px; font-weight: bold; font-size: 8.5px; color: #000;">
                                        Nombre y firma de recibido
                                    </td>
                                    <td colspan="2" style="border: 1px solid #000; text-align: center; vertical-align: bottom; padding-bottom: 3px; font-weight: bold; font-size: 8.5px; color: #000;">
                                        Autorizó
                                    </td>
                                </tr>

                                <!-- Fila 6: Firma de Contraloría / Firma de caja / Centro de Costo -->
                                <tr style="height: 34px;">
                                    <td style="border: 1px solid #000; text-align: center; vertical-align: bottom; padding-bottom: 3px; font-weight: bold; font-size: 8.5px; color: #000;">
                                        Firma de Contraloria
                                    </td>
                                    <td style="border: 1px solid #000; text-align: center; vertical-align: bottom; padding-bottom: 3px; font-weight: bold; font-size: 8.5px; color: #000;">
                                        Firma de caja
                                    </td>
                                    <td colspan="2" style="border: 1px solid #000; text-align: center; vertical-align: bottom; padding-bottom: 3px; font-weight: bold; font-size: 8.5px; color: #000;">
                                        Centro de Costo
                                    </td>
                                </tr>
                            </table>
                        </div>
                    </div>
                </body>
            </html>
        `;
        printHtmlDocumentSafely(htmlContent)
    }
    const handlePrintHotelPase = (pase: any) => {
        const resolvedLogoSrc = logoBase64 || `${window.location.origin}/logo-bacis.png`

        const pacienteNombre = (pase.pacientes?.nombre_completo || pase.nombre_trabajador || '').toUpperCase()
        const acompananteNombre = (pase.acompanante && pase.acompanante !== 'NO REQUIERE' && pase.acompanante !== 'SI' && pase.acompanante !== 'NO') 
            ? pase.acompanante.toUpperCase() 
            : (pase.acompanante === 'SI' ? 'REQUIERE ACOMPAÑANTE (VERIFICAR EN CLÍNICA)' : 'SIN ACOMPAÑANTE / NO REQUIERE')

        const fechaSalidaCorta = pase.fecha_salida ? new Date(pase.fecha_salida + 'T12:00:00').toLocaleDateString('es-ES', {
            day: '2-digit', month: '2-digit', year: 'numeric'
        }) : new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })

        const fechaSalidaLarga = pase.fecha_salida ? new Date(pase.fecha_salida + 'T12:00:00').toLocaleDateString('es-ES', {
            weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
        }) : new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

        const hotelNombre = (pase.hotel_nombre || 'HOTEL DEL CENTRO').toUpperCase()

        const hotelHtml = `
            <html>
                <head>
                    <title>Pase de Hotel - ${pacienteNombre}</title>
                    <style>
                        @page {
                            size: letter portrait;
                            margin: 0;
                        }
                        body {
                            font-family: Arial, sans-serif;
                            margin: 0;
                            padding: 0;
                            color: #000;
                            background: #fff;
                            box-sizing: border-box;
                        }
                        .page-container {
                            width: 215.9mm;
                            height: 279.4mm;
                            display: flex;
                            flex-direction: column;
                            justify-content: space-between;
                            box-sizing: border-box;
                            padding: 10mm 15mm;
                            position: relative;
                        }
                        .half-ticket {
                            height: 120mm;
                            display: flex;
                            flex-direction: column;
                            justify-content: space-between;
                            box-sizing: border-box;
                            padding: 4mm 6mm;
                        }
                        .header-box {
                            display: flex;
                            align-items: center;
                            justify-content: space-between;
                            border-bottom: 2px solid #000;
                            padding-bottom: 6px;
                            margin-bottom: 12px;
                        }
                        .header-text {
                            font-weight: bold;
                            font-size: 13px;
                            line-height: 1.3;
                        }
                        .header-logo-img {
                            height: 35px;
                            object-fit: contain;
                        }
                        .sub-title {
                            text-align: center;
                            font-weight: bold;
                            font-size: 13px;
                            margin: 8px 0 15px 0;
                            text-decoration: underline;
                        }
                        .table-favor {
                            width: 100%;
                            border-collapse: collapse;
                            margin-bottom: 15px;
                        }
                        .table-favor th {
                            text-align: left;
                            font-size: 12px;
                            font-weight: bold;
                            padding: 5px 8px;
                            width: 150px;
                        }
                        .table-favor td {
                            text-align: left;
                            font-size: 12px;
                            padding: 5px 8px;
                            border-bottom: 1px solid #000;
                            font-weight: normal;
                        }
                        .row-salida {
                            display: flex;
                            align-items: center;
                            margin-top: 10px;
                            margin-bottom: 15px;
                            font-size: 12px;
                            font-weight: bold;
                        }
                        .row-salida .salida-val {
                            flex-grow: 1;
                            max-width: 320px;
                            border-bottom: 1px solid #000;
                            text-align: center;
                            margin-left: 15px;
                            font-weight: normal;
                        }
                        .signatures {
                            display: flex;
                            justify-content: space-between;
                            align-items: flex-end;
                            margin-top: auto;
                            padding-top: 10px;
                        }
                        .sig-box {
                            width: 220px;
                            text-align: center;
                            font-size: 11px;
                            font-weight: bold;
                        }
                        .sig-line {
                            border-bottom: 1px solid #000;
                            height: 25px;
                            margin-bottom: 4px;
                        }
                        .cut-line {
                            border-top: 2px dashed #333;
                            margin: 0;
                            position: relative;
                            width: 100%;
                            text-align: center;
                        }
                        .cut-icon {
                            position: absolute;
                            top: -10px;
                            left: 50%;
                            transform: translateX(-50%);
                            background: #fff;
                            padding: 0 15px;
                            font-size: 10px;
                            color: #555;
                            font-weight: bold;
                            letter-spacing: 1px;
                        }
                    </style>
                </head>
                <body>
                    <div class="page-container">
                        <!-- PARTE SUPERIOR (ORIGINAL) -->
                        <div class="half-ticket">
                            <div>
                                <div class="header-box">
                                    <div class="header-text">
                                        GRUPO MINERO BACIS S.A. DE C.V.<br>
                                        UNIDAD "EL HERRERO"
                                    </div>
                                    <img src="${resolvedLogoSrc}" class="header-logo-img" alt="Logo Institucional" />
                                </div>
                                <div class="sub-title">
                                    HOSPEDAJE EN ${hotelNombre}
                                </div>
                                <table class="table-favor">
                                    <tr>
                                        <th colspan="2" style="border-bottom: 1px solid #000; background:#f5f5f5; font-size:10px;">A FAVOR DE</th>
                                    </tr>
                                    <tr>
                                        <th>PASE MEDICO</th>
                                        <td>${pacienteNombre}</td>
                                    </tr>
                                    <tr>
                                        <th>ACOMPAÑANTE</th>
                                        <td>${acompananteNombre}</td>
                                    </tr>
                                </table>
                                <div class="row-salida">
                                    <span>SALIDA DE LA UNIDAD</span>
                                    <span class="salida-val">${fechaSalidaLarga.toUpperCase()}</span>
                                </div>
                            </div>
                            <div class="signatures">
                                <div class="sig-box">
                                    <div class="sig-line"></div>
                                    FIRMA TRABAJADOR
                                </div>
                                <div class="sig-box">
                                    <div class="sig-line"></div>
                                    FIRMA RH UNIDAD
                                </div>
                            </div>
                        </div>

                        <!-- LÍNEA DE CORTE -->
                        <div class="cut-line">
                            <span class="cut-icon">✂ -- CORTAR POR AQUÍ (COPIA Y ORIGINAL) -- ✂</span>
                        </div>

                        <!-- PARTE INFERIOR (COPIA) -->
                        <div class="half-ticket">
                            <div>
                                <div class="header-box">
                                    <div class="header-text">
                                        GRUPO MINERO BACIS S.A. DE C.V.<br>
                                        UNIDAD "EL HERRERO"
                                    </div>
                                    <img src="${resolvedLogoSrc}" class="header-logo-img" alt="Logo Institucional" />
                                </div>
                                <div class="sub-title">
                                    HOSPEDAJE EN ${hotelNombre}
                                </div>
                                <table class="table-favor">
                                    <tr>
                                        <th colspan="2" style="border-bottom: 1px solid #000; background:#f5f5f5; font-size:10px;">A FAVOR DE</th>
                                    </tr>
                                    <tr>
                                        <th>PASE MEDICO</th>
                                        <td>${pacienteNombre}</td>
                                    </tr>
                                    <tr>
                                        <th>ACOMPAÑANTE</th>
                                        <td>${acompananteNombre}</td>
                                    </tr>
                                </table>
                                <div class="row-salida">
                                    <span>SALIDA DE LA UNIDAD</span>
                                    <span class="salida-val">${fechaSalidaLarga.toUpperCase()}</span>
                                </div>
                            </div>
                            <div class="signatures">
                                <div class="sig-box">
                                    <div class="sig-line"></div>
                                    FIRMA TRABAJADOR
                                </div>
                                <div class="sig-box">
                                    <div class="sig-line"></div>
                                    FIRMA RH UNIDAD
                                </div>
                            </div>
                        </div>
                    </div>
                </body>
            </html>
        `
        printHtmlDocumentSafely(hotelHtml)
    }

    const filteredPases = pases.filter(p => {
        const query = searchQuery.toLowerCase()
        const matchText = (p.pacientes?.nombre_completo || '').toLowerCase().includes(query) ||
                          (p.folio || '').toLowerCase().includes(query)
        
        if (filterMode === 'compartidos') return matchText && p.compartido_departamentos === true
        if (filterMode === 'solo_medicos') return matchText && p.compartido_departamentos === false
        return matchText
    })

    const [copiedExcel, setCopiedExcel] = useState(false)
    const handleCopyPasesForExcel = async () => {
        if (filteredPases.length === 0) return alert('No hay pases médicos para copiar')
        const headers = ['Folio', 'Fecha Salida', 'Fecha Retorno', 'Paciente', 'Parentesco', 'Trabajador Titular', 'Acompañante', 'Destino', 'Servicio / Motivo', 'Medio Transporte', 'Estatus']
        const tsvRows = filteredPases.map((p: any) => [
            p.folio || '',
            p.fecha_salida || '',
            p.fecha_retorno || '',
            p.pacientes?.nombre_completo || '',
            p.parentesco || '',
            p.nombre_trabajador || '',
            p.acompanante || '',
            p.clinica_destino?.nombre || p.unidad_se_refiere || '',
            p.servicio_se_envia || p.motivo || '',
            p.medio_transporte || '',
            p.estatus || ''
        ].map((val: any) => String(val || '').replace(/\t/g, ' ').replace(/\r?\n/g, ' ')).join('\t'))
        
        const tsv = [headers.join('\t'), ...tsvRows].join('\n')
        await navigator.clipboard.writeText(tsv)
        setCopiedExcel(true)
        setTimeout(() => setCopiedExcel(false), 2500)
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-6 rounded-2xl shadow-sm border border-zinc-100 gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-zinc-800 flex items-center gap-2">
                        <Hospital className="w-6 h-6 text-amber-500" />
                        Pases Médicos Oficiales
                    </h1>
                    <p className="text-zinc-500 text-sm mt-1">Generación y exportación de pases de traslado y viáticos</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <button
                        type="button"
                        onClick={handleCopyPasesForExcel}
                        className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all shadow-xs ${
                            copiedExcel
                                ? 'bg-green-600 text-white'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
                        }`}
                        title="Copiar tabla para pegar directamente en Excel (Ctrl + V)"
                    >
                        {copiedExcel ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        <span>{copiedExcel ? '¡Copiado para Excel!' : 'Copiar para Excel'}</span>
                    </button>
                    <button
                        onClick={() => {
                            const nextShow = !showForm
                            setShowForm(nextShow)
                            if (nextShow) {
                                setEditFolioManual(false)
                                setFormData(prev => ({
                                    ...prev,
                                    folio: prev.folio || generateNextFolio(pases)
                                }))
                            }
                        }}
                        className="bg-zinc-900 text-white px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 hover:bg-zinc-800 transition-colors"
                    >
                        <Plus className="w-4 h-4" />
                        {showForm ? 'Cancelar' : 'Generar Pase'}
                    </button>
                </div>
            </div>

            {showForm && (
                <form onSubmit={handleSubmit} className="bg-white p-6 rounded-2xl shadow-sm border border-zinc-100 space-y-6">
                    <h2 className="text-lg font-bold text-zinc-900 border-b pb-3 flex items-center gap-2">
                        <Plane className="w-5 h-5 text-zinc-400" />
                        Nuevo Registro de Referencia Médica y Traslado
                    </h2>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                        {/* Paciente y Folio */}
                        <div className="col-span-1 md:col-span-2 space-y-1.5">
                            <label className="block text-xs font-bold text-zinc-700 uppercase mb-0.5">Paciente (Filtrar por nombre)</label>
                            <input 
                                type="text"
                                placeholder="Escribe para buscar paciente en la lista..."
                                className="w-full rounded-xl border-zinc-200 bg-white px-4 py-2 text-xs font-bold shadow-xs focus:ring-1 focus:ring-amber-500"
                                value={filterPatientName}
                                onChange={e => setFilterPatientName(e.target.value)}
                            />
                            <select 
                                required className="w-full rounded-xl border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs font-bold"
                                value={formData.id_paciente}
                                onChange={e => handlePacienteChange(e.target.value)}
                            >
                                <option value="">Seleccione paciente ({filteredPacientesForDropdown.length} encontrados)...</option>
                                {filteredPacientesForDropdown.map(p => (
                                    <option key={p.id_paciente} value={p.id_paciente}>
                                        {p.nombre_completo} {p.es_poblacion_general ? '(Público General)' : `(${p.parentesco || 'Trabajador'})`}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="bg-amber-50/60 p-3 rounded-2xl border border-amber-200/80 shadow-xs">
                            <div className="flex items-center justify-between mb-1.5">
                                <label className="block text-[11px] font-black text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                                    <FolderLock className="w-3.5 h-3.5 text-amber-600" />
                                    Folio Pase (Consecutivo)
                                </label>
                                <button
                                    type="button"
                                    onClick={() => setEditFolioManual(!editFolioManual)}
                                    className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-lg border transition-all flex items-center gap-1 ${
                                        editFolioManual 
                                            ? "bg-red-500 text-white border-red-600 shadow-xs hover:bg-red-600" 
                                            : "bg-white text-zinc-700 border-zinc-200 hover:border-amber-400"
                                    }`}
                                >
                                    {editFolioManual ? (
                                        <>
                                            <Lock className="w-3 h-3" /> Bloquear
                                        </>
                                    ) : (
                                        <>
                                            <Unlock className="w-3 h-3" /> Manual
                                        </>
                                    )}
                                </button>
                            </div>
                            <input 
                                required type="text" disabled={!editFolioManual}
                                className={`w-full rounded-xl px-3.5 py-2 text-xs font-mono font-black transition-all ${
                                    editFolioManual 
                                        ? "bg-white border-2 border-red-400 text-red-700 shadow-inner" 
                                        : "bg-zinc-100/90 border border-zinc-200 text-amber-900 cursor-not-allowed"
                                }`}
                                value={formData.folio}
                                onChange={e => setFormData({...formData, folio: e.target.value.toUpperCase()})}
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Urgencia</label>
                            <select 
                                className="w-full rounded-xl border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs font-bold"
                                value={formData.urgencia}
                                onChange={e => setFormData({...formData, urgencia: e.target.value})}
                            >
                                <option value="NO">NO</option>
                                <option value="SÍ">SÍ</option>
                            </select>
                        </div>

                        {/* Ficha paciente */}
                        <div>
                            <label className="block text-xs font-bold text-zinc-500 uppercase mb-1">Parentesco</label>
                            <input 
                                disabled type="text"
                                className="w-full rounded-xl border-zinc-200 bg-zinc-100 px-4 py-2.5 text-xs text-zinc-500"
                                value={formData.parentesco}
                            />
                        </div>
                        <div className="col-span-1 md:col-span-2">
                            <label className="block text-xs font-bold text-zinc-500 uppercase mb-1">Nombre Trabajador Relacionado</label>
                            <input 
                                disabled type="text"
                                className="w-full rounded-xl border-zinc-200 bg-zinc-100 px-4 py-2.5 text-xs text-zinc-500"
                                value={formData.nombre_trabajador}
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-zinc-500 uppercase mb-1">Edad Paciente</label>
                            <input 
                                disabled type="text"
                                className="w-full rounded-xl border-zinc-200 bg-zinc-100 px-4 py-2.5 text-xs text-zinc-500"
                                value={formData.edad}
                            />
                        </div>

                        {/* Edad Trabajador y Antigüedad */}
                        <div>
                            <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">F. Nacimiento Trabajador</label>
                            <input 
                                type="date"
                                className="w-full rounded-xl border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs font-bold"
                                value={formData.fecha_nacimiento_trabajador}
                                onChange={e => handleWorkerBirthdateChange(e.target.value)}
                            />
                            {formData.edad_trabajador && (
                                <p className="text-[10px] text-zinc-500 mt-1 font-bold">Edad: {formData.edad_trabajador}</p>
                            )}
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Antigüedad en Trabajo</label>
                            <input 
                                type="text"
                                placeholder="Ej. 3 años, 6 meses"
                                className="w-full rounded-xl border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs font-bold"
                                value={formData.antiguedad}
                                onChange={e => setFormData({...formData, antiguedad: e.target.value})}
                            />
                        </div>

                        {/* Acompañante */}
                        <div>
                            <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Acompañante de Viaje</label>
                            <input 
                                type="text"
                                className="w-full rounded-xl border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs font-bold"
                                value={formData.acompanante}
                                onChange={e => setFormData({...formData, acompanante: e.target.value})}
                                placeholder="NO REQUIERE"
                            />
                        </div>
                    </div>

                    {/* Clínicas y Destinos */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 bg-zinc-50/50 p-4 rounded-xl border border-zinc-150">
                        <div>
                            <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Clínica de Origen (Fijo)</label>
                            <select 
                                required className="w-full rounded-xl border-zinc-200 bg-white px-4 py-2.5 text-xs font-bold"
                                value={formData.id_clinica_origen}
                                onChange={e => setFormData({...formData, id_clinica_origen: e.target.value})}
                            >
                                <option value="">Seleccione origen...</option>
                                {clinicas.filter(c => c.activo !== false).map(c => (
                                    <option key={c.id_clinica} value={c.id_clinica}>{c.nombre} ({c.tipo})</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Clínica de Destino (Externa)</label>
                            <select 
                                required className="w-full rounded-xl border-zinc-200 bg-white px-4 py-2.5 text-xs font-bold"
                                value={formData.id_clinica_destino}
                                onChange={e => setFormData({...formData, id_clinica_destino: e.target.value})}
                            >
                                <option value="">Seleccione destino...</option>
                                {clinicas.filter(c => c.activo !== false).map(c => (
                                    <option key={c.id_clinica} value={c.id_clinica}>{c.nombre} ({c.tipo})</option>
                                ))}
                            </select>
                        </div>
                        <div className="space-y-1">
                            <label className="block text-[10px] font-black text-amber-800 uppercase mb-0.5">Unidad de Destino (Impresión Ficha):</label>
                            <input 
                                type="text" required
                                className="w-full rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-1.5 text-[11px] font-bold text-amber-950 shadow-inner"
                                value={formData.unidad_se_refiere}
                                onChange={e => setFormData({...formData, unidad_se_refiere: e.target.value.toUpperCase()})}
                            />
                        </div>
                    </div>

                    {/* Signos Vitales Block */}
                    <div className="bg-zinc-50 p-4 rounded-xl border border-zinc-150 space-y-3">
                        <h3 className="text-xs font-black text-zinc-700 uppercase tracking-widest flex items-center gap-1.5">
                            <Stethoscope className="w-4 h-4 text-amber-500" /> Signos Vitales
                        </h3>
                        <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
                            <div>
                                <label className="block text-[10px] font-bold text-zinc-600 uppercase mb-1">Tensión Art. (TA)</label>
                                <input type="text" className="w-full rounded-lg border-zinc-200 bg-white p-2 text-xs font-bold" value={formData.sv_ta} onChange={e => setFormData({...formData, sv_ta: e.target.value})} placeholder="100/60" />
                            </div>
                            <div>
                                <label className="block text-[10px] font-bold text-zinc-600 uppercase mb-1">Temp (&deg;C)</label>
                                <input type="text" className="w-full rounded-lg border-zinc-200 bg-white p-2 text-xs font-bold" value={formData.sv_temp} onChange={e => setFormData({...formData, sv_temp: e.target.value})} placeholder="36.4" />
                            </div>
                            <div>
                                <label className="block text-[10px] font-bold text-zinc-600 uppercase mb-1">F. Resp. (FR)</label>
                                <input type="text" className="w-full rounded-lg border-zinc-200 bg-white p-2 text-xs font-bold" value={formData.sv_fr} onChange={e => setFormData({...formData, sv_fr: e.target.value})} placeholder="16" />
                            </div>
                            <div>
                                <label className="block text-[10px] font-bold text-zinc-600 uppercase mb-1">F. Card. (FC)</label>
                                <input type="text" className="w-full rounded-lg border-zinc-200 bg-white p-2 text-xs font-bold" value={formData.sv_fc} onChange={e => setFormData({...formData, sv_fc: e.target.value})} placeholder="84" />
                            </div>
                            <div>
                                <label className="block text-[10px] font-bold text-zinc-600 uppercase mb-1">Peso (kg)</label>
                                <input type="text" className="w-full rounded-lg border-zinc-200 bg-white p-2 text-xs font-bold" value={formData.sv_peso} onChange={e => setFormData({...formData, sv_peso: e.target.value})} placeholder="0" />
                            </div>
                            <div>
                                <label className="block text-[10px] font-bold text-zinc-600 uppercase mb-1">Talla</label>
                                <input type="text" className="w-full rounded-lg border-zinc-200 bg-white p-2 text-xs font-bold" value={formData.sv_talla} onChange={e => setFormData({...formData, sv_talla: e.target.value})} placeholder="1.70" />
                            </div>
                        </div>
                    </div>

                    {/* Diagnósticos */}
                    <div className="space-y-4">
                        <div>
                            <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Padecimiento Actual / Antecedentes</label>
                            <textarea 
                                required rows={3}
                                className="w-full rounded-xl border-zinc-200 bg-zinc-50 px-4 py-2 text-xs font-bold"
                                value={formData.padecimiento_actual}
                                onChange={e => setFormData({...formData, padecimiento_actual: e.target.value})}
                            />
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <div>
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Estudios Paraclínicos</label>
                                <input type="text" className="w-full rounded-xl border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs font-bold" value={formData.estudios_paraclinicos} onChange={e => setFormData({...formData, estudios_paraclinicos: e.target.value})} />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Impresión Diagnóstica</label>
                                <input required type="text" className="w-full rounded-xl border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs font-bold" value={formData.impresion_diagnostica} onChange={e => setFormData({...formData, impresion_diagnostica: e.target.value})} />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Comentarios de Envío</label>
                                <input type="text" className="w-full rounded-xl border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs font-bold" value={formData.comentarios} onChange={e => setFormData({...formData, comentarios: e.target.value})} />
                            </div>
                        </div>
                    </div>

                    {/* Médicos y Viáticos */}
                    <div className="bg-zinc-50/50 p-4 rounded-xl border border-zinc-150 space-y-4">
                        <h3 className="text-xs font-black text-zinc-700 uppercase tracking-widest flex items-center gap-1.5">
                            <Building className="w-4 h-4 text-emerald-600" /> Control y Médicos Autorizados
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <div>
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Médico que Refiere</label>
                                <select 
                                    className="w-full rounded-xl border-zinc-200 bg-white px-4 py-2.5 text-xs font-bold"
                                    value={formData.medico_refiere}
                                    onChange={e => handleDoctorRefiereSelect(e.target.value)}
                                >
                                    <option value="">Seleccione médico tratante...</option>
                                    {medicos.map(m => (
                                        <option key={m.id} value={m.nombre_completo}>{m.nombre_completo}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Cédula Profesional</label>
                                <input required type="text" className="w-full rounded-xl border-zinc-200 bg-white px-4 py-2.5 text-xs font-bold" value={formData.cedula_refiere} onChange={e => setFormData({...formData, cedula_refiere: e.target.value})} />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Medio de Transporte</label>
                                <input required type="text" className="w-full rounded-xl border-zinc-200 bg-white px-4 py-2.5 text-xs font-bold" value={formData.medio_transporte} onChange={e => setFormData({...formData, medio_transporte: e.target.value})} />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Fecha de Salida Unidad</label>
                                <input required type="date" className="w-full rounded-xl border-zinc-200 bg-white px-4 py-2.5 text-xs font-bold" value={formData.fecha_salida_unidad} onChange={e => setFormData({...formData, fecha_salida_unidad: e.target.value})} />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Fecha Programada de Consulta</label>
                                <input required type="date" className="w-full rounded-xl border-zinc-200 bg-white px-4 py-2.5 text-xs font-bold" value={formData.fecha_consulta} onChange={e => setFormData({...formData, fecha_consulta: e.target.value})} />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Fecha Real que se Presentó</label>
                                <input type="date" className="w-full rounded-xl border-zinc-200 bg-white px-4 py-2.5 text-xs font-bold" value={formData.fecha_presento_consulta} onChange={e => setFormData({...formData, fecha_presento_consulta: e.target.value})} />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Médico Responsable de Unidad</label>
                                <select 
                                    className="w-full rounded-xl border-zinc-200 bg-white px-4 py-2.5 text-xs font-bold"
                                    value={formData.medico_responsable_unidad}
                                    onChange={e => handleDoctorResponsableSelect(e.target.value)}
                                >
                                    <option value="">Seleccione médico de unidad...</option>
                                    {medicos.map(m => (
                                        <option key={m.id} value={m.nombre_completo}>{m.nombre_completo}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Cédula de Médico de Unidad</label>
                                <input required type="text" className="w-full rounded-xl border-zinc-200 bg-white px-4 py-2.5 text-xs font-bold" value={formData.cedula_responsable_unidad} onChange={e => setFormData({...formData, cedula_responsable_unidad: e.target.value})} />
                            </div>
                            <div className="col-span-1">
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Servicio Especialidad al que se envía</label>
                                <input required type="text" className="w-full rounded-xl border-zinc-200 bg-white px-4 py-2.5 text-xs font-bold" value={formData.servicio_se_envia} onChange={e => setFormData({...formData, servicio_se_envia: e.target.value})} />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Médico Acepta Referencia</label>
                                <input required type="text" className="w-full rounded-xl border-zinc-200 bg-white px-4 py-2.5 text-xs font-bold" value={formData.medico_acepta} onChange={e => setFormData({...formData, medico_acepta: e.target.value})} />
                            </div>
                            <div className="flex items-center mt-6">
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input 
                                        type="checkbox"
                                        className="rounded border-zinc-300 text-amber-500 focus:ring-amber-500"
                                        checked={formData.requiere_especialista}
                                        onChange={e => setFormData({...formData, requiere_especialista: e.target.checked})}
                                    />
                                    <span className="text-xs font-bold text-zinc-700 uppercase">¿Atención de especialista?</span>
                                </label>
                            </div>
                            {formData.requiere_especialista && (
                                <div>
                                    <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Fecha de Cita</label>
                                    <input type="date" className="w-full rounded-xl border-zinc-200 bg-white px-4 py-2.5 text-xs font-bold" value={formData.fecha_cita} onChange={e => setFormData({...formData, fecha_cita: e.target.value})} />
                                </div>
                            )}
                        </div>

                        {/* Hotel Fields */}
                        <div className="pt-4 border-t border-zinc-200 grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="flex items-center">
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input 
                                        type="checkbox"
                                        className="rounded border-zinc-300 text-amber-500 focus:ring-amber-500"
                                        checked={formData.requiere_hotel}
                                        onChange={e => setFormData({...formData, requiere_hotel: e.target.checked})}
                                    />
                                    <span className="text-xs font-bold text-zinc-700 uppercase">¿Requiere pase de hotel/hospedaje?</span>
                                </label>
                            </div>
                            {formData.requiere_hotel && (
                                <div>
                                    <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">Nombre del Hotel</label>
                                    <input 
                                        required type="text"
                                        placeholder="Ej. HOTEL DEL CENTRO"
                                        className="w-full rounded-xl border-zinc-200 bg-white px-4 py-2.5 text-xs font-bold"
                                        value={formData.hotel_nombre}
                                        onChange={e => setFormData({...formData, hotel_nombre: e.target.value})}
                                    />
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="flex justify-between items-center pt-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                            <input 
                                type="checkbox"
                                className="rounded border-zinc-300 text-amber-500 focus:ring-amber-500"
                                checked={formData.compartido_departamentos}
                                onChange={e => setFormData({...formData, compartido_departamentos: e.target.checked})}
                            />
                            <span className="text-xs font-bold text-zinc-650 uppercase">Compartir pase en Muro / Departamentos</span>
                        </label>
                        <button type="submit" className="bg-amber-500 text-black px-6 py-2.5 rounded-xl text-sm font-black hover:bg-amber-400 transition-colors shadow-md">
                            Guardar e Registrar Pase Médico
                        </button>
                    </div>
                </form>
            )}

            {/* List Table */}
            <div className="bg-white rounded-2xl shadow-sm border border-zinc-100 overflow-hidden">
                <div className="p-4 border-b border-zinc-100 flex flex-col md:flex-row justify-between items-center gap-4 bg-zinc-50">
                    <div className="relative flex-1 w-full">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
                        <input 
                            type="text"
                            placeholder="Buscar por paciente o folio..."
                            className="w-full pl-10 pr-4 py-2 rounded-xl border-zinc-200 bg-white text-xs font-semibold"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                        />
                    </div>
                    <div className="flex items-center gap-2 w-full md:w-auto">
                        <button 
                            onClick={() => setFilterMode('todos')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${filterMode === 'todos' ? 'bg-zinc-900 text-white' : 'bg-white border text-zinc-600'}`}
                        >
                            Todos
                        </button>
                        <button 
                            onClick={() => setFilterMode('compartidos')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${filterMode === 'compartidos' ? 'bg-amber-500 text-black' : 'bg-white border text-zinc-600'}`}
                        >
                            Compartidos
                        </button>
                        <button 
                            onClick={() => setFilterMode('solo_medicos')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${filterMode === 'solo_medicos' ? 'bg-zinc-800 text-white' : 'bg-white border text-zinc-600'}`}
                        >
                            Exclusivo Médico
                        </button>
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                        <thead className="bg-zinc-50 text-zinc-500 font-medium border-b border-zinc-100">
                            <tr>
                                <th className="px-6 py-4">Folio</th>
                                <th className="px-6 py-4">Paciente / Trabajador</th>
                                <th className="px-6 py-4">Clínica Origen</th>
                                <th className="px-6 py-4">Destino</th>
                                <th className="px-6 py-4">Motivo / Urgencia</th>
                                <th className="px-6 py-4">Impresión</th>
                                <th className="px-6 py-4 text-right">Acciones</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100">
                            {loading ? (
                                <tr><td colSpan={7} className="px-6 py-8 text-center text-zinc-400">Cargando registros...</td></tr>
                            ) : filteredPases.length === 0 ? (
                                <tr><td colSpan={7} className="px-6 py-8 text-center text-zinc-400">No se encontraron pases registrados</td></tr>
                            ) : (
                                filteredPases.map(pase => (
                                    <tr key={pase.id_pase} className="hover:bg-zinc-50/50 transition-colors font-medium text-zinc-800">
                                        <td className="px-6 py-4 font-mono font-black text-red-700">{pase.folio}</td>
                                        <td className="px-6 py-4">
                                            <div className="font-bold text-zinc-950 uppercase">{pase.pacientes?.nombre_completo || 'Paciente no registrado'}</div>
                                            <div className="text-[10px] text-zinc-400 uppercase">{pase.parentesco || 'ELLA MISMA'} | TRAB: {pase.nombre_trabajador || '-'}</div>
                                        </td>
                                        <td className="px-6 py-4">{pase.clinica_origen?.nombre || 'Clínica Origen'}</td>
                                        <td className="px-6 py-4 font-bold text-amber-700">{pase.unidad_se_refiere || pase.clinica_destino?.nombre || 'Destino'}</td>
                                        <td className="px-6 py-4">
                                            <div className="truncate max-w-xs">{pase.motivo}</div>
                                            <div className="text-[10px] text-zinc-400 font-bold uppercase">Urgencia: <span className={pase.urgencia === 'SÍ' || pase.urgencia === 'SI' ? 'text-red-600 font-black' : ''}>{pase.urgencia || 'NO'}</span></div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="flex gap-2">
                                                <button 
                                                    onClick={() => exportToPDF(pase)}
                                                    className="px-2 py-1 bg-red-50 hover:bg-red-100 border border-red-200 text-red-800 text-[10px] font-bold rounded-lg flex items-center gap-1 uppercase transition-colors"
                                                    title="Descargar PDF"
                                                >
                                                    PDF
                                                </button>
                                                <button 
                                                    onClick={() => handlePrintPase(pase)}
                                                    className="px-2 py-1 bg-zinc-100 hover:bg-zinc-200 border text-[10px] font-bold rounded-lg flex items-center gap-1 uppercase transition-colors"
                                                    title="Imprimir Pase de Referencia y Viáticos"
                                                >
                                                    <Printer className="w-3.5 h-3.5" /> Pase
                                                </button>
                                                {pase.requiere_hotel && (
                                                    <button 
                                                        onClick={() => handlePrintHotelPase(pase)}
                                                        className="px-2 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[10px] font-bold rounded-lg flex items-center gap-1 uppercase transition-colors"
                                                        title="Imprimir Pase de Hospedaje en Hotel"
                                                    >
                                                        🏨 Hotel
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 text-right">
                                            <button 
                                                onClick={() => deletePase(pase.id_pase, pase.folio)}
                                                className="text-zinc-400 hover:text-rose-600 transition-colors ml-auto flex items-center gap-1"
                                                title="Eliminar Pase"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" /> Eliminar
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    )
}
