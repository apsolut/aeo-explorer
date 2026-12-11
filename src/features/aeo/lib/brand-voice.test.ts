import { describe, expect, it } from "vitest";

import { BRAND_VOICES } from "@/lib/db/schema";
import { brandVoiceCopy } from "./brand-voice";

/**
 * The same deployment serves a company tracking itself and an agency tracking a
 * client. "You" is wrong for one and cold for the other, so each voice has to
 * read correctly in every slot it lands in.
 */

describe("brandVoiceCopy", () => {
  it("gives the neutral wording by default", () => {
    expect(brandVoiceCopy("main").badge).toBe("Main");
    expect(brandVoiceCopy("main").inline).toBe("main brand");
  });

  it("uses first-person wording when the workspace owns the brand", () => {
    expect(brandVoiceCopy("you").badge).toBe("You");
    expect(brandVoiceCopy("you").filterOption).toBe("Yours only");
    expect(brandVoiceCopy("ours").inline).toBe("our brand");
  });

  it("falls back to neutral for null, undefined or an unknown value", () => {
    expect(brandVoiceCopy(null).badge).toBe("Main");
    expect(brandVoiceCopy(undefined).badge).toBe("Main");
    // A row written before the column existed, or hand-edited.
    expect(brandVoiceCopy("bogus" as never).badge).toBe("Main");
  });

  it("defines every slot for every voice — a missing one renders as undefined", () => {
    for (const voice of BRAND_VOICES) {
      const copy = brandVoiceCopy(voice);
      for (const [slot, value] of Object.entries(copy)) {
        expect(value, `${voice}.${slot}`).toBeTruthy();
        expect(typeof value, `${voice}.${slot}`).toBe("string");
      }
    }
  });

  it("reads correctly inline, which is the slot most likely to be wrong", () => {
    // These get interpolated as `17% ${inline}` — they must be lowercase and
    // form a sentence fragment, not a title-cased label.
    for (const voice of BRAND_VOICES) {
      const inline = brandVoiceCopy(voice).inline;
      expect(inline, voice).toBe(inline.toLowerCase());
    }
  });
});
