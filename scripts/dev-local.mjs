import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const root = process.cwd();
const builtConfigPath = path.join(root, "dist", "worker", "wrangler.json");
const localConfigPath = path.join(root, "dist", "worker", "wrangler.local.json");

if (!fs.existsSync(builtConfigPath)) {
  console.error("Missing dist/worker/wrangler.json. Run `npm run build` first.");
  process.exit(1);
}

const cfg = JSON.parse(fs.readFileSync(builtConfigPath, "utf8"));
delete cfg.ai;
fs.writeFileSync(localConfigPath, JSON.stringify(cfg, null, 2));

const port = process.env.PORT || "8787";
const wranglerEntry = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");
const child = spawn(
  process.execPath,
  [wranglerEntry, "dev", "--config", "dist/worker/wrangler.local.json", "--port", port],
  {
    cwd: root,
    stdio: "inherit",
  }
);

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
