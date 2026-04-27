import { Router, Request, Response, NextFunction } from "express";
import axios from "axios";
import { z } from "zod";
import { DashBuildError } from "../lib/errors";

const router = Router();

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const apiUrl = (): string => process.env.DASHBUILD_API_URL ?? "http://localhost:8000";

// POST /api/auth/login — public, no JWT required
router.post("/login", async (req: Request, res: Response, next: NextFunction) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    next(new DashBuildError(`Invalid request body: ${parsed.error.message}`, 400));
    return;
  }

  try {
    const response = await axios.post(`${apiUrl()}/auth/login`, parsed.data, {
      headers: { "Content-Type": "application/json" },
    });
    res.json(response.data);
  } catch (err) {
    if (axios.isAxiosError(err) && err.response) {
      res.status(err.response.status).json(err.response.data);
      return;
    }
    next(new DashBuildError("Login failed", 502));
  }
});

export default router;
