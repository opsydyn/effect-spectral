import { assertTestCoverage, createSut, propertyTest, testPaths } from "@xstate/test";
import { Effect, Schema } from "effect";
import * as fc from "fast-check";
import { expect, it, type TestContext } from "vitest";
import { createMachine, types } from "xstate";

import { HttpApiSpectral, type WebSocketEvent } from "../../src/index.js";
import { campaign, record } from "./measure.js";

const reject = { target: "rejected" } as const;
const invalid = { open: reject, send: reject, receive: reject, leave: reject, shutdown: reject };

const model = createMachine({
  id: "conversation",
  schemas: {
    events: {
      open: types<{}>(),
      send: types<{}>(),
      receive: types<{}>(),
      leave: types<{}>(),
      shutdown: types<{}>(),
    },
  },
  initial: "connecting",
  states: {
    connecting: { on: { ...invalid, open: { target: "open" } } },
    open: {
      on: {
        open: reject,
        send: { target: "open" },
        receive: { target: "open" },
        leave: { target: "clientClosing" },
        shutdown: { target: "serverClosing" },
      },
    },
    clientClosing: { on: { ...invalid, shutdown: { target: "closed" } } },
    serverClosing: { on: { ...invalid, leave: { target: "closed" } } },
    closed: { on: invalid },
    rejected: {},
  },
});

const invalidTransition = Schema.is(Schema.Literal("invalid-transition"));

async function session() {
  const capture: Array<WebSocketEvent> = [];

  function append(event: WebSocketEvent) {
    return () => {
      capture.push(event);
    };
  }

  async function read() {
    const check = HttpApiSpectral.verifyWebSocketConversation({
      client: Schema.Literal("ask"),
      server: Schema.Literal("reply"),
      events: capture,
      allowPartial: true,
    });
    const state = check.pipe(
      Effect.map((result) => result.state),
      Effect.catchIf(
        (error) => invalidTransition(error.reason),
        () => Effect.succeed("rejected" as const),
      ),
    );
    const value = await Effect.runPromise(state);
    return value;
  }

  return {
    read,
    events: {
      open: append({ type: "open" }),
      send: append({ type: "message", from: "client", data: "ask" }),
      receive: append({ type: "message", from: "server", data: "reply" }),
      leave: append({ type: "close", from: "client", code: 1000 }),
      shutdown: append({ type: "close", from: "server", code: 1001 }),
    },
  };
}

const sut = createSut(model, { create: session, projectModel: (snapshot) => snapshot.value });

async function edges() {
  const { coverage } = await testPaths(model, { pathGenerator: "edges", sut });
  expect(coverage.transitions.covered).toHaveLength(25);
  expect(coverage.states.covered).toHaveLength(6);
  assertTestCoverage(coverage, { transitions: 1, stateNodes: 1, unknown: "fail" });
}

it("checks each of five commands in every live or closed state", edges);

it("replays a server-initiated closure and late message", async () => {
  await testPaths(model, {
    sut,
    strictReplay: true,
    fromEvents: [
      { type: "open" },
      { type: "send" },
      { type: "receive" },
      { type: "shutdown" },
      { type: "leave" },
      { type: "send" },
    ],
  });
});

const seed = 6455;

async function sequences({ task }: TestContext) {
  const complete = record(task, model.id, seed);
  const run = campaign(task, model.id, seed);
  const { coverage } = await propertyTest(model, {
    sut: { ...sut, complete: run.complete },
    seed,
    numRuns: 2000,
    maxCommands: 16,
    failures: run.failures,
    events: {
      open: fc.constant({}),
      send: fc.constant({}),
      receive: fc.constant({}),
      leave: fc.constant({}),
      shutdown: fc.constant({}),
    },
  });
  complete(coverage);
  expect(coverage.exploration.completedRuns).toBe(2000);
  expect(coverage.transitionPairs.covered).toHaveLength(35);
  assertTestCoverage(coverage, {
    transitions: 1,
    stateNodes: 1,
    transitionPairs: 1,
    unknown: "fail",
  });
}

it("checks generated lifecycle command sequences", sequences);
