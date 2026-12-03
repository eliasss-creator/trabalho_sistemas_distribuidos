import { Router } from "express";
import multer from "multer";
import { authenticate, requireRole } from "../middlewares/auth.middleware.js";
import {
  getFoto,
  getFotos,
  getSensores,
  uploadFoto
} from "../controllers/estufa.controller.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }
});

export const estufaRouter = Router();

// Apenas Administrador pode enviar fotos
estufaRouter.post(
  "/fotos/upload",
  authenticate,
  requireRole("administrador"),
  upload.single("foto"),
  uploadFoto
);

// Cliente e Administrador podem consultar fotos e sensores por período
estufaRouter.get(
  "/fotos/:id",
  authenticate,
  requireRole("administrador", "cliente"),
  getFoto
);

estufaRouter.get(
  "/fotos",
  authenticate,
  requireRole("administrador", "cliente"),
  getFotos
);

estufaRouter.get(
  "/sensores",
  authenticate,
  requireRole("administrador", "cliente"),
  getSensores
);
