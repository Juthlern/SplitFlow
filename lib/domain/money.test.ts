import { expect, it } from "vitest";
import { editRubles, money, parseRubles } from "./money";

it.each([["1,01", 101], ["1.9", 190], [" 0,01 ", 1], ["90071992547409,91", Number.MAX_SAFE_INTEGER]])(
  "parses %s exactly in kopecks", (value, expected) => expect(parseRubles(value)).toBe(expected),
);
it.each(["", "0", "-1", "1.005", "1e2", "90071992547409,92"])(
  "rejects %s", (value) => expect(parseRubles(value)).toBeNull(),
);
it("formats large amounts and fractional negatives without converting to floating-point rubles", () => {
  expect(editRubles(Number.MAX_SAFE_INTEGER)).toBe("90071992547409,91");
  expect(money(-1)).toBe("−0,01 ₽");
  expect(money(9007199254740993n).endsWith(",93 ₽")).toBe(true);
});
