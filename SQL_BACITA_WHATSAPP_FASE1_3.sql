-- =====================================================================
-- BACITA WHATSAPP IA + ACOMODO INTELIGENTE + PASES MÉDICOS EXCEL +
-- RAITES + AVIONETA 4 PLAZAS + AVISOS MASIVOS (FASES 1, 2 Y 3)
-- =====================================================================
-- Ejecutar una sola vez en Supabase SQL Editor.

-- 1. Ampliar viajes_usuarios (género, notas de asiento, peso opcional, acceso Camion/Camioneta/Avioneta)
ALTER TABLE viajes_usuarios ADD COLUMN IF NOT EXISTS genero VARCHAR(20) DEFAULT 'No especificado';
ALTER TABLE viajes_usuarios ADD COLUMN IF NOT EXISTS notas_asiento TEXT;
ALTER TABLE viajes_usuarios ADD COLUMN IF NOT EXISTS peso_aprox_kg INTEGER;

-- 2. Ampliar transporte_personal_viajes (chofer/piloto directo en el viaje)
ALTER TABLE transporte_personal_viajes ADD COLUMN IF NOT EXISTS chofer_nombre VARCHAR(255);
ALTER TABLE transporte_personal_viajes ADD COLUMN IF NOT EXISTS notas_viaje TEXT;

-- Fijar capacidad máxima estándar de Avionetas programadas a 4 plazas si venían mayores
UPDATE transporte_personal_viajes
SET capacidad_total = 4
WHERE LOWER(tipo_vehiculo) LIKE '%avion%' AND estado = 'Programado' AND capacidad_total > 4;

-- 3. Ampliar transporte_personal_solicitudes (folio, género, pases médicos silenciosos, raites, confirmación)
ALTER TABLE transporte_personal_solicitudes ADD COLUMN IF NOT EXISTS folio VARCHAR(30);
ALTER TABLE transporte_personal_solicitudes ADD COLUMN IF NOT EXISTS genero VARCHAR(20);
ALTER TABLE transporte_personal_solicitudes ADD COLUMN IF NOT EXISTS es_pase_medico BOOLEAN DEFAULT false;
ALTER TABLE transporte_personal_solicitudes ADD COLUMN IF NOT EXISTS es_acompanante_medico BOOLEAN DEFAULT false;
ALTER TABLE transporte_personal_solicitudes ADD COLUMN IF NOT EXISTS acompanante_de VARCHAR(255);
ALTER TABLE transporte_personal_solicitudes ADD COLUMN IF NOT EXISTS es_raite BOOLEAN DEFAULT false;
ALTER TABLE transporte_personal_solicitudes ADD COLUMN IF NOT EXISTS notificar_whatsapp BOOLEAN DEFAULT true;
ALTER TABLE transporte_personal_solicitudes ADD COLUMN IF NOT EXISTS confirmacion_abordaje VARCHAR(30) DEFAULT 'Pendiente';
ALTER TABLE transporte_personal_solicitudes ADD COLUMN IF NOT EXISTS peso_equipaje TEXT;
ALTER TABLE transporte_personal_solicitudes ADD COLUMN IF NOT EXISTS notas_asiento TEXT;

CREATE INDEX IF NOT EXISTS idx_sol_folio ON transporte_personal_solicitudes(folio);

-- 4. Números de RH / Transporte autorizados para recibir alertas, autorizar y dar órdenes a Bacita
CREATE TABLE IF NOT EXISTS viajes_rh_admins (
    id_rh UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre VARCHAR(255) NOT NULL,
    telefono VARCHAR(30) UNIQUE NOT NULL,
    recibe_alertas BOOLEAN DEFAULT true,
    activo BOOLEAN DEFAULT true,
    creado_el TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

ALTER TABLE viajes_rh_admins ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Permitir todo a viajes_rh_admins" ON viajes_rh_admins;
CREATE POLICY "Permitir todo a viajes_rh_admins" ON viajes_rh_admins FOR ALL USING (true) WITH CHECK (true);

-- 5. Cola y bitácora de envíos WhatsApp (anti-bloqueo + respaldo Render QR / Meta Cloud API)
CREATE TABLE IF NOT EXISTS viajes_whatsapp_outbox (
    id_outbox UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    telefono VARCHAR(30) NOT NULL,
    nombre_destino VARCHAR(255),
    tipo_mensaje VARCHAR(50) NOT NULL DEFAULT 'general',
    mensaje TEXT NOT NULL,
    id_viaje UUID REFERENCES transporte_personal_viajes(id_viaje) ON DELETE SET NULL,
    estatus VARCHAR(30) NOT NULL DEFAULT 'Pendiente', -- 'Pendiente' | 'Enviado' | 'Error'
    canal VARCHAR(30), -- 'meta' | 'render_qr'
    error_detalle TEXT,
    enviado_el TIMESTAMP WITH TIME ZONE,
    creado_el TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_wa_outbox_estatus ON viajes_whatsapp_outbox(estatus, creado_el ASC);

ALTER TABLE viajes_whatsapp_outbox ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Permitir todo a viajes_whatsapp_outbox" ON viajes_whatsapp_outbox;
CREATE POLICY "Permitir todo a viajes_whatsapp_outbox" ON viajes_whatsapp_outbox FOR ALL USING (true) WITH CHECK (true);

-- 6. Estado conversacional persistente de Bacita por teléfono (confirmaciones SI/NO, pasos de RH)
CREATE TABLE IF NOT EXISTS viajes_whatsapp_estado (
    telefono VARCHAR(30) PRIMARY KEY,
    estado VARCHAR(60) NOT NULL,
    payload JSONB DEFAULT '{}'::jsonb,
    actualizado_el TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

ALTER TABLE viajes_whatsapp_estado ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Permitir todo a viajes_whatsapp_estado" ON viajes_whatsapp_estado;
CREATE POLICY "Permitir todo a viajes_whatsapp_estado" ON viajes_whatsapp_estado FOR ALL USING (true) WITH CHECK (true);

-- 7. Activar Realtime en tablas nuevas
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'viajes_rh_admins',
        'viajes_whatsapp_outbox'
    ]
    LOOP
        BEGIN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %I', tbl);
        EXCEPTION WHEN duplicate_object THEN
            NULL;
        END;
    END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
