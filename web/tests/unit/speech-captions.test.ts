/**
 * Live captions for Speak (4 Dec 2026): confirmed words are committed once and in order, unconfirmed
 * words are never stored, spoken words are only ever added to the end of the box, the recognition
 * language follows the site language (never a translation), and the fallback never adds words twice.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { joinSpoken, pieceAfterSwitch, readResults, RECOGNITION_LANG } from "@/components/portal/speech-captions";

const results = (...rs: [string, boolean][]) => Object.assign(rs.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal })), {}) as never;

describe("reading recognition results", () => {
  it("commits final words once, in order, and shows the rest as unconfirmed", () => {
    const first = readResults(results(["they came", true], ["at night", false]), 0);
    expect(first).toEqual({ finals: ["they came"], interim: "at night", committed: 1 });
    // The same session goes on: the committed result is not committed again.
    const second = readResults(results(["they came", true], ["at night and", true], ["shouted", false]), first.committed);
    expect(second).toEqual({ finals: ["at night and"], interim: "shouted", committed: 2 });
  });

  it("waits for an earlier result to become final before committing a later one", () => {
    expect(readResults(results(["one", false], ["two", true]), 0)).toEqual({ finals: [], interim: "one", committed: 0 });
  });

  it("a new session starts counting again from zero", () => {
    expect(readResults(results(["again", true]), 0).finals).toEqual(["again"]);
  });
});

describe("adding spoken words to the box", () => {
  it("only ever appends, with one space, never changing what is there", () => {
    expect(joinSpoken("", "they came")).toBe("they came");
    expect(joinSpoken("I typed this", "they came")).toBe("I typed this they came");
    expect(joinSpoken("Line one\n", "they came")).toBe("Line one\nthey came");
    expect(joinSpoken("unchanged", "   ")).toBe("unchanged");
  });
});

describe("language and fallback", () => {
  it("recognises in the site language's Indian variant, for all five languages", () => {
    expect(RECOGNITION_LANG).toEqual({ en: "en-IN", hi: "hi-IN", mr: "mr-IN", ta: "ta-IN", bn: "bn-IN" });
  });

  it("after captions fail, a piece that began before the switch adds nothing (no words twice)", () => {
    const switched = 100_000;
    expect(pieceAfterSwitch(switched + 2_000, switched)).toBe(false); // began 3 s before the switch
    expect(pieceAfterSwitch(switched + 5_000, switched)).toBe(true);
    expect(pieceAfterSwitch(switched + 12_000, switched)).toBe(true);
  });

  it("never translates: no translation request in the captions or the voice input", () => {
    for (const f of ["components/portal/speech-captions.ts", "components/portal/voice-input.tsx"]) {
      const src = readFileSync(resolve(__dirname, "../../src", f), "utf8");
      expect(src, f).not.toMatch(/translat(e|ion)\(/i);
      expect(src, f).toMatch(/consent\.voiceAnalysis|useSpeechCaptions/);
    }
    const voice = readFileSync(resolve(__dirname, "../../src/components/portal/voice-input.tsx"), "utf8");
    expect(voice).toMatch(/if \(!p\.consent\.voiceAnalysis\)/); // captions only with the Speaking choice
  });
});
