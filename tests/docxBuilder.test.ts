import { describe, expect, it } from "vitest";
import { buildManualDocxBuffer } from "../src/doc/docxBuilder.js";
import type { ManualDraft } from "../src/doc/schema.js";

describe("buildManualDocxBuffer", () => {
  it("builds a valid .docx archive with developer notes in Word comments", async () => {
    const draft: ManualDraft = {
      title: "Cara Membuat Pesanan",
      systemName: "OrderApp",
      scopeName: "Pesanan / Baru",
      targetRole: "Staf",
      language: "ms",
      purpose: "Panduan ringkas untuk merekod pesanan pelanggan baharu.",
      prerequisites: ["Sudah log masuk sebagai Staf"],
      steps: [
        {
          stepNumber: 1,
          action: "Buka menu Pesanan dan klik Tambah.",
          screenshotPlaceholder: "Halaman senarai pesanan",
          developerNotes: [],
        },
        {
          stepNumber: 2,
          action: "Isi maklumat pelanggan dan klik Simpan.",
          screenshotPlaceholder: "Borang pesanan baharu",
          developerNotes: ["HTTP 422 dipulangkan jika SKU tiada"],
        },
      ],
      expectedResult: "Pesanan baharu dipaparkan dalam senarai.",
      generalDeveloperNotes: ["Memerlukan kebenaran orders.create"],
    };

    const { buffer, droppedScreenshots, commentCount } = await buildManualDocxBuffer(draft);
    expect(droppedScreenshots).toBe(0);
    expect(commentCount).toBe(2);
    // DOCX is a ZIP file starting with PK\x03\x04
    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);
    expect(buffer[2]).toBe(0x03);
    expect(buffer[3]).toBe(0x04);
    const asLatin1 = buffer.toString("latin1");
    expect(asLatin1).toContain("word/document.xml");
    expect(asLatin1).toContain("word/comments.xml");
  });
});
