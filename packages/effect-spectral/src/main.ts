import * as NodeChildProcessSpawner from "@effect/platform-node-shared/NodeChildProcessSpawner";
import * as NodeFileSystem from "@effect/platform-node-shared/NodeFileSystem";
import * as NodePath from "@effect/platform-node-shared/NodePath";
import * as NodeStdio from "@effect/platform-node-shared/NodeStdio";
import * as NodeTerminal from "@effect/platform-node-shared/NodeTerminal";
import {
  Console,
  Data,
  Effect,
  FileSystem,
  JsonSchema,
  Layer,
  Match,
  Option,
  Schema,
} from "effect";
import { Argument, CliConfig, CliOutput, Command, GlobalFlag } from "effect/cli";

import { reviewedComparison } from "./cli.js";
import { documentation } from "./coverage.js";
import { inspectDocumentation } from "./lint.js";
import { policySchema, resolvePolicy } from "./policy.js";
import { readRegistry } from "./registry-reader.js";
import { capture, verify } from "./registry-snapshot.js";
import { evaluateRegistry, evaluateService, triangleEvidence } from "./runtime.js";

const platform = Layer.provideMerge(
  NodeChildProcessSpawner.layer,
  Layer.mergeAll(NodeFileSystem.layer, NodePath.layer, NodeStdio.layer, NodeTerminal.layer),
);

// Effect prints implicit help on stdout by default. Only requested output belongs there.
const present = Match.type<CliOutput.Presenter.Event>().pipe(
  Match.when({ _tag: "Help", reason: "Implicit" }, () =>
    Console.error("Run effect-spectral --help for usage."),
  ),
  Match.tag("InvalidInvocation", ({ commandPath }) =>
    Console.error("Invalid arguments. Run " + commandPath.join(" ") + " --help for usage."),
  ),
  Match.orElse(CliOutput.defaultPresenter.present),
);

const cli = Layer.mergeAll(
  platform,
  CliOutput.layerPresenter({ present }),
  CliConfig.layer({
    builtIns: [GlobalFlag.Help, GlobalFlag.Version, GlobalFlag.Completions],
  }),
);

const decodeSpec = Schema.decodeUnknownEffect(Schema.fromJsonString(documentation));

const decodePolicy = Schema.decodeUnknownEffect(Schema.fromJsonString(policySchema), {
  onExcessProperty: "error",
});

const encode = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

class Blocked extends Data.TaggedClass("Blocked") {}

class InvalidInput extends Data.TaggedError("InvalidInput")<{
  readonly message: string;
  readonly cause: unknown;
}> {}

function* load(path: string) {
  const fs = yield* FileSystem.FileSystem;
  const bytes = yield* fs.readFile(path);
  const text = yield* Effect.try(() => new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  return { bytes, text };
}

const read = Effect.fnUntraced(load);

function* print(report: { readonly passed: boolean }) {
  const json = yield* encode(report);
  yield* Effect.filterOrFail(
    Console.log(json),
    () => report.passed,
    () => new Blocked(),
  );
}

const output = Effect.fnUntraced(print);

function loadPolicy(path: string) {
  return read(path).pipe(
    Effect.map((file) => file.text),
    Effect.flatMap(decodePolicy),
  );
}

function* lintInput({
  spec,
  policy,
}: {
  readonly spec: string;
  readonly policy: Option.Option<string>;
}) {
  const document = yield* decodeSpec((yield* read(spec)).text);
  const options = yield* Option.match(policy, {
    onNone: () => Effect.succeed({}),
    onSome: loadPolicy,
  });
  return yield* inspectDocumentation(document, resolvePolicy({ preset: "strict", ...options }));
}

const lintError = Effect.mapError(
  (cause) =>
    new InvalidInput({
      cause,
      message: "effect-spectral lint failed. Check the OpenAPI 3.1 JSON and policy file.",
    }),
);

const lint = Effect.fnUntraced(lintInput, lintError, Effect.flatMap(output));

const lintCommand = Command.make(
  "lint",
  {
    spec: Argument.String("openapi.json").pipe(
      Argument.withDescription("Local Effect OpenAPI 3.1 snapshot"),
    ),
    policy: Argument.String("policy.json").pipe(
      Argument.withDescription("Policy overrides. Defaults to strict."),
      Argument.optional,
    ),
  },
  lint,
).pipe(Command.withDescription("Check documentation and write a JSON quality report."));

const decodeEvidence = Schema.decodeUnknownEffect(Schema.fromJsonString(triangleEvidence), {
  onExcessProperty: "error",
});

function* validateEvidence({ file }: { readonly file: string }) {
  const input = yield* read(file);
  const value = yield* decodeEvidence(input.text);
  const summary = {
    version: value.version,
    valid: true,
    checks: value.checks.length,
    mutation: Boolean(value.mutation),
  };
  const json = yield* encode(summary);
  yield* Console.log(json);
}

const evidenceError = Effect.mapError(
  (cause) =>
    new InvalidInput({
      cause,
      message: "Invalid Triangle of Trust evidence. Check the version 1 file.",
    }),
);

const validateEvidenceHandler = Effect.fnUntraced(validateEvidence, evidenceError);

const evidenceCommand = Command.make(
  "evidence",
  { file: Argument.String("evidence.json") },
  validateEvidenceHandler,
).pipe(
  Command.withDescription("Validate a portable evidence file. Does not enforce test outcomes."),
);

function* registryFile({ file }: { readonly file: string }) {
  const entries = yield* readRegistry(file);
  return yield* evaluateRegistry(entries);
}

const registryError = Effect.mapError(
  (cause) =>
    new InvalidInput({
      cause,
      message: "Invalid or unavailable service registry. Check the manifest.",
    }),
);

const checkRegistry = Effect.fnUntraced(registryFile, registryError, Effect.flatMap(output));

const registryCommand = Command.make(
  "registry-gate",
  { file: Argument.String("services.json") },
  checkRegistry,
).pipe(
  Command.withDescription("Evaluate every registered service and write one JSON gate report."),
);

const parseProfile = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

function* reportFile(path: string) {
  const file = yield* read(path);
  return yield* decodeEvidence(file.text);
}

const readReport = Effect.fnUntraced(reportFile);

function readBaseline(path: string) {
  return readReport(path).pipe(Effect.map((baseline) => ({ baseline })));
}

type ServiceFiles = {
  readonly profile: string;
  readonly candidate: string;
  readonly baseline: Option.Option<string>;
};

function* serviceFiles(files: ServiceFiles) {
  const profile = yield* parseProfile((yield* read(files.profile)).text);
  const candidate = yield* reportFile(files.candidate);
  const previous = yield* Option.match(files.baseline, {
    onNone: () => Effect.succeed({}),
    onSome: readBaseline,
  });
  return yield* evaluateService({ profile, candidate, ...previous });
}

const serviceError = Effect.mapError(
  (cause) =>
    new InvalidInput({
      cause,
      message: "Invalid service profile or evidence. Check the input files.",
    }),
);

const checkService = Effect.fnUntraced(serviceFiles, serviceError, Effect.flatMap(output));

const serviceCommand = Command.make(
  "service-gate",
  {
    profile: Argument.String("profile.json"),
    candidate: Argument.String("candidate.json"),
    baseline: Argument.String("baseline.json").pipe(Argument.optional),
  },
  checkService,
).pipe(
  Command.withDescription(
    "Evaluate candidate evidence against a service profile and optional baseline.",
  ),
);

function* schemaDocument() {
  const { schema, definitions } = Schema.toJsonSchemaDocument(triangleEvidence, {
    onExcessProperty: "error",
  });
  const doc = { $schema: JsonSchema.META_SCHEMA_URI_DRAFT_2020_12, ...schema, $defs: definitions };
  const json = yield* encode(doc);
  yield* Console.log(json);
}

const schemaDocumentHandler = Effect.fnUntraced(schemaDocument, evidenceError);

const schemaCommand = Command.make("evidence-schema", {}, schemaDocumentHandler).pipe(
  Command.withDescription("Write the structural JSON Schema for portable evidence v1."),
);

type CompareInput = {
  readonly baseline: string;
  readonly candidate: string;
  readonly review: string;
};

function integrityCommands(hash: (bytes: Uint8Array) => string) {
  const file = Argument.String("services.json");
  const fail = Effect.mapError(
    (cause) =>
      new InvalidInput({
        cause,
        message:
          "Invalid registry snapshot or input. Check pins, profiles and full evidence revisions.",
      }),
  );
  const take = Effect.fnUntraced(
    function* ({ file: path }: { readonly file: string }) {
      return yield* capture(path, hash);
    },
    fail,
    Effect.flatMap(output),
  );
  const check = Effect.fnUntraced(
    function* (args: Parameters<typeof verify>[0]) {
      return yield* verify(args, hash);
    },
    fail,
    Effect.flatMap(output),
  );
  return [
    Command.make("registry-snapshot", { file }, take).pipe(
      Command.withDescription("Record exact registry artifact digests and revisions for review."),
    ),
    Command.make(
      "registry-verify",
      {
        file,
        approved: Argument.String("approved.json"),
        previous: Argument.String("previous.json").pipe(Argument.optional),
      },
      check,
    ).pipe(
      Command.withDescription(
        "Verify approved bytes and compare optional previous service outcomes.",
      ),
    ),
  ] as const;
}

function commands(digest: (bytes: Uint8Array) => string) {
  function* compareInput({ baseline, candidate, review }: CompareInput) {
    const before = yield* read(baseline);
    const after = yield* read(candidate);
    const approval = yield* read(review);
    return yield* reviewedComparison(before, after, approval.text, digest);
  }

  const compareError = Effect.mapError(
    (cause) =>
      new InvalidInput({
        cause,
        message: "effect-spectral compare failed. Check the snapshots, digests and review file.",
      }),
  );
  const compare = Effect.fnUntraced(compareInput, compareError, Effect.flatMap(output));
  const compareCommand = Command.make(
    "compare",
    {
      baseline: Argument.String("baseline.json"),
      candidate: Argument.String("candidate.json"),
      review: Argument.String("review.json").pipe(
        Argument.withDescription("Protected digests and reviewed exceptions"),
      ),
    },
    compare,
  ).pipe(Command.withDescription("Compare snapshots and write a reviewed JSON report."));
  return Command.make("effect-spectral").pipe(
    Command.withDescription(
      "Inspect Effect HTTP APIs. Exit 0 on pass, 1 when blocked and 2 on input or execution failure.",
    ),
    Command.withSubcommands([
      lintCommand,
      compareCommand,
      evidenceCommand,
      schemaCommand,
      serviceCommand,
      registryCommand,
      ...integrityCommands(digest),
    ]),
    Command.withExamples([
      {
        command: "effect-spectral lint openapi.json",
        description: "Check strict documentation policy",
      },
      {
        command: "effect-spectral compare baseline.json candidate.json review.json",
        description: "Check compatibility",
      },
    ]),
  );
}

const provideCli = Effect.provide(cli);

function failed(message: string) {
  return Console.error(message).pipe(Effect.map(() => 2));
}

export async function main(
  argv: readonly string[],
  version: string,
  digest: (bytes: Uint8Array) => string,
) {
  const run = Command.runWith(commands(digest), { version });
  const task = run(argv).pipe(
    provideCli,
    Effect.map(() => 0),
    Effect.catchTags({
      Blocked: () => Effect.succeed(1),
      InvalidInput: ({ message }) => failed(message),
      ShowHelp: () => Effect.succeed(2),
    }),
    Effect.catchCause(() => failed("effect-spectral failed. Check the command and runtime.")),
  );
  return await Effect.runPromise(task);
}
