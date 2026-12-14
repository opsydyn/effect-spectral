import type { OpenApi } from "effect/http-api"

export const methods = [
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
  "trace",
] as const
const present = (text: unknown) => typeof text === "string" && text.trim().length > 0
const count = (values: ReadonlyArray<unknown>) =>
  ({
    documented: values.filter(present).length,
    total: values.length,
  }) as const
const published = (item: OpenApi.OpenAPISpecPathItem) =>
  methods.map((method) => item[method]).filter((operation) => operation !== undefined)
const errorDescriptions = (operation: OpenApi.OpenAPISpecOperation) =>
  Object.entries(operation.responses)
    .filter(([status]) => /^[45]\d\d$/.test(status))
    .map(([, response]) => response.description?.trim().replace(/^Error$/, ""))
export const coverage = (spec: OpenApi.OpenAPISpec) => {
  const operations = Object.values(spec.paths).flatMap(published)
  const schemas = Object.values(spec.components.schemas)
  return {
    groups: count(spec.tags.map((group) => group.description)),
    summaries: count(operations.map((operation) => operation.summary)),
    descriptions: count(operations.map((operation) => operation.description)),
    schemas: count(schemas.map((schema) => schema.description)),
    errors: count(operations.flatMap(errorDescriptions)),
  } as const
}
