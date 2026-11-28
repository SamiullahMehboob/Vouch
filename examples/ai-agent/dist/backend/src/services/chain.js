"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ChainService = void 0;
const ethers_1 = require("ethers");
class ChainService {
    provider;
    iface;
    readContract;
    relayerSigner;
    relayerContract;
    verifierSigner;
    verifierContract;
    oracleSigner;
    oracleContract;
    adminAddresses;
    constructor(config, logger) {
        this.provider = new ethers_1.JsonRpcProvider(config.rpcUrl, config.chainId, {
            staticNetwork: true,
            batchMaxCount: 1,
            cacheTimeout: -1,
        });
        this.iface = new ethers_1.Interface(config.abi);
        const targetAddr = config.contractAddress || ethers_1.ZeroAddress;
        this.readContract = new ethers_1.Contract(targetAddr, config.abi, this.provider);
        this.adminAddresses = new Set(config.adminAddresses.map((a) => a.toLowerCase()));
        if (!config.contractAddress) {
            logger.warn(`No contract deployment found for network "${config.networkName}". Deploy with \`npm run deploy:fuji\` or set shared/deployments.json.`);
        }
        this.relayerSigner =
            config.relayerPrivateKey && config.contractAddress
                ? new ethers_1.Wallet(config.relayerPrivateKey, this.provider)
                : null;
        this.relayerContract = this.relayerSigner
            ? new ethers_1.Contract(config.contractAddress, config.abi, this.relayerSigner)
            : null;
        this.verifierSigner =
            config.verifierPrivateKey && config.contractAddress
                ? new ethers_1.Wallet(config.verifierPrivateKey, this.provider)
                : null;
        this.verifierContract = this.verifierSigner
            ? new ethers_1.Contract(config.contractAddress, config.abi, this.verifierSigner)
            : null;
        this.oracleSigner =
            config.oraclePrivateKey && config.contractAddress
                ? new ethers_1.Wallet(config.oraclePrivateKey, this.provider)
                : null;
        this.oracleContract = this.oracleSigner
            ? new ethers_1.Contract(config.contractAddress, config.abi, this.oracleSigner)
            : null;
        if (config.readOnlyMode) {
            logger.warn("==================================================================");
            logger.warn("STARTING IN READ-ONLY MODE: fill RELAYER_PRIVATE_KEY and VERIFIER_PRIVATE_KEY in backend/.env to enable relaying and usage logging.");
            logger.warn("==================================================================");
        }
    }
    async isAdmin(address) {
        if (this.adminAddresses.has(address.toLowerCase())) {
            return true;
        }
        try {
            return Boolean(await this.readContract.hasRole(ethers_1.ZeroHash, address));
        }
        catch {
            return false;
        }
    }
    async getGuardian(grantor) {
        return (await this.readContract.guardianOf(grantor));
    }
    async getWards(guardian) {
        return (await this.readContract.wardsOf(guardian));
    }
}
exports.ChainService = ChainService;
