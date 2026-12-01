import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { listarFotos, processarEArmazenarFoto } from "../services/fotos.service.js";
import { consultarLeiturasSensores } from "../services/sensores.service.js";

export const uploadFoto = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({ message: "Nenhuma imagem enviada no campo 'foto'." });
      return;
    }

    const registro = await processarEArmazenarFoto({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      usuarioId: req.user?.sub || "desconhecido",
      usuarioNome: req.user?.name || req.user?.email
    });

    res.status(201).json({
      message: "Foto armazenada e analisada com sucesso.",
      registro
    });
  } catch (error) {
    console.error("Erro no upload/análise da foto:", error);
    res.status(500).json({ message: "Falha ao processar e armazenar a foto." });
  }
};

export const getFotos = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const inicio = typeof req.query.inicio === "string" && req.query.inicio ? req.query.inicio : undefined;
    const fim = typeof req.query.fim === "string" && req.query.fim ? req.query.fim : undefined;
    const fotos = await listarFotos(inicio, fim);
    res.json({ inicio: inicio || null, fim: fim || null, total: fotos.length, fotos });
  } catch (error) {
    console.error("Erro ao listar fotos:", error);
    res.status(500).json({ message: "Erro ao consultar histórico de fotos." });
  }
};

export const getSensores = async (req: AuthenticatedRequest, res: Response) => {
  const inicio = typeof req.query.inicio === "string" && req.query.inicio ? req.query.inicio : undefined;
  const fim = typeof req.query.fim === "string" && req.query.fim ? req.query.fim : undefined;
  const range = typeof req.query.range === "string" ? req.query.range : "-24h";
  const leituras = await consultarLeiturasSensores({ inicio, fim, range });
  res.json({ inicio: inicio || null, fim: fim || null, range, total: leituras.length, leituras });
};
