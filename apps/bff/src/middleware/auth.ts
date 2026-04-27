import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

interface JwtPayload {
  userId: string;
  email: string;
  role: string;
  appId: string;
}

function isJwtPayload(obj: unknown): obj is JwtPayload {
  return (
    typeof obj === "object" &&
    obj !== null &&
    typeof (obj as Record<string, unknown>).userId === "string" &&
    typeof (obj as Record<string, unknown>).email === "string" &&
    typeof (obj as Record<string, unknown>).role === "string" &&
    typeof (obj as Record<string, unknown>).appId === "string"
  );
}

export function validateJWT(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  // Health route skips JWT validation
  if (req.path === "/health") {
    next();
    return;
  }

  const authHeader = req.headers.authorization;

  if (!authHeader) {
    res.status(401).json({ error: "Authorization header is missing" });
    return;
  }

  if (!authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authorization header must use Bearer scheme" });
    return;
  }

  const token = authHeader.slice(7);

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    res.status(500).json({ error: "Server misconfiguration: JWT_SECRET not set" });
    return;
  }

  try {
    const decoded = jwt.verify(token, secret);

    if (!isJwtPayload(decoded)) {
      res.status(401).json({
        error: "Invalid token: missing required fields (userId, email, role, appId)",
      });
      return;
    }

    req.user = {
      userId: decoded.userId,
      email: decoded.email,
      role: decoded.role,
      appId: decoded.appId,
    };

    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      res.status(401).json({ error: "Token has expired" });
      return;
    }
    if (err instanceof jwt.JsonWebTokenError) {
      res.status(401).json({ error: "Invalid token signature" });
      return;
    }
    res.status(401).json({ error: "Token verification failed" });
  }
}
