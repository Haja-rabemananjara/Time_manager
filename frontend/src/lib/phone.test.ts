import { describe, expect, it } from "vitest";

import { phoneSchema } from "./phone";

const accepts = (value: string) => phoneSchema.safeParse(value).success;

describe("phoneSchema", () => {
  it.each([
    "",
    "0601020304",
    " 06 01 02 03 04 ",
    "06.01-02.03-04",
    "+33 6 01 02 03 04",
    "+32 (470) 12 34 56",
  ])("accepts « %s »", (value) => expect(accepts(value)).toBe(true));

  it.each([
    "abc",
    "12",
    "601020304",
    "0001020304",
    "06010203040",
    "+33 06 01 02 03 04",
    "+1 23",
    "+",
  ])("refuses « %s »", (value) => expect(accepts(value)).toBe(false));
});
