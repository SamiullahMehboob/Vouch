"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { BrowserProvider, Contract, InterfaceAbi, Wallet } from "ethers";
import { abi as registryAbi } from "@dl/shared";
import { apiFetch, BackendConfig } from "./api";
import { API_BASE_URL, NETWORKS, TARGET_NETWORK } from "./config";

export type PersonaId = "sara" | "ali" | "clerk" | "bilal" | "drkhan";

export interface DemoPersona {
  id: PersonaId;
  name: string;
  roleLabel: string;
  address: string;
  privateKey: string;
}

export interface NotificationToast {
  id: string;
  title: string;
  messageEn: string;
  messageUr: string;
  delegationId?: number | null;
  createdAt: number;
}

const PERSONA_TEMPLATES: { id: PersonaId; name: string; roleLabel: string }[] = [
  { id: "sara", name: "Sara", roleLabel: "Grantor" },
  { id: "ali", name: "Ali", roleLabel: "Delegate" },
  { id: "clerk", name: "Clerk", roleLabel: "Verifier" },
  { id: "bilal", name: "Bilal", roleLabel: "Overseas Worker" },
  { id: "drkhan", name: "Dr. Khan", roleLabel: "Doctor / Witness" },
];

const STORAGE_KEY = "dl_demo_personas_v1";

function loadOrGeneratePersonas(): DemoPersona[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoPersona[];
      if (Array.isArray(parsed) && parsed.length === PERSONA_TEMPLATES.length) {
        return parsed;
      }
    }
  } catch {
    // regenerate
  }

  const created: DemoPersona[] = PERSONA_TEMPLATES.map((tpl) => {
    const w = Wallet.createRandom();
    return {
      id: tpl.id,
      name: tpl.name,
      roleLabel: tpl.roleLabel,
      address: w.address,
      privateKey: w.privateKey,
    };
  });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(created));
  return created;
}

interface WalletContextValue {
  mode: "none" | "metamask" | "demo";
  address: string | null;
  chainId: number | null;
  wrongNetwork: boolean;
  jwt: string | null;
  isAdmin: boolean;
  personas: DemoPersona[];
  activePersonaId: PersonaId;
  backendConfig: BackendConfig | null;
  backendError: string | null;
  toasts: NotificationToast[];
  dismissToast: (id: string) => void;
  enableDemoMode: (personaId?: PersonaId) => Promise<void>;
  switchPersona: (personaId: PersonaId) => Promise<void>;
  disableDemoMode: () => void;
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
}

const WalletContext = createContext<WalletContextValue | null>(null);

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<"none" | "metamask" | "demo">("none");
  const [metaAddress, setMetaAddress] = useState<string | null>(null);
  const [metaChainId, setMetaChainId] = useState<number | null>(null);
  const [personas, setPersonas] = useState<DemoPersona[]>([]);
  const [activePersonaId, setActivePersonaId] = useState<PersonaId>("sara");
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
    setPersonas(loadOrGeneratePersonas());
    const savedMode = localStorage.getItem("dl_wallet_mode");
    const savedPersona = localStorage.getItem("dl_demo_persona") as PersonaId | null;
    if (savedPersona && PERSONA_TEMPLATES.some((p) => p.id === savedPersona)) {
      setActivePersonaId(savedPersona);
    }
    if (savedMode === "demo") {
      setMode("demo");
    }
  }, [refreshConfig]);

  const activePersona = useMemo(
    () => personas.find((p) => p.id === activePersonaId) ?? personas[0] ?? null,
    [personas, activePersonaId]
  );

  const address =
    mode === "demo"
      ? activePersona?.address ?? null
      : mode === "metamask"
        ? metaAddress
        : null;

  const chainId = mode === "demo" ? targetChainId : metaChainId;
  const wrongNetwork =
    mode === "metamask" && metaChainId !== null && metaChainId !== targetChainId;

  const signMessageWithCurrent = useCallback(
    async (
      message: string,
      overrideMode?: "demo" | "metamask",
      overridePersona?: DemoPersona | null
    ): Promise<string> => {
      const effectiveMode = overrideMode ?? mode;
      if (effectiveMode === "demo") {
        const p = overridePersona ?? activePersona;
        if (!p) throw new Error("Demo persona not initialized");
        const w = new Wallet(p.privateKey);
        return w.signMessage(message);
      }
      const eth = (window as unknown as { ethereum?: unknown }).ethereum;
      if (!eth) throw new Error("MetaMask is not installed");
      const provider = new BrowserProvider(eth as never);
      const signer = await provider.getSigner();
      return signer.signMessage(message);
    },
    [mode, activePersona]
  );

  const authenticateAddress = useCallback(
    async (
      addr: string,
      overrideMode: "demo" | "metamask",
      overridePersona?: DemoPersona | null
    ): Promise<string | null> => {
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
        const sig = await signMessageWithCurrent(
          nonceRes.message,
          overrideMode,
          overridePersona
        );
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

  const enableDemoMode = useCallback(
    async (personaId?: PersonaId) => {
      const list = personas.length > 0 ? personas : loadOrGeneratePersonas();
      if (personas.length === 0) setPersonas(list);
      const chosenId = personaId ?? activePersonaId;
      const chosen = list.find((p) => p.id === chosenId) ?? list[0];
      setActivePersonaId(chosen.id);
      setMode("demo");
      localStorage.setItem("dl_wallet_mode", "demo");
      localStorage.setItem("dl_demo_persona", chosen.id);
      await authenticateAddress(chosen.address, "demo", chosen);
    },
    [personas, activePersonaId, authenticateAddress]
  );

  const switchPersona = useCallback(
    async (personaId: PersonaId) => {
      const list = personas.length > 0 ? personas : loadOrGeneratePersonas();
      const chosen = list.find((p) => p.id === personaId) ?? list[0];
      setActivePersonaId(chosen.id);
      setMode("demo");
      localStorage.setItem("dl_wallet_mode", "demo");
      localStorage.setItem("dl_demo_persona", chosen.id);
      await authenticateAddress(chosen.address, "demo", chosen);
    },
    [personas, authenticateAddress]
  );

  const disableDemoMode = useCallback(() => {
    setMode("none");
    setJwt(null);
    setIsAdmin(false);
    localStorage.removeItem("dl_wallet_mode");
  }, []);

  const connectMetaMask = useCallback(async () => {
    const eth = (window as unknown as {
      ethereum?: {
        request: (a: { method: string; params?: unknown[] }) => Promise<unknown>;
      };
    }).ethereum;
    if (!eth) {
      throw new Error("MetaMask not found. Enable Demo Mode or install MetaMask.");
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
    await authenticateAddress(addr, "metamask");
  }, [authenticateAddress]);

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
    return authenticateAddress(address, mode, activePersona);
  }, [address, mode, activePersona, authenticateAddress]);

  const signTypedData = useCallback(
    async (
      domain: Record<string, unknown>,
      types: Record<string, { name: string; type: string }[]>,
      message: Record<string, unknown>
    ): Promise<string> => {
      if (mode === "demo") {
        if (!activePersona) throw new Error("Demo persona not ready");
        const w = new Wallet(activePersona.privateKey);
        return w.signTypedData(domain as never, types, message);
      }
      if (mode === "metamask") {
        const eth = (window as unknown as { ethereum?: unknown }).ethereum;
        if (!eth) throw new Error("MetaMask not installed");
        const provider = new BrowserProvider(eth as never);
        const signer = await provider.getSigner();
        return signer.signTypedData(domain as never, types, message);
      }
      throw new Error("Connect a wallet or enable Demo Mode first");
    },
    [mode, activePersona]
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
      if (mode === "demo" && activePersona) {
        const { JsonRpcProvider } = await import("ethers");
        const net = targetChainId === 43113 ? NETWORKS.fuji : NETWORKS.localhost;
        const rpc = new JsonRpcProvider(net.rpcUrl, net.chainId, {
          staticNetwork: true,
        });
        const wallet = new Wallet(activePersona.privateKey, rpc);
        const bal = await rpc.getBalance(wallet.address);
        if (bal === 0n) {
          throw new Error(
            `${activePersona.name} has 0 gas for direct on-chain transactions. Fund this demo persona or use gasless relayer actions.`
          );
        }
        const contract = new Contract(
          backendConfig.address,
          registryAbi as InterfaceAbi,
          wallet
        );
        const tx = await contract[method](...args);
        const receipt = await tx.wait(1);
        return receipt.hash;
      }
      throw new Error("Connect a wallet or enable Demo Mode first");
    },
    [backendConfig, mode, activePersona, targetChainId]
  );

  // Auto-authenticate when entering demo mode on reload
  useEffect(() => {
    if (mode === "demo" && activePersona && !jwt && backendConfig) {
      void authenticateAddress(activePersona.address, "demo", activePersona);
    }
  }, [mode, activePersona, jwt, backendConfig, authenticateAddress]);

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
        personas,
        activePersonaId,
        backendConfig,
        backendError,
        toasts,
        dismissToast,
        enableDemoMode,
        switchPersona,
        disableDemoMode,
        connectMetaMask,
        switchOrAddTargetNetwork,
        signInWithWallet,
        signTypedData,
        sendContractTx,
        refreshConfig,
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
