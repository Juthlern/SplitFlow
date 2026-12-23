import { describe, expect, it } from "vitest";
import { expenseEditAccess } from "./expense-access";

const expense = { id: "expense", created_by: "author" };
describe("group member expense edit access", () => {
  it("allows only the expense creator to edit", () => {
    expect(expenseEditAccess([expense], "expense", "author")).toEqual({ kind: "allowed", expense });
  });
  it("distinguishes a visible expense by another creator without returning it", () => {
    expect(expenseEditAccess([expense], "expense", "owner")).toEqual({ kind: "forbidden" });
  });
  it("does not distinguish a missing expense from one outside the visible ledger", () => {
    expect(expenseEditAccess([expense], "outside", "author")).toEqual({ kind: "missing" });
    expect(expenseEditAccess([], "expense", "author")).toEqual({ kind: "missing" });
  });
});
