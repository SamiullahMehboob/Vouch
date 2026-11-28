// @vitest-environment node
import { describe, it, expect } from "vitest";
import { Wallet, verifyTypedData, keccak256, toUtf8Bytes, ZeroAddress, ZeroHash } from "ethers";
import { constants as sharedConstants } from "@dl/shared";
import {
  buildCreateDelegationTypedData,
  buildRevokeDelegationTypedData,
  hashDetails,
  normalizeDelegationParams,
} from "../src/lib/eip712";

describe("EIP-712 signing helpers", () => {
  it("matches shared/constants.json and recovers CreateDelegation signer", async () => {
    const grantor = Wallet.createRandom();
    const delegate = Wallet.createRandom();
    const contractAddress = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
    const chainId = 31337;

    const detailsHash = hashDetails({ description: "Parcel #123", notes: "" });
    const params = normalizeDelegationParams({
      delegate: delegate.address,
      scopeId: keccak256(toUtf8Bytes("COLLECT_PARCEL")),
      validUntil: 2000000000,
      maxUses: 1,
      detailsHash,
      allowlistRoot: ZeroHash,
      coSigner: ZeroAddress,
      triggerOracle: ZeroAddress,
    });

    const typed = buildCreateDelegationTypedData({
      chainId,
      contractAddress,
      params,
      grantor: grantor.address,
      nonce: 0,
      deadline: 2000000500,
    });

    expect(typed.domain.name).toBe(sharedConstants.eip712.domain.name);
    expect(typed.domain.version).toBe(sharedConstants.eip712.domain.version);
    expect(typed.primaryType).toBe("CreateDelegation");

    const sig = await grantor.signTypedData(
      typed.domain,
      typed.types,
      typed.message
    );
    const recovered = verifyTypedData(
      typed.domain,
      typed.types,
      typed.message,
      sig
    );
    expect(recovered).toBe(grantor.address);
  });

  it("recovers RevokeDelegation signer", async () => {
    const grantor = Wallet.createRandom();
    const contractAddress = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
    const typed = buildRevokeDelegationTypedData({
      chainId: 31337,
      contractAddress,
      id: 42,
      nonce: 1,
      deadline: 2000000500,
    });
    const sig = await grantor.signTypedData(
      typed.domain,
      typed.types,
      typed.message
    );
    const recovered = verifyTypedData(
      typed.domain,
      typed.types,
      typed.message,
      sig
    );
    expect(recovered).toBe(grantor.address);
  });
});
