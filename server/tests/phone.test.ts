import { describe, expect, it } from "vitest";
import { bdPhone, PHONE_ERROR } from "../src/lib/phone";

describe("bdPhone", () => {
  it("accepts a number typed with Bangla digits and stores English digits", () => {
    expect(bdPhone.parse("০১৭১২ ৩৪৫-৬৭৮")).toBe("01712345678");
  });

  it("still rejects a Bangla-digit number that is too short", () => {
    const r = bdPhone.safeParse("০১৭১২৩৪৫");
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].message).toBe(PHONE_ERROR);
  });
});
