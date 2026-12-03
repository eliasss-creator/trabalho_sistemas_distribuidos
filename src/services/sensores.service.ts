import axios from "axios";

const TELEMETRY_SERVICE_URL =
  process.env.TELEMETRY_SERVICE_URL || "http://telemetry-service:3001";

export async function consultarLeiturasSensores(
  params: {
    inicio?: string;
    fim?: string;
    range?: string;
  },
  authorization: string
) {
  const response = await axios.get<Record<string, unknown>[]>(
    `${TELEMETRY_SERVICE_URL}/sensores`,
    {
      params,
      headers: { authorization },
      timeout: 10_000
    }
  );

  return response.data;
}
