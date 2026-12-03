/**
 * Attach in the composer (2 Dec 2026): preview only, never uploaded. The checks a picked file must
 * pass before it is even previewed (the agreed plan B limits).
 */
import { describe, expect, it } from "vitest";
import { ACCEPT, checkFiles, classify, formatSize, MAX_FILE_BYTES, MAX_FILES } from "@/components/portal/attachments";

describe("portal attachments (preview only)", () => {
  it("allows photos and PDF only, and the extension must agree with the type", () => {
    expect(classify("injury.JPG", "image/jpeg")).toEqual({ kind: "image", format: "JPG" });
    expect(classify("photo.jpeg", "image/jpeg")).toEqual({ kind: "image", format: "JPG" });
    expect(classify("scan.png", "image/png")?.kind).toBe("image");
    expect(classify("note.webp", "image/webp")?.kind).toBe("image");
    expect(classify("fir.pdf", "application/pdf")).toEqual({ kind: "document", format: "PDF" });
    expect(classify("fir.pdf", "image/png")).toBeNull(); // renamed file
    expect(classify("letter.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBeNull();
    expect(classify("notes.txt", "text/plain")).toBeNull();
    expect(classify("run.exe", "application/octet-stream")).toBeNull();
    expect(classify("pdf", "application/pdf")).toBeNull(); // no extension
    expect(ACCEPT).toContain(".pdf");
    expect(ACCEPT).not.toContain(".docx");
  });

  it("rejects files that are too large, the wrong type, or over the count, and says why", () => {
    const ok = { name: "a.png", size: 1000, type: "image/png" };
    const big = { name: "b.jpg", size: MAX_FILE_BYTES + 1, type: "image/jpeg" };
    const bad = { name: "c.docx", size: 10, type: "application/msword" };
    expect(checkFiles([ok, big, bad], 0)).toEqual({
      accepted: [0],
      rejected: [
        { name: "b.jpg", reason: "size" },
        { name: "c.docx", reason: "type" },
      ],
    });
    const many = Array.from({ length: MAX_FILES + 1 }, (_, i) => ({ ...ok, name: `p${i}.png` }));
    const r = checkFiles(many, 0);
    expect(r.accepted).toHaveLength(MAX_FILES);
    expect(r.rejected).toEqual([{ name: `p${MAX_FILES}.png`, reason: "count" }]);
    expect(checkFiles([ok], MAX_FILES).rejected[0]?.reason).toBe("count");
  });

  it("shows sizes plainly", () => {
    expect(formatSize(820 * 1024)).toBe("820 KB");
    expect(formatSize(1.4 * 1024 * 1024)).toBe("1.4 MB");
    expect(formatSize(10)).toBe("1 KB");
  });
});
