# Avalanche Fuji Deployment Runbook (Beginner Guide)

Follow these steps to deploy and run Delegation Ledger on **Avalanche Fuji C-Chain** (Chain ID `43113`). **Never use a personal wallet or real funds.**

---

## Step 1: Create a NEW MetaMask Test Wallet
1. Open MetaMask -> Account Menu -> **Add account or hardware wallet** -> **Create a new account** (name it `DL-Fuji-Test`).
2. Never reuse this wallet for mainnet or personal funds.

## Step 2: Add Avalanche Fuji C-Chain & Get Test AVAX
1. In MetaMask, add a custom network:
   - **Network Name**: `Avalanche Fuji C-Chain`
   - **RPC URL**: `https://api.avax-test.network/ext/bc/C/rpc`
   - **Chain ID**: `43113`
   - **Currency Symbol**: `AVAX`
   - **Explorer**: `https://testnet.snowtrace.io`
2. Request test AVAX from the official Avalanche Fuji faucet (`https://core.app/tools/testnet-faucet/`).
   - **Note**: Faucets have strict rate limits (usually once per 24h). Request early and fund your relayer/deployer test wallet generously (e.g., `0.5–2 AVAX`).

## Step 3: Configure `.env` Files (Never Commit These!)
1. Copy `contracts/.env.example` to `contracts/.env`:
   - `DEPLOYER_PRIVATE_KEY=<your Fuji test wallet private key>`
   - `AVALANCHE_FUJI_RPC_URL=https://api.avax-test.network/ext/bc/C/rpc`
   - `VERIFIER_ADDRESS=<your Fuji test wallet PUBLIC address>`
2. Copy `backend/.env.example` to `backend/.env`:
   - `PORT=3001`
   - `RPC_URL=https://api.avax-test.network/ext/bc/C/rpc`
   - `CHAIN_ID=43113`
   - `NETWORK_NAME=fuji`
   - `RELAYER_PRIVATE_KEY=<same Fuji test wallet private key>`
   - `VERIFIER_PRIVATE_KEY=<same Fuji test wallet private key>`
   - `ORACLE_PRIVATE_KEY=<same Fuji test wallet private key>`
   - `FRONTEND_ORIGIN=http://localhost:3000`
   - `DEMO_FUNDING=false`
3. Generate `ENCRYPTION_KEY` and `JWT_SECRET` automatically (this never touches wallet keys):
   ```bash
   npm run gen:secrets
   ```
4. Copy `frontend/.env.example` to `frontend/.env.local`:
   - `NEXT_PUBLIC_API_URL=http://127.0.0.1:3001`
   - `NEXT_PUBLIC_NETWORK=fuji`

## Step 4: Deploy & Start
```bash
npm run test:contracts
npm run deploy:fuji
npm run build:shared
```
Verify `shared/deployments.json` now contains a `"fuji"` entry, then start backend + frontend:
```bash
npm run demo:fuji
```

## Step 5 (Optional): Verify Contract Source on Explorer
Add `SNOWTRACE_API_KEY` (or Routescan API key per current Avalanche docs) and run:
```bash
npx hardhat verify --network fuji <DEPLOYED_CONTRACT_ADDRESS>
```

## Step 6: Troubleshooting
| Symptom | Cause | Fix |
|---|---|---|
| `insufficient funds for gas` | Test wallet out of AVAX | Request more test AVAX from faucet |
| `Wrong network` in UI | MetaMask on Ethereum/Localhost | Click **Switch Network** banner in navbar |
| `Nonce too low` | Rapid txs or pending tx stuck | Wait 5s and retry, or reset MetaMask activity |
| RPC timeout | Public Fuji RPC throttled | Retry or switch to another Fuji RPC URL |
| Faucet limit reached | 24h cooldown hit | Ask a teammate or use Core faucet coupon |
| `STARTING IN READ-ONLY MODE` | Empty `RELAYER_PRIVATE_KEY` / `VERIFIER_PRIVATE_KEY` | Fill `backend/.env` and restart |
| CORS error in browser | `FRONTEND_ORIGIN` mismatch | Set `FRONTEND_ORIGIN=http://localhost:3000` |
| `CHALLENGE_EXPIRED` | Delegate took > 120s to sign | Issue a fresh challenge and sign within 2 minutes |

## Safety Reminders
- **NEVER** commit `.env` or `.env.local` files.
- **NEVER** share private keys in chat, screenshots, or slides.
- **Delete** or retire the test wallet after your hackathon/event.
