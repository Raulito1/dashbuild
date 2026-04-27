import { Request, Response, NextFunction } from "express";

export class DashBuildError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "DashBuildError";
    this.statusCode = statusCode;
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof DashBuildError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  if (err instanceof Error) {
    console.error("[unhandled error]", err);
    res.status(500).json({ error: "Internal server error" });
    return;
  }

  res.status(500).json({ error: "Unknown error" });
}
