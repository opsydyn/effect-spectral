import { BunServices } from "@effect/platform-bun";
import { HttpApiSpectral } from "@opsydyn/effect-spectral";
import { Console, Effect, FileSystem, Match, Path, Schema } from "effect";
import type { HttpApi, HttpApiGroup } from "effect/http-api";

const withBun = Effect.provide(BunServices.layer);

const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(HttpApiSpectral.Policy), {
  onExcessProperty: "error",
});

const encode = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

const exitCode = Match.type<boolean>().pipe(
  Match.when(Boolean, () => 0),
  Match.orElse(() => 1),
);

export const exportAudit = <Id extends string, Groups extends HttpApiGroup.Constraint>(
  api: HttpApi.HttpApi<Id, Groups>,
  directory: string,
  policyJson = '{"preset":"strict"}',
) => {
  function* write() {
    const policy = yield* decode(policyJson);
    const { document, report } = yield* HttpApiSpectral.audit(api, policy);
    const fs = yield* FileSystem.FileSystem;
    const paths = yield* Path.Path;
    const spec = yield* encode(document);
    const data = yield* encode(report);
    yield* fs.makeDirectory(directory, { recursive: true });
    yield* fs.writeFileString(paths.join(directory, "openapi.json"), spec);
    yield* fs.writeFileString(paths.join(directory, "quality.json"), data);
    yield* Console.log(
      `${report.policy.preset} policy · ${report.findings.length} findings · ${directory}`,
    );
    return exitCode(report.passed);
  }

  const failed = Console.error(
    "Audit failed. Check the API contract, policy and output directory.",
  ).pipe(Effect.map(() => 2));
  const program = Effect.gen(write);
  const task = program.pipe(
    withBun,
    Effect.catchCause(() => failed),
  );
  return Effect.runPromise(task);
};
