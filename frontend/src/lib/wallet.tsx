"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { BrowserProvider, Contract, InterfaceAbi } from "ethers";
import { abi as registryAbi } from "@dl/shared";
import { apiFetch, BackendConfig } from "./api";
import { API_BASE_URL, NETWORKS, TARGET_NETWORK } from "./config";

export interface NotificationToast {
  id: string;
  title: string;
  messageEn: string;
  messageUr: string;
  delegationId?: number | null;
  createdAt: number;
}

interface WalletContextValue {
  mode: "none" | "metamask";
  address: string | null;
  chainId: number | null;
  wrongNetwork: boolean;
  jwt: string | null;
  isAdmin: boolean;
  backendConfig: BackendConfig | null;
  backendError: string | null;
  toasts: NotificationToast[];
  dismissToast: (id: string) => void;
  connectMetaMask: () => Promise<void>;
  switchOrAddTargetNetwork: () => Promise<void>;
  signInWithWallet: () => Promise<string | null>;
  signTypedData: (
    domain: Record<string, unknown>,
    types: Record<string, { name: string; type: string }[]>,
    message: Record<string, unknown>
  ) => Promise<string>;
  sendContractTx: (method: string, args: unknown[]) => Promise<string>;
  refreshConfig: () => Promise<void>;
  disconnect: () => void;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<"none" | "metamask">("none");
  const [metaAddress, setMetaAddress] = useState<string | null>(null);
  const [metaChainId, setMetaChainId] = useState<number | null>(null);
  const [jwt, setJwt] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [backendConfig, setBackendConfig] = useState<BackendConfig | null>(null);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<NotificationToast[]>([]);
  const authInFlightRef = useRef<string | null>(null);

  const targetChainId = backendConfig?.chainId ?? NETWORKS[TARGET_NETWORK].chainId;

  const refreshConfig = useCallback(async () => {
    try {
      const cfg = await apiFetch<BackendConfig>("/api/config");
      setBackendConfig(cfg);
      setBackendError(null);
    } catch (err) {
      setBackendError(
        err instanceof Error ? err.message : "Backend API unreachable"
      );
    }
  }, []);

  useEffect(() => {
    void refreshConfig();
    const savedMode = localStorage.getItem("dl_wallet_mode");
    if (savedMode === "metamask") {
      setMode("metamask");
      // Could attempt to reconnect automatically if needed
    }
  }, [refreshConfig]);

  const address = mode === "metamask" ? metaAddress : null;
  const chainId = metaChainId;
  const wrongNetwork =
    mode === "metamask" && metaChainId !== null && metaChainId !== targetChainId;

  const signMessageWithCurrent = useCallback(
    async (message: string): Promise<string> => {
      const eth = (window as unknown as { ethereum?: unknown }).ethereum;
      if (!eth) throw new Error("MetaMask is not installed");
      const provider = new BrowserProvider(eth as never);
      const signer = await provider.getSigner();
      return signer.signMessage(message);
    },
    []
  );

  const authenticateAddress = useCallback(
    async (addr: string): Promise<string | null> => {
      const key = addr.toLowerCase();
      if (authInFlightRef.current === key) {
        return null;
      }
      authInFlightRef.current = key;
      try {
        const nonceRes = await apiFetch<{ message: string }>("/api/auth/nonce", {
          method: "POST",
          body: { address: addr },
        });
        const sig = await signMessageWithCurrent(nonceRes.message);
        const loginRes = await apiFetch<{ token: string; isAdmin: boolean }>(
          "/api/auth/login",
          {
            method: "POST",
            body: { address: addr, signature: sig },
          }
        );
        setJwt(loginRes.token);
        setIsAdmin(Boolean(loginRes.isAdmin));
        return loginRes.token;
      } catch {
        setJwt(null);
        setIsAdmin(false);
        return null;
      } finally {
        if (authInFlightRef.current === key) {
          authInFlightRef.current = null;
        }
      }
    },
    [signMessageWithCurrent]
  );

  const connectMetaMask = useCallback(async () => {
    const eth = (window as unknown as {
      ethereum?: {
        request: (a: { method: string; params?: unknown[] }) => Promise<unknown>;
      };
    }).ethereum;
    if (!eth) {
      throw new Error("MetaMask not found. Please install MetaMask.");
    }
    const provider = new BrowserProvider(eth as never);
    const accounts = (await eth.request({
      method: "eth_requestAccounts",
    })) as string[];
    const net = await provider.getNetwork();
    const addr = accounts[0];
    setMetaAddress(addr);
    setMetaChainId(Number(net.chainId));
    setMode("metamask");
    localStorage.setItem("dl_wallet_mode", "metamask");
    await authenticateAddress(addr);
  }, [authenticateAddress]);

  const disconnect = useCallback(() => {
    setMode("none");
    setMetaAddress(null);
    setMetaChainId(null);
    setJwt(null);
    setIsAdmin(false);
    localStorage.removeItem("dl_wallet_mode");
  }, []);

  const switchOrAddTargetNetwork = useCallback(async () => {
    const eth = (window as unknown as {
      ethereum?: {
        request: (a: { method: string; params?: unknown[] }) => Promise<unknown>;
      };
    }).ethereum;
    if (!eth) return;
    const net = targetChainId === 43113 ? NETWORKS.fuji : NETWORKS.localhost;
    try {
      await eth.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: net.chainIdHex }],
      });
    } catch {
      await eth.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: net.chainIdHex,
            chainName: net.name,
            rpcUrls: [net.rpcUrl],
            nativeCurrency: net.nativeCurrency,
            blockExplorerUrls: [net.explorerBaseUrl],
          },
        ],
      });
    }
    const provider = new BrowserProvider(eth as never);
    const network = await provider.getNetwork();
    setMetaChainId(Number(network.chainId));
  }, [targetChainId]);

  const signInWithWallet = useCallback(async () => {
    if (!address || mode === "none") return null;
    return authenticateAddress(address);
  }, [address, mode, authenticateAddress]);

  const signTypedData = useCallback(
    async (
      domain: Record<string, unknown>,
      types: Record<string, { name: string; type: string }[]>,
      message: Record<string, unknown>
    ): Promise<string> => {
      if (mode === "metamask") {
        const eth = (window as unknown as { ethereum?: unknown }).ethereum;
        if (!eth) throw new Error("MetaMask not installed");
        const provider = new BrowserProvider(eth as never);
        const signer = await provider.getSigner();
        return signer.signTypedData(domain as never, types, message);
      }
      throw new Error("Connect a wallet first");
    },
    [mode]
  );

  const sendContractTx = useCallback(
    async (method: string, args: unknown[]): Promise<string> => {
      if (!backendConfig?.address) {
        throw new Error("Contract address not loaded from backend config");
      }
      if (mode === "metamask") {
        const eth = (window as unknown as { ethereum?: unknown }).ethereum;
        if (!eth) throw new Error("MetaMask not installed");
        const provider = new BrowserProvider(eth as never);
        const signer = await provider.getSigner();
        const contract = new Contract(
          backendConfig.address,
          registryAbi as InterfaceAbi,
          signer
        );
        const tx = await contract[method](...args);
        const receipt = await tx.wait(1);
        return receipt.hash;
      }
      throw new Error("Connect a wallet first");
    },
    [backendConfig, mode]
  );

  // Listen for live SSE notifications when JWT is present
  useEffect(() => {
    if (!jwt) return;
    const ctrl = new AbortController();
    let active = true;

    async function listenSse() {
      try {
        const res = await fetch(`${API_BASE_URL}/api/events`, {
          headers: { Authorization: `Bearer ${jwt}` },
          signal: ctrl.signal,
        });
        if (!res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (active) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop() ?? "";
          for (const chunk of parts) {
            const lines = chunk.split("\n");
            const eventLine = lines.find((l) => l.startsWith("event:"));
            const dataLine = lines.find((l) => l.startsWith("data:"));
            if (eventLine?.includes("notification") && dataLine) {
              try {
                const payload = JSON.parse(dataLine.slice(5).trim()) as {
                  id?: number;
                  titleEn: string;
                  messageEn: string;
                  messageUr: string;
                  delegationId?: number | null;
                  createdAt: number;
                };
                const toast: NotificationToast = {
                  id: `${payload.id ?? Date.now()}-${Math.random()}`,
                  title: payload.titleEn,
                  messageEn: payload.messageEn,
                  messageUr: payload.messageUr,
                  delegationId: payload.delegationId,
                  createdAt: payload.createdAt,
                };
                setToasts((prev) => [toast, ...prev].slice(0, 5));
              } catch {
                // ignore malformed SSE chunk
              }
            }
          }
        }
      } catch {
        // stream aborted or disconnected
      }
    }

    void listenSse();
    return () => {
      active = false;
      ctrl.abort();
    };
  }, [jwt]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <WalletContext.Provider
      value={{
        mode,
        address,
        chainId,
        wrongNetwork,
        jwt,
        isAdmin,
        backendConfig,
        backendError,
        toasts,
        dismissToast,
        connectMetaMask,
        switchOrAddTargetNetwork,
        signInWithWallet,
        signTypedData,
        sendContractTx,
        refreshConfig,
        disconnect,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used within WalletProvider");
  return ctx;
}
