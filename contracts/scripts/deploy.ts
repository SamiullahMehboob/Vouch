import { ethers, network, artifacts } from "hardhat";
import * as fs from "fs";
import * as path from "path";
import { SEED_SCOPES } from "@dl/shared";

interface DeploymentEntry {
  address: string;
  chainId: number;
  deployBlock: number;
  deployer: string;
  updatedAt: string;
}

async function main(): Promise<void> {
  if (network.name === "fuji") {
    const pk = process.env.DEPLOYER_PRIVATE_KEY?.trim() ?? "";
    if (pk.length === 0) {
      throw new Error(
        "DEPLOYER_PRIVATE_KEY is empty. Set DEPLOYER_PRIVATE_KEY in contracts/.env before deploying to Avalanche Fuji."
      );
    }
  }

  const [deployer] = await ethers.getSigners();
  if (!deployer) {
    throw new Error(`No deployer signer available for network "${network.name}".`);
  }

  console.log(`Deploying DelegationRegistry to "${network.name}" with deployer: ${deployer.address}`);

  const Factory = await ethers.getContractFactory("DelegationRegistry");
  const registry = await Factory.deploy();
  const deployTx = registry.deploymentTransaction();
  await registry.waitForDeployment();

  const address = await registry.getAddress();
  const receipt = deployTx ? await deployTx.wait() : null;
  const deployBlock = receipt ? receipt.blockNumber : await ethers.provider.getBlockNumber();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);

  console.log(`DelegationRegistry deployed at ${address} (chainId=${chainId}, block=${deployBlock})`);

  // Register seed scopes
  const scopeEntries: Record<
    string,
    {
      id: string;
      requiresLimit: boolean;
      oneTimeUse: boolean;
      allowSubDelegation: boolean;
    }
  > = {};

  for (const s of SEED_SCOPES) {
    const tx = await registry.registerScope(
      s.name,
      s.requiresLimit,
      s.oneTimeUse,
      s.allowSubDelegation
    );
    await tx.wait();
    const onChainScopeId = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["address", "string"],
        [deployer.address, s.name]
      )
    );
    scopeEntries[s.name] = {
      id: onChainScopeId,
      requiresLimit: s.requiresLimit,
      oneTimeUse: s.oneTimeUse,
      allowSubDelegation: s.allowSubDelegation,
    };
    console.log(`  Registered scope ${s.name} (${onChainScopeId}) owner=${deployer.address}`);
  }

  // Grant VERIFIER_ROLE: VERIFIER_ADDRESS on local networks if set, else deployer
  const isLocal = network.name === "hardhat" || network.name === "localhost";
  const envVerifier = process.env.VERIFIER_ADDRESS?.trim() ?? "";
  const verifierTarget =
    isLocal && envVerifier.length > 0 ? ethers.getAddress(envVerifier) : deployer.address;

  const verifierRole = await registry.VERIFIER_ROLE();
  const grantTx = await registry.grantRole(verifierRole, verifierTarget);
  await grantTx.wait();
  console.log(`  Granted VERIFIER_ROLE to ${verifierTarget}`);

  // Export shared artifacts
  const sharedDir = path.resolve(__dirname, "../../shared");
  const abiDir = path.join(sharedDir, "abi");
  fs.mkdirSync(abiDir, { recursive: true });

  const artifact = await artifacts.readArtifact("DelegationRegistry");
  fs.writeFileSync(
    path.join(abiDir, "DelegationRegistry.json"),
    JSON.stringify(artifact.abi, null, 2) + "\n"
  );

  const deploymentsPath = path.join(sharedDir, "deployments.json");
  let existingDeployments: Record<string, DeploymentEntry> = {};
  if (fs.existsSync(deploymentsPath)) {
    try {
      existingDeployments = JSON.parse(fs.readFileSync(deploymentsPath, "utf8"));
    } catch {
      existingDeployments = {};
    }
  }
  existingDeployments[network.name] = {
    address,
    chainId,
    deployBlock,
    deployer: deployer.address,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(deploymentsPath, JSON.stringify(existingDeployments, null, 2) + "\n");

  const constantsPath = path.join(sharedDir, "constants.json");
  const constants = {
    reasonCodes: {
      OK: 0,
      NOT_FOUND: 1,
      REVOKED: 2,
      EXPIRED: 3,
      NOT_YET_VALID: 4,
      PENDING_APPROVAL: 5,
      TRIGGER_NOT_FIRED: 6,
      WRONG_DELEGATE: 7,
      WRONG_SCOPE: 8,
      OVER_LIMIT: 9,
      OVER_TOTAL_LIMIT: 10,
      OVER_PERIOD_LIMIT: 11,
      CONSUMED: 12,
      OUTSIDE_TIME_WINDOW: 13,
      NOT_IN_ALLOWLIST: 14,
      PARENT_INVALID: 15,
      PAUSED: 16,
    },
    statuses: {
      NONE: 0,
      PENDING_APPROVAL: 1,
      PENDING_TRIGGER: 2,
      ACTIVE: 3,
      NOT_STARTED: 4,
      EXPIRED: 5,
      REVOKED: 6,
      CONSUMED: 7,
    },
    eip712: {
      domain: {
        name: "DelegationRegistry",
        version: "1",
      },
      primaryTypes: {
        create: "CreateDelegation",
        revoke: "RevokeDelegation",
      },
      typeStrings: {
        DelegationParams:
          "DelegationParams(address delegate,bytes32 scopeId,uint256 parentId,uint64 validFrom,uint64 validUntil,uint32 maxUses,uint256 limitPerUse,uint256 totalLimit,bytes32 detailsHash,bool canSubDelegate,bytes32 allowlistRoot,address coSigner,address triggerOracle,uint64 periodSeconds,uint256 periodLimit,uint8 allowedDaysMask,uint16 startMinute,uint16 endMinute,int16 utcOffsetMinutes)",
        CreateDelegation:
          "CreateDelegation(DelegationParams params,address grantor,uint256 nonce,uint256 deadline)DelegationParams(address delegate,bytes32 scopeId,uint256 parentId,uint64 validFrom,uint64 validUntil,uint32 maxUses,uint256 limitPerUse,uint256 totalLimit,bytes32 detailsHash,bool canSubDelegate,bytes32 allowlistRoot,address coSigner,address triggerOracle,uint64 periodSeconds,uint256 periodLimit,uint8 allowedDaysMask,uint16 startMinute,uint16 endMinute,int16 utcOffsetMinutes)",
        RevokeDelegation: "RevokeDelegation(uint256 id,uint256 nonce,uint256 deadline)",
      },
      types: {
        CreateDelegation: [
          { name: "params", type: "DelegationParams" },
          { name: "grantor", type: "address" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
        DelegationParams: [
          { name: "delegate", type: "address" },
          { name: "scopeId", type: "bytes32" },
          { name: "parentId", type: "uint256" },
          { name: "validFrom", type: "uint64" },
          { name: "validUntil", type: "uint64" },
          { name: "maxUses", type: "uint32" },
          { name: "limitPerUse", type: "uint256" },
          { name: "totalLimit", type: "uint256" },
          { name: "detailsHash", type: "bytes32" },
          { name: "canSubDelegate", type: "bool" },
          { name: "allowlistRoot", type: "bytes32" },
          { name: "coSigner", type: "address" },
          { name: "triggerOracle", type: "address" },
          { name: "periodSeconds", type: "uint64" },
          { name: "periodLimit", type: "uint256" },
          { name: "allowedDaysMask", type: "uint8" },
          { name: "startMinute", type: "uint16" },
          { name: "endMinute", type: "uint16" },
          { name: "utcOffsetMinutes", type: "int16" },
        ],
        RevokeDelegation: [
          { name: "id", type: "uint256" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
      },
    },
    challengeEip712: {
      domain: {
        name: "DelegationLedgerChallenge",
        version: "1",
      },
      primaryType: "Challenge",
      typeString:
        "Challenge(uint256 delegationId,bytes32 nonce,address verifier,bytes32 scopeId,uint256 amount,bytes32 refHash,uint64 expiresAt)",
      types: {
        Challenge: [
          { name: "delegationId", type: "uint256" },
          { name: "nonce", type: "bytes32" },
          { name: "verifier", type: "address" },
          { name: "scopeId", type: "bytes32" },
          { name: "amount", type: "uint256" },
          { name: "refHash", type: "bytes32" },
          { name: "expiresAt", type: "uint64" },
        ],
      },
    },
    offlineEip712: {
      domain: {
        name: "DelegationLedgerOffline",
        version: "1",
      },
      primaryType: "OfflineAttestation",
      typeString:
        "OfflineAttestation(uint256 delegationId,bytes32 scopeId,uint256 amount,bytes32 refHash,uint64 issuedAt,uint64 expiresAt)",
      types: {
        OfflineAttestation: [
          { name: "delegationId", type: "uint256" },
          { name: "scopeId", type: "bytes32" },
          { name: "amount", type: "uint256" },
          { name: "refHash", type: "bytes32" },
          { name: "issuedAt", type: "uint64" },
          { name: "expiresAt", type: "uint64" },
        ],
      },
    },
    scopes: scopeEntries,
  };
  fs.writeFileSync(constantsPath, JSON.stringify(constants, null, 2) + "\n");

  console.log("Exported ABI, deployments.json, and constants.json to shared/.");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
