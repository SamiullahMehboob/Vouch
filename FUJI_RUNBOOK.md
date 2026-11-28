# Fuji Runbook

## Deployment to Fuji
1. Ensure your `.env` in the \`contracts\` folder has `DEPLOYER_PRIVATE_KEY` and `AVALANCHE_FUJI_RPC_URL` populated.
2. Run \`npx hardhat run scripts/deploy.ts --network fuji\`
3. Copy the contract address to the backend \`.env\` as well as the \`NEXT_PUBLIC_CONTRACT_ADDRESS\` (if used).

## Operating
- Ensure the backend relayer wallet is funded with a small amount of Fuji AVAX for gasless relayer execution.
- Verifier wallets do not need AVAX (gasless reads and EIP-712 challenge verifications).
