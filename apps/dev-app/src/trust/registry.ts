import { BunFileSystem, BunPath } from "@effect/platform-bun";
import { HttpApiSpectral } from "@opsydyn/effect-spectral";
import { Effect, Layer } from "effect";

const platform = Layer.merge(BunFileSystem.layer, BunPath.layer);
const supply = Effect.provide(platform);

function* load(file: string, overrides?: ReadonlyMap<string, string>) {
  return yield* HttpApiSpectral.readRegistry(file, overrides);
}

export const readRegistry = Effect.fnUntraced(load, supply);
