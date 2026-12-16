import { Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";

const track = Schema.Struct({ title: Schema.String, artist: Schema.String });
const list = HttpApiEndpoint.get("list", "/tracks", { success: Schema.Array(track) });

const artists = HttpApiEndpoint.get("artists", "/artists", {
  success: Schema.Array(Schema.String),
}).annotate(OpenApi.Summary, "List artists");

const albums = HttpApiEndpoint.get("albums", "/albums", {
  success: Schema.Array(Schema.String),
}).annotate(OpenApi.Description, "Returns album names.");

const catalog = HttpApiGroup.make("catalog").add(list, artists, albums);

export const api = HttpApi.make("Library")
  .add(catalog)
  .annotate(OpenApi.Title, "Record Library")
  .annotate(OpenApi.Version, "1.0.0");
