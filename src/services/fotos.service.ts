import { Pool } from "pg";
import exifr from "exifr";
import axios from "axios";
import FormData from "form-data";

const pool = new Pool({
  connectionString:
    process.env.DATABASE_FOTOS_URL ||
    "postgresql://postgres:postgres@postgres:5432/fotos"
});

const SEAWEED_MASTER = process.env.SEAWEED_MASTER_URL || "http://seaweedfs:9333";
const VISION_SERVICE = process.env.VISION_SERVICE_URL || "http://vision-service:8000";

export async function processarEArmazenarFoto(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  usuarioId: string;
  usuarioNome?: string;
}) {
  // 1. Extrair metadados EXIF (câmera, data e hora da captura, GPS)
  let exifData: any = {};
  try {
    exifData = (await exifr.parse(params.buffer, { gps: true })) || {};
  } catch {
    exifData = {};
  }

  const dataCaptura = exifData.DateTimeOriginal || exifData.CreateDate || null;
  const cameraModelo = [exifData.Make, exifData.Model].filter(Boolean).join(" ") || null;
  const gpsLatitude = typeof exifData.latitude === "number" ? exifData.latitude : null;
  const gpsLongitude = typeof exifData.longitude === "number" ? exifData.longitude : null;

  // 2. Escrita no SeaweedFS (restrita ao backend via Master/Volume interno)
  const assignResp = await axios.get(`${SEAWEED_MASTER}/dir/assign`);
  const { fid, url: volumeUrl } = assignResp.data;

  const seaweedForm = new FormData();
  seaweedForm.append("file", params.buffer, {
    filename: params.originalName,
    contentType: params.mimeType
  });

  await axios.post(`http://${volumeUrl}/${fid}`, seaweedForm, {
    headers: seaweedForm.getHeaders()
  });

  // URL pública somente leitura
  const urlAcesso = `/fotos/${fid}`;

  // 3. Enviar imagem ao microsserviço Python (YOLOv8 + Tesseract OCR condicional)
  const visionForm = new FormData();
  visionForm.append("file", params.buffer, {
    filename: params.originalName,
    contentType: params.mimeType
  });

  let yoloDeteccoes: any[] = [];
  let ocrTexto = "";
  try {
    const visionResp = await axios.post(`${VISION_SERVICE}/analyze`, visionForm, {
      headers: visionForm.getHeaders(),
      timeout: 30000
    });
    yoloDeteccoes = visionResp.data.deteccoes || [];
    ocrTexto = visionResp.data.ocr_texto || "";
  } catch (err) {
    console.error("Aviso: falha ao consultar vision-service:", err);
  }

  // 4. Salvar metadados, data/hora e resultado da visão no PostgreSQL
  const query = `
    INSERT INTO registros_fotos (
      usuario_id, usuario_nome, nome_arquivo_original, seaweed_file_id,
      url_acesso, data_captura, camera_modelo, gps_latitude, gps_longitude,
      exif_json, yolo_deteccoes, ocr_texto
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    RETURNING *;
  `;

  const values = [
    params.usuarioId,
    params.usuarioNome || null,
    params.originalName,
    fid,
    urlAcesso,
    dataCaptura,
    cameraModelo,
    gpsLatitude,
    gpsLongitude,
    JSON.stringify(exifData),
    JSON.stringify(yoloDeteccoes),
    ocrTexto
  ];

  const { rows } = await pool.query(query, values);
  return rows[0];
}

export async function listarFotos(inicio?: string, fim?: string) {
  const conditions: string[] = [];
  const params: any[] = [];

  if (inicio) {
    params.push(new Date(inicio).toISOString());
    conditions.push(`COALESCE(data_captura, criado_em) >= $${params.length}`);
  }
  if (fim) {
    params.push(new Date(fim).toISOString());
    conditions.push(`COALESCE(data_captura, criado_em) <= $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const query = `
    SELECT * FROM registros_fotos
    ${whereClause}
    ORDER BY COALESCE(data_captura, criado_em) DESC
    LIMIT 100;
  `;

  const { rows } = await pool.query(query, params);
  return rows;
}
