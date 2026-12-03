import { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";

const issuerUrl = process.env.KEYCLOAK_ISSUER_URL;
const jwksUrl = process.env.KEYCLOAK_JWKS_URL;

if (!issuerUrl || !jwksUrl) {
  throw new Error("KEYCLOAK_ISSUER_URL and KEYCLOAK_JWKS_URL must be configured");
}

const jwks = createRemoteJWKSet(new URL(jwksUrl));

export type AuthenticatedRequest = Request & {
  user?: {
    sub?: string;
    name?: string;
    email?: string;
    roles: string[];
  };
};

export const authenticate = async (
  request: AuthenticatedRequest,
  response: Response,
  next: NextFunction
) => {
  const authorization = request.header("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    response.status(401).json({ message: "Erro de autenticação: token não informado" });
    return;
  }

  try {
    const token = authorization.slice(7).trim();
    if (!token) {
      response.status(401).json({ message: "Erro de autenticação: token não informado" });
      return;
    }

    const { payload } = await jwtVerify(token, jwks, { issuer: issuerUrl });
    const realmAccess = payload.realm_access;
    const roles =
      typeof realmAccess === "object" &&
      realmAccess !== null &&
      Array.isArray((realmAccess as { roles?: unknown }).roles)
        ? (realmAccess as { roles: string[] }).roles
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
      roles
    };
    next();
  } catch (error) {
    console.error("Erro na validação do JWT no serviço de fotos:", error);
    response.status(401).json({
      message: "Erro de autenticação: token inválido ou expirado"
    });
  }
};

export const requireRole = (...allowedRoles: string[]) => {
  return (
    request: AuthenticatedRequest,
    response: Response,
    next: NextFunction
  ) => {
    const userRoles = request.user?.roles || [];
    if (!allowedRoles.some((role) => userRoles.includes(role))) {
      response.status(403).json({
        message: `Acesso negado: perfil requerido (${allowedRoles.join(" ou ")})`
      });
      return;
    }
    next();
  };
};
