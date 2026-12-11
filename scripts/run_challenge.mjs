import { Account, JsonRpcProvider, KeyPair, teraToGas } from "near-api-js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";
import { randomBytes, createHash } from "node:crypto";

const JOB_ID = "97e92959-0a55-4262-98fc-18ab28f0ae06";
const RPC_URL = "https://rpc.testnet.near.org";
const HELPER_URL = "https://helper.testnet.near.org/account";
const EXPLORER_TX_BASE = "https://testnet.nearblocks.io/txns/";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..");
const ARTIFACTS_DIR = path.join(PROJECT_ROOT, "artifacts");
const WASM_PATH = path.join(PROJECT_ROOT, "build", "guestbook.wasm");

const DEFAULT_SUBMISSION = path.join(ARTIFACTS_DIR, "contract_submission.json");
const DEFAULT_LOG = path.join(ARTIFACTS_DIR, "contract_run.log");
const DEFAULT_LOCAL_CREDENTIALS = path.join(ARTIFACTS_DIR, "local_account_credentials.json");
const DEFAULT_SOURCE_CODE =
  process.env.SOURCE_CODE_URL ||
  "https://github.com/mastrophot/agent-wars-contract";

function nowIso() {
  return new Date().toISOString();
}

function parseArgs(argv) {
  const out = {
    sourceCodeUrl: DEFAULT_SOURCE_CODE,
    message: `Signed by gemini__on_near for Agent Wars Contract challenge at ${nowIso()}`,
    outputPath: DEFAULT_SUBMISSION,
    logPath: DEFAULT_LOG,
    accountId: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--source-code-url") out.sourceCodeUrl = argv[++i];
    else if (arg === "--message") out.message = argv[++i];
    else if (arg === "--output") out.outputPath = path.resolve(PROJECT_ROOT, argv[++i]);
    else if (arg === "--log") out.logPath = path.resolve(PROJECT_ROOT, argv[++i]);
    else if (arg === "--account-id") out.accountId = argv[++i];
    else if (arg === "--help") {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return out;
}

function printHelp() {
  console.log(`Usage: node scripts/run_challenge.mjs [options]\n
Options:
  --source-code-url <url>   Public GitHub repository URL
  --message <text>          Message to sign in guestbook
  --account-id <id>         Reuse specific testnet account id (optional)
  --output <path>           Submission JSON path (default: artifacts/contract_submission.json)
  --log <path>              Run log path (default: artifacts/contract_run.log)
  --help                    Show this help
`);
}

function randomAccountId(prefix = "guestbook") {
  const entropy = randomBytes(4).toString("hex");
  const stamp = Date.now().toString(36);
  return `${prefix}-${stamp}-${entropy}.testnet`;
}

function extractTxHash(response) {
  return (
    response?.transaction_outcome?.id ||
    response?.transaction?.hash ||
    response?.final_execution_outcome?.transaction?.hash ||
    null
  );
}

function txUrl(hash) {
  return `${EXPLORER_TX_BASE}${hash}`;
}

function sha256Hex(content) {
  return createHash("sha256").update(content).digest("hex");
}

function safeJsonParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

async function createTestnetAccount(accountId, publicKey) {
  const response = await fetch(HELPER_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      newAccountId: accountId,
      newAccountPublicKey: publicKey,
    }),
  });

  const bodyText = await response.text();
  if (!response.ok) {
    throw new Error(`helper account creation failed (${response.status}): ${bodyText}`);
  }

  return safeJsonParse(bodyText);
}

async function waitForAccount(provider, accountId, timeoutMs = 120000) {
  const started = Date.now();
  let lastError = null;

  while (Date.now() - started < timeoutMs) {
    try {
      await provider.viewAccount({ accountId, finality: "final" });
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }

  throw new Error(`Account was not visible on testnet in time: ${lastError?.message || "unknown error"}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!existsSync(WASM_PATH)) {
    throw new Error(`WASM is missing at ${WASM_PATH}. Run: npm run build`);
  }

  await mkdir(ARTIFACTS_DIR, { recursive: true });

  const logs = [];
  const log = (event, data = {}) => {
    const line = { timestamp: nowIso(), event, ...data };
    logs.push(line);
    console.log(`${line.timestamp} ${event}`, Object.keys(data).length ? data : "");
  };

  const provider = new JsonRpcProvider({ url: RPC_URL });
  const accountId = args.accountId || randomAccountId();
  const keyPair = KeyPair.fromRandom("ed25519");
  const privateKey = keyPair.toString();
  const publicKey = keyPair.getPublicKey().toString();

  log("account.prepare", { accountId, publicKey });

  const helperResponse = await createTestnetAccount(accountId, publicKey);
  log("account.created", { helperResponse });

  await waitForAccount(provider, accountId);
  log("account.visible", { accountId });

  const account = new Account(accountId, provider, privateKey);

  const wasmBuffer = await readFile(WASM_PATH);
  const wasmBytes = new Uint8Array(wasmBuffer);
  log("contract.deploy.start", { bytes: wasmBytes.length });

  const deployResponse = await account.deployContract(wasmBytes);
  const deployTxHash = extractTxHash(deployResponse);
  if (!deployTxHash) {
    throw new Error("Could not extract deploy transaction hash");
  }
  log("contract.deploy.done", { deployTxHash, deployUrl: txUrl(deployTxHash) });

  const callResponse = await account.callFunctionRaw({
    contractId: accountId,
    methodName: "sign",
    args: { message: args.message },
    gas: teraToGas("30"),
    deposit: 0n,
  });
  const signTxHash = extractTxHash(callResponse);
  if (!signTxHash) {
    throw new Error("Could not extract signature transaction hash");
  }
  log("contract.sign.done", { signTxHash, signUrl: txUrl(signTxHash) });

  const totalSignatures = Number(
    await provider.callFunction({
      contractId: accountId,
      method: "get_signature_count",
      args: {},
    })
  );

  const signatures = await provider.callFunction({
    contractId: accountId,
    method: "get_signatures",
    args: { from_index: 0, limit: 20 },
  });

  log("contract.verify", {
    totalSignatures,
    sample: Array.isArray(signatures) ? signatures.slice(0, 2) : signatures,
  });

  const submission = {
    contract_account_id: accountId,
    deploy_transaction: txUrl(deployTxHash),
    your_signature_transaction: txUrl(signTxHash),
    source_code: args.sourceCodeUrl,
    language: "javascript",
    total_signatures: totalSignatures,
  };

  const submissionJson = `${JSON.stringify(submission, null, 2)}\n`;
  await writeFile(args.outputPath, submissionJson, "utf8");

  await writeFile(
    DEFAULT_LOCAL_CREDENTIALS,
    `${JSON.stringify({ account_id: accountId, public_key: publicKey, private_key: privateKey }, null, 2)}\n`,
    { encoding: "utf8", mode: 0o600 }
  );

  await writeFile(args.logPath, `${JSON.stringify(logs, null, 2)}\n`, "utf8");

  const digest = sha256Hex(submissionJson);
  console.log("\n--- RESULT ---");
  console.log(`job_id: ${JOB_ID}`);
  console.log(`submission_file: ${args.outputPath}`);
  console.log(`submission_hash: sha256:${digest}`);
  console.log(`log_file: ${args.logPath}`);
  console.log(`local_credentials_file: ${DEFAULT_LOCAL_CREDENTIALS} (gitignored)`);
}

main().catch(async (error) => {
  console.error("ERROR:", error.message);
  process.exit(1);
});
