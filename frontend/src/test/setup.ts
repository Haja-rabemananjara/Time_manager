import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";
import * as axeMatchers from "vitest-axe/matchers";
import { expect } from "vitest";

// The app texts, in French as the tests expect them.
import "@/i18n";

// Adds expect(...).toHaveNoViolations() for the accessibility tests.
expect.extend(axeMatchers);

// findBy* and waitFor give up after 1 s by default, too short on slow machines.
configure({ asyncUtilTimeout: 5000 });

// jsdom does not implement these browser APIs. Radix (tooltips, selects)
// needs ResizeObserver and sonner needs matchMedia.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??=
  ResizeObserverStub as unknown as typeof ResizeObserver;

if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}
