export type TargetNetwork = "localhost" | "fuji";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "") ||
  "http://127.0.0.1:3001";

export const TARGET_NETWORK: TargetNetwork =
  process.env.NEXT_PUBLIC_NETWORK?.trim() === "fuji" ? "fuji" : "localhost";

export const NETWORKS: Record<
  TargetNetwork,
  {
    chainId: number;
    chainIdHex: string;
    name: string;
    rpcUrl: string;
    explorerBaseUrl: string;
    nativeCurrency: { name: string; symbol: string; decimals: number };
  }
> = {
  localhost: {
    chainId: 31337,
    chainIdHex: "0x7a69",
    name: "Local Hardhat (31337)",
    rpcUrl: "http://127.0.0.1:8545",
    explorerBaseUrl: "http://127.0.0.1:8545",
    nativeCurrency: { name: "Hardhat ETH", symbol: "ETH", decimals: 18 },
  },
  fuji: {
    chainId: 43113,
    chainIdHex: "0xa869",
    name: "Avalanche Fuji C-Chain",
    rpcUrl: "https://api.avax-test.network/ext/bc/C/rpc",
    explorerBaseUrl: "https://testnet.snowtrace.io",
    nativeCurrency: { name: "Avalanche", symbol: "AVAX", decimals: 18 },
  },
};

export function explorerTxUrl(txHash: string, chainId?: number): string {
  const net = chainId === 43113 ? NETWORKS.fuji : NETWORKS.localhost;
  if (net.chainId === 31337) {
    return `${net.explorerBaseUrl}/tx/${txHash}`;
  }
  return `${net.explorerBaseUrl}/tx/${txHash}`;
}

export function shortAddr(addr?: string | null): string {
  if (!addr) return "—";
  if (addr.length < 12) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}
