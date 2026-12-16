import { always, eventually } from "@antithesishq/bombadil";
import { actions, extract, registerCustomAction, type State } from "@antithesishq/bombadil/browser";

export {
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from "@antithesishq/bombadil/browser/defaults";

function observe({ document, window }: State) {
  const run = Number(document.querySelector(".run")?.textContent?.match(/#(\d+)/)?.[1] ?? 0);
  const previous = Number(window.sessionStorage.getItem("attempt") ?? 0);
  return {
    run,
    previous,
    controls: document.querySelectorAll(".heading button:enabled").length,
    panels: document.querySelectorAll("#runtime").length,
    confirmed: window.sessionStorage.getItem("confirmed") === "yes",
  };
}

const snapshot = extract(observe);

const refresh = registerCustomAction(
  "refreshDashboard",
  async (document, window, attempt: number) => {
    const button = document.querySelector<HTMLButtonElement>(".heading button");

    if (button) {
      window.sessionStorage.setItem("attempt", String(attempt));

      if (window.location.search.includes("stall"))
        button.form?.addEventListener("submit", (event) => event.preventDefault(), { once: true });

      button.click();
    }
  },
);

const poll = registerCustomAction("awaitProgress", async (_document, window) => {
  await new Promise<void>((resolve) => window.setTimeout(resolve, 400));
});

const confirm = registerCustomAction("confirmProgress", async (_document, window) => {
  window.sessionStorage.setItem("confirmed", "yes");
});

const inspect = registerCustomAction(
  "inspectDashboard",
  async (document, _window, index: number) => {
    const links = document.querySelectorAll<HTMLAnchorElement>(
      ".runtime a[href^='#'],.trust a[href^='#']",
    );
    links[index]?.click();
  },
);

export const available = always(
  () =>
    snapshot.current.controls === 1 && snapshot.current.panels === 1 && snapshot.current.run > 0,
);

export const refreshProgress = always(
  eventually(() => snapshot.current.run > snapshot.current.previous).within(2, "seconds"),
);

function choices() {
  const state = snapshot.current;

  if (!state.previous) return [inspect(0), inspect(1), inspect(2), inspect(3), refresh(state.run)];

  if (state.run <= state.previous) return [poll()];

  if (!state.confirmed) return [confirm()];

  return [inspect(0), inspect(1), inspect(2), inspect(3), inspect(4), inspect(5), poll()];
}

export const interactions = actions(choices);
