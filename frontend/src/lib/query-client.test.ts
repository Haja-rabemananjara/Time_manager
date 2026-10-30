import { describe, expect, it } from "vitest";

import { queryClient } from "./query-client";

describe("queryClient", () => {
  it("retries once and does not reload when the window gets the focus", () => {
    expect(queryClient.getDefaultOptions().queries).toMatchObject({
      retry: 1,
      refetchOnWindowFocus: false,
    });
  });
});
