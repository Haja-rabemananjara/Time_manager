import { axe } from "vitest-axe";

// jsdom has no layout engine, so color-contrast cannot be computed here
// (contrast is checked separately). "region" is disabled because the
// landmarks (main, nav) are provided by AppLayout, not by the page itself.
const AXE_OPTIONS = {
  rules: {
    "color-contrast": { enabled: false },
    region: { enabled: false },
  },
};

// Runs axe with the project's options. Pass document.body when the
// test opens a Radix menu or dialog (they render in a portal).
export const checkA11y = (root: Element) => axe(root, AXE_OPTIONS);
