-- =====================================================================
-- NUEVO SISTEMA DE RESERVACIONES: MUROS, CHATS TEMPORALES, PERFILES,
-- ACCESOS TEMPORALES A AVIONETA Y ASISTENTE IA "BACITA" (GRUPO BACIS)
-- =====================================================================
-- Ejecutar este script una sola vez en Supabase SQL Editor.

-- 1. Directorio y Perfiles de Usuarios del Portal de Viajes
CREATE TABLE IF NOT EXISTS viajes_usuarios (
    id_usuario UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre_completo VARCHAR(255) NOT NULL,
    departamento VARCHAR(255) NOT NULL,
    telefono VARCHAR(30) UNIQUE NOT NULL,
    email VARCHAR(255),
    pin_hash TEXT NOT NULL,
    tipo_acceso VARCHAR(30) NOT NULL DEFAULT 'Camion', -- 'Camion' | 'Avioneta'
    estatus VARCHAR(30) NOT NULL DEFAULT 'Pendiente',   -- 'Pendiente' | 'Activo' | 'Suspendido'
    tema_chat VARCHAR(40) NOT NULL DEFAULT 'bacis-oscuro',
    autorizado_por VARCHAR(255),
    autorizado_el TIMESTAMP WITH TIME ZONE,
    ultimo_acceso TIMESTAMP WITH TIME ZONE,
    creado_el TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_viajes_usuarios_tel ON viajes_usuarios(telefono);
CREATE INDEX IF NOT EXISTS idx_viajes_usuarios_estatus ON viajes_usuarios(estatus);

ALTER TABLE viajes_usuarios ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Permitir todo a viajes_usuarios" ON viajes_usuarios;
CREATE POLICY "Permitir todo a viajes_usuarios" ON viajes_usuarios FOR ALL USING (true) WITH CHECK (true);

-- 2. Tres Muros Principales: 'Autobús', 'Avioneta', 'Camioneta'
CREATE TABLE IF NOT EXISTS viajes_muro_publicaciones (
    id_post UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    muro VARCHAR(30) NOT NULL, -- 'Autobús' | 'Avioneta' | 'Camioneta'
    id_viaje UUID REFERENCES transporte_personal_viajes(id_viaje) ON DELETE SET NULL,
    autor_id UUID REFERENCES viajes_usuarios(id_usuario) ON DELETE SET NULL,
    autor_nombre VARCHAR(255) NOT NULL,
    es_admin BOOLEAN DEFAULT false,
    titulo VARCHAR(255),
    contenido TEXT NOT NULL,
    tipo_post VARCHAR(30) DEFAULT 'aviso', -- 'aviso' | 'viaje' | 'lista_pasajeros'
    fijado BOOLEAN DEFAULT false,
    creado_el TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_viajes_muro_tipo ON viajes_muro_publicaciones(muro, creado_el DESC);

ALTER TABLE viajes_muro_publicaciones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Permitir todo a viajes_muro_publicaciones" ON viajes_muro_publicaciones;
CREATE POLICY "Permitir todo a viajes_muro_publicaciones" ON viajes_muro_publicaciones FOR ALL USING (true) WITH CHECK (true);

-- 3. Chats Temporales por Viaje (abiertos por el Administrador)
CREATE TABLE IF NOT EXISTS viajes_chats_temporales (
    id_chat UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_viaje UUID UNIQUE REFERENCES transporte_personal_viajes(id_viaje) ON DELETE CASCADE,
    muro VARCHAR(30) NOT NULL, -- 'Autobús' | 'Avioneta' | 'Camioneta'
    titulo VARCHAR(255) NOT NULL,
    descripcion TEXT,
    estatus VARCHAR(30) DEFAULT 'Abierto', -- 'Abierto' | 'Archivado'
    creado_por_nombre VARCHAR(255),
    creado_el TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    cerrado_el TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_viajes_chats_muro ON viajes_chats_temporales(muro, estatus);

ALTER TABLE viajes_chats_temporales ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Permitir todo a viajes_chats_temporales" ON viajes_chats_temporales;
CREATE POLICY "Permitir todo a viajes_chats_temporales" ON viajes_chats_temporales FOR ALL USING (true) WITH CHECK (true);

-- 4. Mensajes dentro de cada Chat Temporal de Viaje
CREATE TABLE IF NOT EXISTS viajes_chat_mensajes (
    id_mensaje UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_chat UUID NOT NULL REFERENCES viajes_chats_temporales(id_chat) ON DELETE CASCADE,
    autor_id UUID REFERENCES viajes_usuarios(id_usuario) ON DELETE SET NULL,
    autor_nombre VARCHAR(255) NOT NULL,
    es_admin BOOLEAN DEFAULT false,
    mensaje TEXT NOT NULL,
    creado_el TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_viajes_chat_msg_chat ON viajes_chat_mensajes(id_chat, creado_el ASC);

ALTER TABLE viajes_chat_mensajes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Permitir todo a viajes_chat_mensajes" ON viajes_chat_mensajes;
CREATE POLICY "Permitir todo a viajes_chat_mensajes" ON viajes_chat_mensajes FOR ALL USING (true) WITH CHECK (true);

-- 5. Accesos Especiales / Temporales por Única Ocasión (Ej. usuario de Camión autorizado a 1 vuelo)
CREATE TABLE IF NOT EXISTS viajes_accesos_especiales (
    id_acceso UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_usuario UUID NOT NULL REFERENCES viajes_usuarios(id_usuario) ON DELETE CASCADE,
    id_viaje UUID NOT NULL REFERENCES transporte_personal_viajes(id_viaje) ON DELETE CASCADE,
    otorgado_por VARCHAR(255),
    nota TEXT,
    estatus VARCHAR(30) DEFAULT 'Activo', -- 'Activo' | 'Revocado'
    creado_el TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
    UNIQUE(id_usuario, id_viaje)
);

CREATE INDEX IF NOT EXISTS idx_viajes_accesos_user ON viajes_accesos_especiales(id_usuario);

ALTER TABLE viajes_accesos_especiales ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Permitir todo a viajes_accesos_especiales" ON viajes_accesos_especiales;
CREATE POLICY "Permitir todo a viajes_accesos_especiales" ON viajes_accesos_especiales FOR ALL USING (true) WITH CHECK (true);

-- 6. Invitaciones Privadas de Espacio Libre (especialmente Avioneta)
CREATE TABLE IF NOT EXISTS viajes_invitaciones_privadas (
    id_invitacion UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_usuario UUID NOT NULL REFERENCES viajes_usuarios(id_usuario) ON DELETE CASCADE,
    id_viaje UUID REFERENCES transporte_personal_viajes(id_viaje) ON DELETE CASCADE,
    mensaje TEXT NOT NULL,
    estatus VARCHAR(30) DEFAULT 'Pendiente', -- 'Pendiente' | 'Aceptada' | 'Rechazada'
    respuesta_nota TEXT,
    enviado_por VARCHAR(255),
    respondido_el TIMESTAMP WITH TIME ZONE,
    creado_el TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_viajes_inv_user ON viajes_invitaciones_privadas(id_usuario, estatus);

ALTER TABLE viajes_invitaciones_privadas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Permitir todo a viajes_invitaciones_privadas" ON viajes_invitaciones_privadas;
CREATE POLICY "Permitir todo a viajes_invitaciones_privadas" ON viajes_invitaciones_privadas FOR ALL USING (true) WITH CHECK (true);

-- 7. Hilo de Chat Privado dentro de cada Invitación
CREATE TABLE IF NOT EXISTS viajes_invitaciones_mensajes (
    id_msg UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_invitacion UUID NOT NULL REFERENCES viajes_invitaciones_privadas(id_invitacion) ON DELETE CASCADE,
    autor_nombre VARCHAR(255) NOT NULL,
    es_admin BOOLEAN DEFAULT false,
    mensaje TEXT NOT NULL,
    creado_el TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_viajes_inv_msg ON viajes_invitaciones_mensajes(id_invitacion, creado_el ASC);

ALTER TABLE viajes_invitaciones_mensajes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Permitir todo a viajes_invitaciones_mensajes" ON viajes_invitaciones_mensajes;
CREATE POLICY "Permitir todo a viajes_invitaciones_mensajes" ON viajes_invitaciones_mensajes FOR ALL USING (true) WITH CHECK (true);

-- 8. Ampliar tabla de solicitudes existente (sin afectar registros previos)
ALTER TABLE transporte_personal_solicitudes ADD COLUMN IF NOT EXISTS id_usuario UUID REFERENCES viajes_usuarios(id_usuario) ON DELETE SET NULL;
ALTER TABLE transporte_personal_solicitudes ADD COLUMN IF NOT EXISTS observaciones TEXT;
ALTER TABLE transporte_personal_solicitudes ADD COLUMN IF NOT EXISTS pase_temporal_avioneta BOOLEAN DEFAULT false;

-- 9. Activar Realtime (ignora si ya pertenecen a la publicación)
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'viajes_muro_publicaciones',
        'viajes_chats_temporales',
        'viajes_chat_mensajes',
        'viajes_accesos_especiales',
        'viajes_invitaciones_privadas',
        'viajes_invitaciones_mensajes'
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
