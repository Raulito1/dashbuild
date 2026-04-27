import { Router, Request, Response, NextFunction } from "express";
import axios from "axios";
import { DashBuildError } from "../lib/errors";

const router = Router();

const apiUrl = (): string =>
  process.env.DASHBUILD_API_URL ?? "http://localhost:8000";

function userHeaders(req: Request): Record<string, string> {
  const user = req.user!;
  return {
    "X-User-Id": user.userId,
    "X-User-Role": user.role,
    "X-App-Id": user.appId,
  };
}

// GET /api/schema/tables
router.get(
  "/tables",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const response = await axios.get(
        `${apiUrl()}/api/schema/tables`,
        { headers: userHeaders(req) },
      );
      res.json(response.data);
    } catch (err) {
      if (axios.isAxiosError(err) && err.response) {
        res.status(err.response.status).json(err.response.data);
        return;
      }
      next(new DashBuildError("Failed to fetch schema tables", 502));
    }
  },
);

// GET /api/schema/tables/:tableName/columns
router.get(
  "/tables/:tableName/columns",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tableName } = req.params;
      const response = await axios.get(
        `${apiUrl()}/api/schema/tables/${encodeURIComponent(tableName)}/columns`,
        { headers: userHeaders(req) },
      );
      res.json(response.data);
    } catch (err) {
      if (axios.isAxiosError(err) && err.response) {
        res.status(err.response.status).json(err.response.data);
        return;
      }
      next(new DashBuildError("Failed to fetch table columns", 502));
    }
  },
);

export default router;
