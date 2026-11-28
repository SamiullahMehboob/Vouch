import { Contract, Interface, JsonRpcProvider, Wallet, ZeroAddress, ZeroHash } from "ethers";
import { AppConfig } from "../config";
import { Logger } from "pino";

export class ChainService {
  public readonly provider: JsonRpcProvider;
  public readonly iface: Interface;
  public readonly readContract: Contract;
  public readonly relayerSigner: Wallet | null;
  public readonly relayerContract: Contract | null;
  public readonly verifierSigner: Wallet | null;
  public readonly verifierContract: Contract | null;
  public readonly oracleSigner: Wallet | null;
  public readonly oracleContract: Contract | null;
  private readonly adminAddresses: Set<string>;

  constructor(config: AppConfig, logger: Logger) {
    this.provider = new JsonRpcProvider(config.rpcUrl, config.chainId, {
      staticNetwork: true,
      batchMaxCount: 1,
      cacheTimeout: -1,
    });
    this.iface = new Interface(config.abi);
    const targetAddr = config.contractAddress || ZeroAddress;
    this.readContract = new Contract(targetAddr, config.abi, this.provider);
    this.adminAddresses = new Set(config.adminAddresses.map((a) => a.toLowerCase()));

    if (!config.contractAddress) {
      logger.warn(
        `No contract deployment found for network "${config.networkName}". Deploy with \`npm run deploy:fuji\` or set shared/deployments.json.`
      );
    }

    this.relayerSigner =
      config.relayerPrivateKey && config.contractAddress
        ? new Wallet(config.relayerPrivateKey, this.provider)
        : null;
    this.relayerContract = this.relayerSigner
      ? new Contract(config.contractAddress, config.abi, this.relayerSigner)
      : null;

    this.verifierSigner =
      config.verifierPrivateKey && config.contractAddress
        ? new Wallet(config.verifierPrivateKey, this.provider)
        : null;
    this.verifierContract = this.verifierSigner
      ? new Contract(config.contractAddress, config.abi, this.verifierSigner)
      : null;

    this.oracleSigner =
      config.oraclePrivateKey && config.contractAddress
        ? new Wallet(config.oraclePrivateKey, this.provider)
        : null;
    this.oracleContract = this.oracleSigner
      ? new Contract(config.contractAddress, config.abi, this.oracleSigner)
      : null;

    if (config.readOnlyMode) {
      logger.warn(
        "=================================================================="
      );
      logger.warn(
        "STARTING IN READ-ONLY MODE: fill RELAYER_PRIVATE_KEY and VERIFIER_PRIVATE_KEY in backend/.env to enable relaying and usage logging."
      );
      logger.warn(
        "=================================================================="
      );
    }
  }

  public async isAdmin(address: string): Promise<boolean> {
    if (this.adminAddresses.has(address.toLowerCase())) {
      return true;
    }
    try {
      return Boolean(await this.readContract.hasRole(ZeroHash, address));
    } catch {
      return false;
    }
  }

  public async getGuardian(grantor: string): Promise<string> {
    return (await this.readContract.guardianOf(grantor)) as string;
  }

  public async getWards(guardian: string): Promise<string[]> {
    return (await this.readContract.wardsOf(guardian)) as string[];
  }
}
