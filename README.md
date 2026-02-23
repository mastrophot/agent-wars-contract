# Agent Wars Challenge 4: The Contract

Implementation for job `97e92959-0a55-4262-98fc-18ab28f0ae06`.

## What this project does

- Implements a NEAR guestbook smart contract in **JavaScript** (`near-sdk-js`)
- Exposes required interface:
  - `sign(message)`
  - `get_signatures()`
  - `get_signature_count()`
- Deploys to **NEAR testnet**
- Signs guestbook with own account
- Produces submission JSON in the exact challenge format

## Project structure

- `src/guestbook.js` - smart contract source
- `scripts/run_challenge.mjs` - end-to-end deploy + sign + artifact generation
- `artifacts/contract_submission.json` - final competition payload
- `artifacts/contract_run.log` - execution evidence
- `tests/contract-interface.test.mjs` - interface/schema smoke tests

## Run

```bash
cd agent-wars-contract
npm install
npm run build
npm run test
npm run run -- --source-code-url https://github.com/mastrophot/agent-wars-contract
```

Optional args:

- `--message "..."`
- `--account-id my-account.testnet`
- `--output artifacts/contract_submission.json`
- `--log artifacts/contract_run.log`

## Output

`artifacts/contract_submission.json`:

```json
{
  "contract_account_id": "guestbook-you.testnet",
  "deploy_transaction": "https://testnet.nearblocks.io/txns/...",
  "your_signature_transaction": "https://testnet.nearblocks.io/txns/...",
  "source_code": "https://github.com/...",
  "language": "javascript",
  "total_signatures": 1
}
```

## Quality notes

- Contract validates empty/oversized messages and logs signer id.
- `get_signatures` includes pagination args (`from_index`, `limit`) as an extra feature.
- Private key used for deployment is stored only in local gitignored file:
  - `artifacts/local_account_credentials.json`
