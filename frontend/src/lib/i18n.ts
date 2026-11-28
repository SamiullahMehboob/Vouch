export type Lang = "en";

export const STATUS_LABELS: Record<
  number,
  { en: string; tone: "emerald" | "amber" | "crimson" | "slate" | "sky" }
> = {
  0: { en: "None", tone: "slate" },
  1: { en: "Pending Approval", tone: "amber" },
  2: { en: "Pending Trigger", tone: "amber" },
  3: { en: "Active", tone: "emerald" },
  4: { en: "Not Started", tone: "sky" },
  5: { en: "Expired", tone: "slate" },
  6: { en: "Revoked", tone: "crimson" },
  7: { en: "Consumed", tone: "slate" },
};

export const REASON_EXPLANATIONS: Record<
  number,
  { code: string; en: string; }
> = {
  0: {
    code: "OK",
    en: "All rules, limits, and time windows passed.",
    },
  1: {
    code: "NOT_FOUND",
    en: "No delegation exists with this ID.",
    },
  2: {
    code: "REVOKED",
    en: "This delegation was revoked by the grantor or their guardian.",
    },
  3: {
    code: "EXPIRED",
    en: "The delegation's validity end time has passed.",
    },
  4: {
    code: "NOT_YET_VALID",
    en: "This delegation has not reached its start time yet.",
    },
  5: {
    code: "PENDING_APPROVAL",
    en: "A required co-signer has not approved this delegation yet.",
    },
  6: {
    code: "TRIGGER_NOT_FIRED",
    en: "The required conditional oracle trigger has not fired yet.",
    },
  7: {
    code: "WRONG_DELEGATE",
    en: "The presented wallet is not the authorized delegate.",
    },
  8: {
    code: "WRONG_SCOPE",
    en: "This delegation does not grant permission for the requested action.",
    },
  9: {
    code: "OVER_LIMIT",
    en: "Requested amount exceeds the per-use limit.",
    },
  10: {
    code: "OVER_TOTAL_LIMIT",
    en: "Requested amount exceeds the remaining lifetime total limit.",
    },
  11: {
    code: "OVER_PERIOD_LIMIT",
    en: "Requested amount exceeds the rolling period budget.",
    },
  12: {
    code: "CONSUMED",
    en: "Maximum uses or total budget has already been exhausted.",
    },
  13: {
    code: "OUTSIDE_TIME_WINDOW",
    en: "Current day or hour is outside the allowed schedule.",
    },
  14: {
    code: "NOT_IN_ALLOWLIST",
    en: "The reference ID is not in the delegation's approved Merkle allowlist.",
    },
  15: {
    code: "PARENT_INVALID",
    en: "A parent delegation in the chain is revoked, expired, or out of budget.",
    },
  16: {
    code: "PAUSED",
    en: "The registry contract is temporarily paused by an administrator.",
    },
};

export const UI_TEXT = {
  en: {
    brand: "Vouch",
    tagline: "Revocable, scoped, auditable authority",
    navHome: "Overview",
    navGrantor: "Grantor",
    navDelegate: "Delegate",
    navVerifier: "Verifier Kiosk",
    navAdmin: "Admin",
    demoMode: "Demo Mode",
    demoBanner: "TEST WALLET — demo only, no real value",
    connectMetaMask: "Connect MetaMask",
    signIn: "Sign In",
    signedIn: "Signed In",
    wrongNetwork: "Wrong network",
    switchNetwork: "Switch Network",
    readToMe: "Read to me",
    stopReading: "Stop reading",
    heroTitle: "Delegate exact authority. Revoke in one tap.",
    heroSubtitle:
      "Replace risky shared passwords and static PDFs with cryptographic permissions—who may act on your behalf, for what, up to what limit, and until when.",
    startGrantor: "Create a Delegation",
    openKiosk: "Open Verifier Kiosk",
    howItWorksTitle: "How Vouch Works",
    step1Title: "1. Scope & Summarize",
    step1Desc: "Pick an industry template, set numeric limits, time windows, or reference allowlists, and hear a plain-language summary before signing.",
    step2Title: "2. Sign Once, Gasless",
    step2Desc: "Sign an EIP-712 permit with your wallet. Personal details stay encrypted off-chain; only rules and hashes live on-chain.",
    step3Title: "3. Live Challenge & Instant Revoke",
    step3Desc: "Verifiers issue a 2-minute live challenge QR to defeat screenshot replay. Parents or guardians can revoke authority in a single click.",
    chainSplitTitle: "Where Blockchain Is Used (and Where It Isn't)",
    onChainLabel: "On-Chain (Avalanche Fuji / Hardhat)",
    offChainLabel: "Off-Chain Encrypted Vault",
    templatesTitle: "Start from an Industry Template",
    useTemplate: "Use template",
    allowed: "ALLOWED",
    notAllowed: "NOT ALLOWED",
    logThisUse: "Log this use",
    revokeNow: "Revoke Now",
    confirmRevoke: "Confirm Revocation",
    cancel: "Cancel",
    exportJson: "Export JSON",
    exportPdf: "Export PDF",
    viewGraph: "Chain Graph",
    viewHistory: "Event History",
    noItems: "Nothing here yet",
  },
} as const;
