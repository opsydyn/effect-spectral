import { BunHttpServer, BunRuntime } from "@effect/platform-bun";
import { Layer } from "effect";
import { HttpRouter } from "effect/http";

import { development } from "./service.js";

const local = BunHttpServer.layer({ hostname: "127.0.0.1", port: 43990 });
const program = HttpRouter.serve(development).pipe(Layer.provide(local), Layer.launch);
BunRuntime.runMain(program);
