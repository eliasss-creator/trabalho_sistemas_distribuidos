import exifr from "exifr";
import axios from "axios";
import FormData from "form-data";
import { pool } from "./database.js";
import { publishPhotoAnalysis } from "./queue.js";
import type { ConfirmChannel } from "amqplib";

const SEAWEED_MASTER = process.env.SEAWEED_MASTER_URL || "http://seaweedfs:9333";

export async function armazenarFotoEEnfileirarAnalise(
  params: {
    buffer: Buffer;
    originalName: string;
    mimeType: string;
    usuarioId: string;
    usuarioNome?: string;
  },
  channel: ConfirmChannel
) {
  let exifData: Record<string, unknown> = {};
  try {
    exifData =
      ((await exifr.parse(params.buffer, { gps: true })) as
        | Record<string, unknown>
        | undefined) || {};
  } catch {
    exifData = {};
  }

  const assignResponse = await axios.get(`${SEAWEED_MASTER}/dir/assign`);
  const { fid, url: volumeUrl } = assignResponse.data;
  const seaweedForm = new FormData();
  seaweedForm.append("file", params.buffer, {
    filename: params.originalName,
    contentType: params.mimeType
  });
  await axios.post(`http://${volumeUrl}/${fid}`, seaweedForm, {
    headers: seaweedForm.getHeaders()
  });

  const captureDate = exifData.DateTimeOriginal || exifData.CreateDate || null;
  const cameraModel =
    [exifData.Make, exifData.Model].filter(Boolean).join(" ") || null;
  const gpsLatitude =
    typeof exifData.latitude === "number" ? exifData.latitude : null;
  const gpsLongitude =
    typeof exifData.longitude === "number" ? exifData.longitude : null;
  const query = `
    INSERT INTO registros_fotos (
      usuario_id, usuario_nome, nome_arquivo_original, mime_type,
      seaweed_file_id, url_acesso, data_captura, camera_modelo,
      gps_latitude, gps_longitude, exif_json, yolo_deteccoes,
      ocr_texto, status_processamento, tentativas_processamento
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, '[]', '', 'pendente', 0)
    RETURNING *;
  `;
  const values = [
    params.usuarioId,
    params.usuarioNome || null,
    params.originalName,
    params.mimeType,
    fid,
    `/fotos/${fid}`,
    captureDate,
    cameraModel,
    gpsLatitude,
    gpsLongitude,
    JSON.stringify(exifData)
  ];

  const { rows } = await pool.query(query, values);
  const registro = rows[0];
  try {
    await publishPhotoAnalysis(channel, { photoId: registro.id });
  } catch (error) {
    await pool.query(
      `UPDATE registros_fotos
       SET status_processamento = 'falhou',
           erro_processamento = 'Não foi possível publicar a análise na fila.'
       WHERE id = $1`,
      [registro.id]
    );
    throw error;
  }
  return registro;
}

export async function listarFotos(inicio?: string, fim?: string) {
  const conditions: string[] = [];
  const params: string[] = [];

  if (inicio) {
    params.push(new Date(inicio).toISOString());
    conditions.push(`COALESCE(data_captura, criado_em) >= $${params.length}`);
  }
  if (fim) {
    params.push(new Date(fim).toISOString());
    conditions.push(`COALESCE(data_captura, criado_em) <= $${params.length}`);
  }

  const whereClause = conditions.length > 0
    ? `WHERE ${conditions.join(" AND ")}`
    : "";
  const query = `
    SELECT * FROM registros_fotos
    ${whereClause}
    ORDER BY COALESCE(data_captura, criado_em) DESC
    LIMIT 100;
  `;
  const { rows } = await pool.query(query, params);
  return rows;
}

export async function buscarFotoPorId(id: number) {
  const { rows } = await pool.query(
    "SELECT * FROM registros_fotos WHERE id = $1",
    [id]
  );
  return rows[0] || null;
}
