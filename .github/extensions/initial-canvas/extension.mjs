// Extension: initial-canvas
// A learning demo canvas for DRAKON.
//
// extension.json declares this canvas and its actions, so the canvas is listed
// without starting this process; the process starts when the canvas is first
// opened. This entry point registers the canvas from that same declaration, so
// the two cannot drift apart: declare the canvas's actions and input schemas in
// extension.json, and add a handler below for each declared action. To add
// another canvas, declare it in extension.json and register it with its own
// createCanvas call below; every declared canvas must be registered.
// extension.json accepts only the $schema, schemaVersion, version, initialization,
// tools, canvases, and commands fields; any other field turns on-demand loading
// off.
//
// This single-file skeleton is a starting point. For more complex canvases
// (multiple actions with non-trivial logic, shared state, a custom renderer,
// etc.) prefer splitting things out: move each action handler into its own
// function, extract `open`/`onClose` into helpers, and pull large units
// (renderer assets, schema definitions, shared utilities) into sibling files
// imported from this entry point. Keep extension.mjs focused on wiring.

import { createServer } from "node:http";
import { joinSession, createCanvas } from "@microsoft/copilot-sdk/extension";
import manifest from "./extension.json" with { type: "json" };

const servers = new Map();
const counters = new Map();

function renderHtml(instanceId) {
    const count = counters.get(instanceId) ?? 0;
    return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="var(--background-color-default, #0a0f1b)" />
    <title>Initial Canvas</title>
    <style>
      :root {
        --status-bar-color: var(--background-color-default, #0a0f1b);
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        background: var(--background-color-default, #0a0f1b);
        color: var(--text-color-default, #f6f3ee);
        font-family: var(--font-sans, system-ui, sans-serif);
      }
      main {
        width: min(28rem, calc(100% - 32px));
        padding: 32px;
        border: 1px solid var(--border-color-default, #30363d);
        border-radius: 16px;
        text-align: center;
      }
      h1 { margin: 0 0 24px; font-size: var(--text-title-large, 26px); }
      #count {
        display: block;
        margin: 16px 0 24px;
        font-size: 64px;
        font-variant-numeric: tabular-nums;
      }
      button {
        min-height: 44px;
        padding: 10px 18px;
        border: 1px solid var(--color-focus-outline, #58a6ff);
        border-radius: 8px;
        background: var(--color-focus-outline, #58a6ff);
        color: var(--color-white, #fff);
        font: inherit;
        font-weight: 600;
        cursor: pointer;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>Initial Canvas</h1>
      <p>Counter</p>
      <output id="count">${count}</output>
      <button id="increment" type="button">Increment</button>
    </main>
    <script>
      const count = document.querySelector("#count");
      document.querySelector("#increment").addEventListener("click", async () => {
        const response = await fetch("/increment", { method: "POST" });
        const state = await response.json();
        count.value = state.count;
        count.textContent = state.count;
      });
    </script>
  </body>
</html>`;
}

async function startServer(instanceId) {
    const server = createServer((req, res) => {
        if (req.url === "/" && req.method === "GET") {
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.end(renderHtml(instanceId));
            return;
        }

        if (req.url === "/increment" && req.method === "POST") {
            const count = (counters.get(instanceId) ?? 0) + 1;
            counters.set(instanceId, count);
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ count }));
            return;
        }

        res.statusCode = 404;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.end("Not found");
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    return { server, url: `http://127.0.0.1:${port}/` };
}

const actionHandlers = {
    increment: async (ctx) => {
        const amount = ctx.input?.amount ?? 1;
        const count = (counters.get(ctx.instanceId) ?? 0) + amount;
        counters.set(ctx.instanceId, count);
        return { count, instanceId: ctx.instanceId };
    },
};

const [declaration] = manifest.canvases;

await joinSession({
    canvases: { definitions: [
        createCanvas({
            ...declaration,
            actions: declaration.actions?.map((action) => {
                const handler = Object.hasOwn(actionHandlers, action.name)
                    ? actionHandlers[action.name]
                    : undefined;
                if (typeof handler !== "function") {
                    throw new Error(`No handler for action "${action.name}" declared in extension.json`);
                }
                return { ...action, handler };
            }),
            open: async (ctx) => {
                let entry = servers.get(ctx.instanceId);
                if (!entry) {
                    entry = await startServer(ctx.instanceId);
                    servers.set(ctx.instanceId, entry);
                }
                return {
                    title: declaration.displayName,
                    url: entry.url,
                };
            },
            onClose: async (ctx) => {
                const entry = servers.get(ctx.instanceId);
                if (entry) {
                    servers.delete(ctx.instanceId);
                    await new Promise((resolve) => entry.server.close(() => resolve()));
                }
            },
        }),
    ] },
});
