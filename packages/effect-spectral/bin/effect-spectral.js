#!/usr/bin/env node
import { createHash } from "node:crypto";

import { main } from "../dist/main.js";
import pkg from "../package.json" with { type: "json" };

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
process.exitCode = await main(process.argv.slice(2), pkg.version, digest);
