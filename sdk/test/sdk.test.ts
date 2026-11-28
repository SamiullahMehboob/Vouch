import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  DelegationLedgerClient,
  DelegationLedgerSdkError,
  hashRef,
  ReasonCode,
  scopeIdFromName,
} from "../src/index";

describe("@dl/sdk", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("hashes references and scope names deterministically", () => {
    expect(hashRef("TRACK-1")).toMatch(/^0x[0-9a-f]{64}$/);
    expect(scopeIdFromName("COLLECT_PARCEL")).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("runs createChallenge -> waitForProof -> verify -> recordUse", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          challengeId: "ch-1",
          nonce: "0x01",
          expiresAt: 9999999999,
          typedData: {},
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ challengeId: "ch-1", status: "RESPONDED" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          valid: true,
          reasonCode: ReasonCode.OK,
          reasonText: "OK",
          minimalDisclosure: { scopeLabel: "COLLECT_PARCEL" },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          txHash: "0xabc",
          usageRef: "0xdef",
          locationHint: null,
        }),
      });
    vi.stubGlobal("fetch", mockFetch);

    const client = new DelegationLedgerClient({ baseUrl: "http://127.0.0.1:3001" });
    const ch = await client.createChallenge({
      delegationId: 1,
      scopeId: scopeIdFromName("COLLECT_PARCEL"),
      reference: "TRACK-1",
      verifierLabel: "Desk",
    });
    const proof = await client.waitForProof(ch.challengeId, { pollIntervalMs: 5 });
    expect(proof.status).toBe("RESPONDED");
    const ver = await client.verify(ch.challengeId);
    expect(ver.valid).toBe(true);
    const use = await client.recordUse(ch.challengeId, "TRACK-1");
    expect(use.txHash).toBe("0xabc");
  });

  it("throws typed DelegationLedgerSdkError on API errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          error: { code: "CHALLENGE_EXPIRED", message: "Expired" },
        }),
      })
    );
    const client = new DelegationLedgerClient({ baseUrl: "http://127.0.0.1:3001" });
    await expect(client.verify("bad")).rejects.toBeInstanceOf(
      DelegationLedgerSdkError
    );
  });
});
