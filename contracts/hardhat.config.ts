import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";

dotenv.config();

const fujiRpcUrl =
  process.env.AVALANCHE_FUJI_RPC_URL && process.env.AVALANCHE_FUJI_RPC_URL.trim().length > 0
    ? process.env.AVALANCHE_FUJI_RPC_URL.trim()
    : "https://api.avax-test.network/ext/bc/C/rpc";

const deployerPrivateKey = process.env.DEPLOYER_PRIVATE_KEY?.trim() ?? "";

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      viaIR: true,
      evmVersion: "shanghai",
    },
  },
  networks: {
    hardhat: {
      chainId: 31337,
    },
    localhost: {
      url: "http://127.0.0.1:8545",
      chainId: 31337,
    },
    fuji: {
      url: fujiRpcUrl,
      chainId: 43113,
      accounts: deployerPrivateKey.length > 0 ? [deployerPrivateKey] : [],
    },
  },
  gasReporter: {
    enabled: process.env.REPORT_GAS === "true",
    currency: "USD",
    showMethodSig: true,
    noColors: true,
  },
  paths: {
    sources: "./contracts",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts",
  },
};

export default config;
