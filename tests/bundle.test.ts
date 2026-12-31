import { describe, expect, it } from "vitest";
import { extractJsonFromText, parseManualDraftReply, slugify } from "../src/ai/bundle.js";
import { enforceScreenshotCap } from "../src/doc/schema.js";

describe("bundle parsing", () => {
  it("extracts JSON from fenced markdown reply", () => {
    const reply = "Here is the draft:\n```json\n{\"hello\":\"world\"}\n```\n";
    expect(extractJsonFromText(reply)).toEqual({ hello: "world" });
  });

  it("parses valid ManualDraft and caps screenshot placeholders at 3", () => {
    const raw = JSON.stringify({
      title: "Submit Order",
      systemName: "OrderApp",
      scopeName: "Orders / Create",
      targetRole: "Staff",
      language: "en",
      purpose: "Create a new customer order.",
      prerequisites: ["Logged in as Staff"],
      steps: [
        { stepNumber: 1, action: "Open Orders menu.", screenshotPlaceholder: "Orders menu" },
        { stepNumber: 2, action: "Click New Order.", screenshotPlaceholder: "New Order button" },
        { stepNumber: 3, action: "Fill customer details.", screenshotPlaceholder: "Order form" },
        { stepNumber: 4, action: "Click Submit.", screenshotPlaceholder: "Confirmation modal", developerNotes: ["Returns 422 if SKU missing"] },
      ],
      expectedResult: "Order appears in the Orders list.",
      generalDeveloperNotes: ["Requires orders.create permission"],
    });

    const parsed = parseManualDraftReply(raw);
    const { draft, droppedCount } = enforceScreenshotCap(parsed, 3);
    expect(droppedCount).toBe(1);
    expect(draft.steps.filter((s) => s.screenshotPlaceholder)).toHaveLength(3);
    expect(draft.steps[3].screenshotPlaceholder).toBeUndefined();
    expect(draft.steps[3].developerNotes).toEqual(["Returns 422 if SKU missing"]);
  });

  it("slugifies module and flow names safely", () => {
    expect(slugify("Orders / Create New!")).toBe("orders-create-new");
  });
});
