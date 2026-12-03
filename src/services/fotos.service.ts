import axios from "axios";
import FormData from "form-data";

const PHOTO_SERVICE_URL =
  process.env.PHOTO_SERVICE_URL || "http://photo-service:3002";

export async function processarEArmazenarFoto(
  params: {
    buffer: Buffer;
    originalName: string;
    mimeType: string;
  },
  authorization: string
) {
  const form = new FormData();
  form.append("foto", params.buffer, {
    filename: params.originalName,
    contentType: params.mimeType
  });

  const response = await axios.post<{ id: number }>(
    `${PHOTO_SERVICE_URL}/fotos/upload`,
    form,
    {
      headers: { ...form.getHeaders(), authorization },
      timeout: 60_000,
      maxBodyLength: Infinity
    }
  );

  return response.data;
}

export async function listarFotos(
  inicio: string | undefined,
  fim: string | undefined,
  authorization: string
) {
  const response = await axios.get<Record<string, unknown>[]>(
    `${PHOTO_SERVICE_URL}/fotos`,
    {
      params: { inicio, fim },
      headers: { authorization },
      timeout: 10_000
    }
  );

  return response.data;
}

export async function buscarFotoPorId(id: string, authorization: string) {
  const response = await axios.get<Record<string, unknown>>(
    `${PHOTO_SERVICE_URL}/fotos/${encodeURIComponent(id)}`,
    {
      headers: { authorization },
      timeout: 10_000
    }
  );
  return response.data;
}
