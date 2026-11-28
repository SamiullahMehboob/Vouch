import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { PlainSummaryCard } from "../src/components/PlainSummaryCard";

describe("PlainSummaryCard", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders English summary and speaks via Web Speech API on button click", () => {
    const speakMock = vi.fn();
    const cancelMock = vi.fn();
    Object.defineProperty(window, "speechSynthesis", {
      value: { speak: speakMock, cancel: cancelMock },
      configurable: true,
    });
    (globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance =
      class {
        lang = "";
        onend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor(public text: string) {}
      };

    render(
      <PlainSummaryCard
        lang="en"
        input={{
          scopeName: "COLLECT_PARCEL",
          grantorLabel: "Sara",
          delegateLabel: "Ali",
          maxUses: 1,
          allowlistRoot: "0x" + "11".repeat(32),
          allowlistCount: 1,
        }}
      />
    );

    const txt = screen.getByTestId("plain-summary-text").textContent ?? "";
    expect(txt).toContain("Sara");
    expect(txt).toContain("Ali");
    expect(txt).toContain("COLLECT_PARCEL");
    expect(txt).toContain("one-time use");

    fireEvent.click(screen.getByRole("button", { name: /read to me/i }));
    expect(cancelMock).toHaveBeenCalled();
    expect(speakMock).toHaveBeenCalledTimes(1);
  });

  it("renders Urdu summary cleanly", () => {
    render(
      <PlainSummaryCard
        lang="ur"
        input={{
          scopeName: "COLLECT_PARCEL",
          grantorLabel: "سارہ",
          delegateLabel: "علی",
          maxUses: 1,
        }}
      />
    );
    const txt = screen.getByTestId("plain-summary-text").textContent ?? "";
    expect(txt).toContain("سارہ");
    expect(txt).toContain("علی");
    expect(txt).toContain("COLLECT_PARCEL");
  });
});
