import { InfluxDB, FluxTableMetaData } from "@influxdata/influxdb-client";

const url = process.env.INFLUX_URL;
const token = process.env.INFLUX_TOKEN;
const org = process.env.INFLUX_ORG;
const bucket = process.env.INFLUX_BUCKET;
const measurement = process.env.INFLUX_MEASUREMENT || "measurements";

if (!url || !token || !org || !bucket) {
  console.warn("Aviso: Variáveis INFLUX_URL, INFLUX_TOKEN, INFLUX_ORG ou INFLUX_BUCKET não definidas no .env.");
}

const influxDB = url && token ? new InfluxDB({ url, token }) : null;
const queryApi = influxDB && org ? influxDB.getQueryApi(org) : null;

export async function consultarLeiturasSensores(params?: {
  inicio?: string;
  fim?: string;
  range?: string;
}) {
  if (!queryApi || !bucket) {
    return [];
  }

  const startClause = params?.inicio
    ? `time(v: "${new Date(params.inicio).toISOString()}")`
    : params?.range || "-24h";
  const stopClause = params?.fim
    ? `, stop: time(v: "${new Date(params.fim).toISOString()}")`
    : "";

  const fluxQuery = `
    from(bucket: "${bucket}")
      |> range(start: ${startClause}${stopClause})
      |> filter(fn: (r) => r._measurement == "${measurement}")
      |> filter(fn: (r) => r._field == "temperature" or r._field == "humidity" or r._field == "pressure" or r._field == "rssi")
      |> pivot(rowKey:["_time"], columnKey: ["_field"], valueColumn: "_value")
      |> sort(columns: ["_time"], desc: true)
      |> limit(n: 200)
  `;

  const resultados: Record<string, unknown>[] = [];

  return new Promise<Record<string, unknown>[]>((resolve) => {
    queryApi.queryRows(fluxQuery, {
      next(row: string[], tableMeta: FluxTableMetaData) {
        resultados.push(tableMeta.toObject(row));
      },
      error(error: Error) {
        console.error("Erro ao consultar InfluxDB:", error);
        resolve([]);
      },
      complete() {
        resolve(resultados);
      }
    });
  });
}
