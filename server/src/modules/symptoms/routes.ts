import { Router } from "express";
import type { AppDeps } from "../../app";
import { authenticate } from "../../auth/middleware";
import { aiCheckLimiter } from "../../lib/rateLimit";
import { parse } from "../../lib/validate";
import { checkSymptoms, symptomCheckBodySchema } from "./service";

export function symptomsRouter(deps: AppDeps): Router {
  const router = Router();

  // Department suggestion from a symptom description. Signed-in users only (it can use the AI quota).
  // Answers with departments and an emergency flag only: never a diagnosis.
  router.post("/symptom-check", authenticate(deps), aiCheckLimiter(), async (req, res) => {
    const { text } = parse(symptomCheckBodySchema, req.body);
    res.json(await checkSymptoms(deps.db, deps.aiChat, text));
  });

  return router;
}
