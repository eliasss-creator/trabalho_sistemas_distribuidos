import { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { env } from "../config/env.js";

const jwks = createRemoteJWKSet(
  new URL(env.keycloakJwksUrl)
);

export type AuthenticatedRequest = Request & {
  user?: {
    sub?: string;
    name?: string;
    email?: string;
    providerId?: string;
    roles: string[];
  };
};

export const authenticate = async (
  request: AuthenticatedRequest,
  response: Response,
  next: NextFunction
) => {
  const header = request.header("authorization");
  if (!header?.startsWith("Bearer ")) {
    response.status(401).json({
      message: "Erro de autenticação: token não informado"
    });
    return;
  }
  try {
    const token = header.slice(7).trim();
    if (!token) {
      response.status(401).json({
        message: "Erro de autenticação: token não informado"
      });
      return;
    }
    const { payload } = await jwtVerify(token, jwks, {
      issuer: env.keycloakIssuerUrl
    });

    const realmRoles =
      typeof payload.realm_access === "object" &&
      payload.realm_access !== null &&
      Array.isArray((payload.realm_access as { roles?: unknown }).roles)
        ? ((payload.realm_access as { roles: string[] }).roles)
        : [];

    request.user = {
      sub: payload.sub,
      name:
        typeof payload.name === "string"
          ? payload.name
          : typeof payload.preferred_username === "string"
            ? payload.preferred_username
            : undefined,
      email: typeof payload.email === "string" ? payload.email : undefined,
      providerId:
        typeof payload.providerId === "string" ? payload.providerId : undefined,
      roles: realmRoles
    };
    next();
  } catch (error) {
    console.error("Erro na validação do JWT:", error);
    response.status(401).json({
      message: "Erro de autenticação: token inválido ou expirado"
    });
  }
};

export const requireRole = (...allowedRoles: string[]) => {
  return (request: AuthenticatedRequest, response: Response, next: NextFunction) => {
    const userRoles = request.user?.roles || [];
    const hasRole = allowedRoles.some((role) => userRoles.includes(role));
    if (!hasRole) {
      response.status(403).json({
        message: `Acesso negado: perfil requerido (${allowedRoles.join(" ou ")})`
      });
      return;
    }
    next();
  };
};
