import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";

import { exportAudit } from "../../src/cli/main.js";

const get = HttpApiEndpoint.get("get", "/items");
const other = HttpApiEndpoint.get("other", "/other").annotate(OpenApi.Identifier, "items.get");
const group = HttpApiGroup.make("items").add(get, other);
const api = HttpApi.make("Store").add(group);
process.exitCode = await exportAudit(api, Bun.argv[2] ?? "reports");
