import { Request, Response } from "express";
import {
  createAuthorizationUrl,
  exchangeCodeForTokens
} from "../services/oauth.service.js";

export const login = (_request: Request, response: Response) => {
  response.redirect(createAuthorizationUrl());
};

export const callback = async (request: Request, response: Response) => {
  const { code, state, error } = request.query;
  if (error || typeof code !== "string" || typeof state !== "string") {
    response.status(400).json({ message: "Falha na autenticação OAuth" });
    return;
  }
  try {
    const tokens = await exchangeCodeForTokens(code, state) as Record<string, any>;
    const accessToken = tokens.accessToken || tokens.access_token || "";
    const frontendUrl = process.env.FRONTEND_URL || "http://localhost";
    response.redirect(`${frontendUrl}/#access_token=${encodeURIComponent(accessToken)}`);
  } catch (err) {
    console.error("Erro no callback OAuth:", err);
    response.status(400).json({ message: "State inválido ou expirado. Tente fazer login novamente." });
  }
};
