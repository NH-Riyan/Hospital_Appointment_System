// Vercel entry point: every request is rewritten here (see vercel.json) and
// handled by the Express app, which serves its routes under /api.
import { buildProductionApp } from "../src/production";

const { app } = buildProductionApp();

export default app;
