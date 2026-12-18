// Runs the server and the client dev servers together. Ctrl+C stops both.
import { spawn } from "node:child_process";

const apps = [
  { name: "server", color: "\x1b[36m" },
  { name: "client", color: "\x1b[35m" },
];

const children = apps.map(({ name, color }) => {
  const child = spawn("npm", ["run", "dev", "--prefix", name], {
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const prefix = `${color}[${name}]\x1b[0m `;
  const pipe = (stream, out) =>
    stream.on("data", (chunk) => {
      for (const line of chunk.toString().split(/\r?\n/)) if (line) out.write(prefix + line + "\n");
    });
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on("exit", (code) => {
    console.log(`${prefix}exited with code ${code}`);
    stopAll();
  });
  return child;
});

let stopping = false;
function stopAll() {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill();
  setTimeout(() => process.exit(0), 500);
}

process.on("SIGINT", stopAll);
process.on("SIGTERM", stopAll);
