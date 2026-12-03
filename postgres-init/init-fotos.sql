CREATE DATABASE fotos;

\c fotos;

CREATE TABLE IF NOT EXISTS registros_fotos (
    id SERIAL PRIMARY KEY,
    usuario_id VARCHAR(255) NOT NULL,
    usuario_nome VARCHAR(255),
    nome_arquivo_original VARCHAR(255) NOT NULL,
    mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
    seaweed_file_id VARCHAR(255) NOT NULL,
    url_acesso TEXT NOT NULL,
    data_captura TIMESTAMP WITH TIME ZONE,
    camera_modelo VARCHAR(255),
    gps_latitude DOUBLE PRECISION,
    gps_longitude DOUBLE PRECISION,
    exif_json JSONB,
    yolo_deteccoes JSONB,
    ocr_texto TEXT,
    status_processamento VARCHAR(32) NOT NULL DEFAULT 'concluido',
    tentativas_processamento INTEGER NOT NULL DEFAULT 0,
    erro_processamento TEXT,
    criado_em TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE registros_fotos
    ADD COLUMN IF NOT EXISTS status_processamento VARCHAR(32) NOT NULL DEFAULT 'concluido',
    ADD COLUMN IF NOT EXISTS tentativas_processamento INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS erro_processamento TEXT;
