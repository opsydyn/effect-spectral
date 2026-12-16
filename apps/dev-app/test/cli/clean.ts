import { Schema } from "effect";
import { ProblemDetails } from "effect/http";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/http-api";

import { exportAudit } from "../../src/cli/main.js";

const item = Schema.Struct({ id: Schema.String }).annotate({
  identifier: "Item",
  description: "Catalog item",
});

const missing = Schema.Struct({ title: Schema.String, status: Schema.Literal(404) })
  .annotate({ description: "Item not found" })
  .pipe(
    HttpApiSchema.status(404),
    HttpApiSchema.asJson({ contentType: ProblemDetails.contentType }),
  );

const get = HttpApiEndpoint.get("get", "/items", { success: item, error: missing })
  .annotate(OpenApi.Summary, "List items")
  .annotate(OpenApi.Description, "Returns items from the store.");

const group = HttpApiGroup.make("items")
  .add(get)
  .annotate(OpenApi.Description, "Catalog inventory");

const api = HttpApi.make("Store").add(group).annotate(OpenApi.Description, "Browse inventory.");
process.exitCode = await exportAudit(api, Bun.argv[2] ?? "reports");
