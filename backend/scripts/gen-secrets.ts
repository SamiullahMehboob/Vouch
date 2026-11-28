import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";

function main(): void {
  const backendDir = path.resolve(__dirname, "..");
  const envPath = path.join(backendDir, ".env");
  const examplePath = path.join(backendDir, ".env.example");

  let content = "";
  if (fs.existsSync(envPath)) {
    content = fs.readFileSync(envPath, "utf8");
  } else if (fs.existsSync(examplePath)) {
    content = fs.readFileSync(examplePath, "utf8");
  } else {
    content = [
      "PORT=",
      "RPC_URL=",
      "CHAIN_ID=",
      "NETWORK_NAME=",
      "RELAYER_PRIVATE_KEY=",
      "VERIFIER_PRIVATE_KEY=",
      "ORACLE_PRIVATE_KEY=",
      "ENCRYPTION_KEY=",
      "JWT_SECRET=",
      "FRONTEND_ORIGIN=",
      "DEMO_FUNDING=",
      "DEMO_FUND_AMOUNT=",
      "",
    ].join("\n");
  }

  const encryptionKey = crypto.randomBytes(32).toString("hex");
  const jwtSecret = crypto.randomBytes(32).toString("hex");

  const lines = content.split(/\r?\n/);
  let setEnc = false;
  let setJwt = false;

  const updated = lines.map((line) => {
    if (line.startsWith("ENCRYPTION_KEY=")) {
      setEnc = true;
      return `ENCRYPTION_KEY=${encryptionKey}`;
    }
    if (line.startsWith("JWT_SECRET=")) {
      setJwt = true;
      return `JWT_SECRET=${jwtSecret}`;
    }
    return line;
  });

  if (!setEnc) updated.push(`ENCRYPTION_KEY=${encryptionKey}`);
  if (!setJwt) updated.push(`JWT_SECRET=${jwtSecret}`);

  const finalContent = updated.join("\n").replace(/\n+$/, "\n");
  fs.writeFileSync(envPath, finalContent, { mode: 0o600 });

  console.log(
    "Generated ENCRYPTION_KEY and JWT_SECRET into backend/.env. Wallet private keys were left untouched/empty."
  );
}

main();
