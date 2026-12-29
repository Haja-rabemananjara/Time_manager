import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NativeNotifications } from "./NativeNotifications";
import { useNativeNotifications } from "./use-native-notifications";
import { pageModeActive } from "./use-push";

vi.mock("./use-native-notifications", () => ({
  useNativeNotifications: vi.fn(),
}));
vi.mock("./use-push", () => ({ pageModeActive: vi.fn() }));

describe("NativeNotifications", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([true, false])(
    "follows the saved page mode (%s) and draws nothing",
    (active) => {
      vi.mocked(pageModeActive).mockReturnValue(active);
      const { container } = render(<NativeNotifications />);
      expect(useNativeNotifications).toHaveBeenCalledWith(active);
      expect(container).toBeEmptyDOMElement();
    },
  );
});
