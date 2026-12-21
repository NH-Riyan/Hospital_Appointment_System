import { config } from "./config";
import { buildProductionApp } from "./production";

let built: ReturnType<typeof buildProductionApp>;
try {
  built = buildProductionApp();
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
const { app, pool } = built;

const server = app.listen(config.PORT, () => {
  console.log(`hospital-server listening on port ${config.PORT}`);
});

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down`);
  const forceTimer = setTimeout(() => {
    console.error("shutdown timed out after 10s, forcing exit");
    process.exit(1);
  }, 10_000);
  forceTimer.unref();
  server.close(() => {
    pool.end().then(
      () => process.exit(0),
      (err) => {
        console.error("error closing pool", err);
        process.exit(1);
      },
    );
  });
  server.closeIdleConnections();
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
