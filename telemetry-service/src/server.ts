import express from "express";
import { InfluxDB, FluxTableMetaData } from "@influxdata/influxdb-client";
import { authenticate, requireRole } from "./auth.middleware.js";

const required = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

const influxDB = new InfluxDB({
  url: required("INFLUX_URL"),
  token: required("INFLUX_TOKEN")
});
const queryApi = influxDB.getQueryApi(required("INFLUX_ORG"));
const bucket = required("INFLUX_BUCKET");
const measurement = process.env.INFLUX_MEASUREMENT || "measurements";
const port = Number(process.env.PORT ?? 3001);

const app = express();

app.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.get("/sensores", authenticate, requireRole("administrador", "cliente"), async (request, response) => {
  const inicio =
    typeof request.query.inicio === "string" && request.query.inicio
      ? request.query.inicio
      : undefined;
  const fim =
    typeof request.query.fim === "string" && request.query.fim
      ? request.query.fim
      : undefined;
  const range =
    typeof request.query.range === "string" ? request.query.range : "-24h";
  const startClause = inicio
    ? `time(v: "${new Date(inicio).toISOString()}")`
    : range;
  const stopClause = fim
    ? `, stop: time(v: "${new Date(fim).toISOString()}")`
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

  const readings: Record<string, unknown>[] = [];
  try {
    await new Promise<void>((resolve, reject) => {
      queryApi.queryRows(fluxQuery, {
        next(row: string[], tableMeta: FluxTableMetaData) {
          readings.push(tableMeta.toObject(row));
        },
        error: reject,
        complete: resolve
      });
    });
    response.json(readings);
  } catch (error) {
    console.error("Erro ao consultar InfluxDB no serviço de sensores:", error);
    response.status(502).json({ message: "Falha ao consultar os dados dos sensores." });
  }
});

app.listen(port, () => {
  console.log(`Telemetry service listening on port ${port}`);
});
