import axios from "axios";
import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import {
  buscarFotoPorId,
  listarFotos,
  processarEArmazenarFoto
} from "../services/fotos.service.js";
import { consultarLeiturasSensores } from "../services/sensores.service.js";

export const uploadFoto = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({ message: "Nenhuma imagem enviada no campo 'foto'." });
      return;
    }
    const authorization = req.header("authorization");
    if (!authorization) {
      res.status(401).json({ message: "Erro de autenticação: token não informado" });
      return;
    }

    const registro = await processarEArmazenarFoto({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype
    }, authorization);

    res.status(202).json({
      message: "Foto armazenada; análise enviada para processamento.",
      registro
    });
  } catch (error) {
    console.error("Erro no upload/análise da foto:", error);
    res.status(502).json({ message: "Serviço de fotos indisponível." });
  }
};

export const getFoto = async (req: AuthenticatedRequest, res: Response) => {
  const authorization = req.header("authorization");
  if (!authorization) {
    res.status(401).json({ message: "Erro de autenticação: token não informado" });
    return;
  }
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id) {
      res.status(400).json({ message: "Identificador de foto inválido." });
      return;
    }
    const foto = await buscarFotoPorId(id, authorization);
    res.json(foto);
  } catch (error) {
    console.error("Erro ao consultar status da análise da foto:", error);
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      if (status === 404 || status === 400) {
        res.status(status).json({ message: "Foto não encontrada ou identificador inválido." });
        return;
      }
    }
    res.status(502).json({ message: "Serviço de fotos indisponível." });
  }
};

export const getFotos = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const inicio = typeof req.query.inicio === "string" && req.query.inicio ? req.query.inicio : undefined;
    const fim = typeof req.query.fim === "string" && req.query.fim ? req.query.fim : undefined;
    const authorization = req.header("authorization");
    if (!authorization) {
      res.status(401).json({ message: "Erro de autenticação: token não informado" });
      return;
    }
    const fotos = await listarFotos(inicio, fim, authorization);
    res.json({ inicio: inicio || null, fim: fim || null, total: fotos.length, fotos });
  } catch (error) {
    console.error("Erro ao listar fotos:", error);
    res.status(502).json({ message: "Serviço de fotos indisponível." });
  }
};

export const getSensores = async (req: AuthenticatedRequest, res: Response) => {
  const inicio = typeof req.query.inicio === "string" && req.query.inicio ? req.query.inicio : undefined;
  const fim = typeof req.query.fim === "string" && req.query.fim ? req.query.fim : undefined;
  const range = typeof req.query.range === "string" ? req.query.range : "-24h";
  const authorization = req.header("authorization");

  if (!authorization) {
    res.status(401).json({ message: "Erro de autenticação: token não informado" });
    return;
  }

  try {
    const leituras = await consultarLeiturasSensores(
      { inicio, fim, range },
      authorization
    );
    res.json({ inicio: inicio || null, fim: fim || null, range, total: leituras.length, leituras });
  } catch (error) {
    console.error("Erro ao consultar o serviço de sensores:", error);
    res.status(502).json({ message: "Serviço de sensores indisponível." });
  }
};
