import express from "express";
import multer from "multer";
import {
  authenticate,
  requireRole,
  type AuthenticatedRequest
} from "./auth.middleware.js";
import type { ConfirmChannel } from "amqplib";
import {
  armazenarFotoEEnfileirarAnalise,
  buscarFotoPorId,
  listarFotos
} from "./fotos.service.js";
import { ensureSchema } from "./database.js";
import { connectToBroker } from "./queue.js";

const port = Number(process.env.PORT ?? 3002);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }
});
const app = express();
let publisher: ConfirmChannel | undefined;

app.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.post(
  "/fotos/upload",
  authenticate,
  requireRole("administrador"),
  upload.single("foto"),
  async (request: AuthenticatedRequest, response) => {
    if (!request.file) {
      response.status(400).json({ message: "Nenhuma imagem enviada no campo 'foto'." });
      return;
    }
    const authorization = request.header("authorization");
    if (!authorization) {
      response.status(401).json({ message: "Erro de autenticação: token não informado" });
      return;
    }
    if (!publisher) {
      response.status(503).json({ message: "Fila de análise indisponível." });
      return;
    }

    try {
      const registro = await armazenarFotoEEnfileirarAnalise({
        buffer: request.file.buffer,
        originalName: request.file.originalname,
        mimeType: request.file.mimetype,
        usuarioId: request.user?.sub || "desconhecido",
        usuarioNome: request.user?.name || request.user?.email
      }, publisher);
      response.status(202).json(registro);
    } catch (error) {
      console.error("Erro ao armazenar ou enfileirar análise da foto:", error);
      response.status(502).json({ message: "Falha ao armazenar a foto ou enviá-la para análise." });
    }
  }
);

app.get(
  "/fotos",
  authenticate,
  requireRole("administrador", "cliente"),
  async (request, response) => {
    const inicio =
      typeof request.query.inicio === "string" && request.query.inicio
        ? request.query.inicio
        : undefined;
    const fim =
      typeof request.query.fim === "string" && request.query.fim
        ? request.query.fim
        : undefined;
    try {
      response.json(await listarFotos(inicio, fim));
    } catch (error) {
      console.error("Erro ao listar fotos no serviço:", error);
      response.status(500).json({ message: "Erro ao consultar histórico de fotos." });
    }
  }
);

app.get(
  "/fotos/:id",
  authenticate,
  requireRole("administrador", "cliente"),
  async (request, response) => {
    const id = Number(request.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      response.status(400).json({ message: "Identificador de foto inválido." });
      return;
    }
    try {
      const foto = await buscarFotoPorId(id);
      if (!foto) {
        response.status(404).json({ message: "Foto não encontrada." });
        return;
      }
      response.json(foto);
    } catch (error) {
      console.error("Erro ao consultar status da análise:", error);
      response.status(500).json({ message: "Erro ao consultar status da foto." });
    }
  }
);

async function startServer() {
  await ensureSchema();
  const broker = await connectToBroker("photo-service");
  publisher = broker.channel;
  app.listen(port, () => {
    console.log(`Photo service listening on port ${port}`);
  });
}

startServer().catch((error) => {
  console.error("Failed to start photo-service:", error);
  process.exit(1);
});
