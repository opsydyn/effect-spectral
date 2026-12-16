import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";

const verifyMissingDocs = () => {
  const endpoint = HttpApiEndpoint.get("list", "/tracks");
  const api = HttpApi.make("Library").add(HttpApiGroup.make("tracks").add(endpoint));
  const document = OpenApi.fromApi(api);
  expect(document.openapi).toBe("3.1.0");
  const operation = document.paths["/tracks"]?.get;
  expect(operation?.operationId).toBe("tracks.list");
  expect(operation?.summary).toBeUndefined();
  expect(operation?.description).toBeUndefined();
};

it.effect("keeps the operation identity when documentation is missing", () =>
  Effect.sync(verifyMissingDocs),
);
