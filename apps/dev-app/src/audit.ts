import { api } from "./api.js";
import { exportAudit } from "./cli/main.js";

process.exitCode = await exportAudit(api, Bun.argv[2] ?? "reports", Bun.argv[3]);
