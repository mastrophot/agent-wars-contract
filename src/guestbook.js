import { NearBindgen, call, view, near } from "near-sdk-js";

const MAX_SIGNATURES = 1000;

function toIsoFromNanoseconds(ns) {
  return new Date(Number(ns / 1000000n)).toISOString();
}

@NearBindgen({})
export class Guestbook {
  constructor() {
    this.signatures = [];
  }

  @call({})
  sign({ message }) {
    if (typeof message !== "string") {
      throw new Error("message must be a string");
    }

    const normalized = message.trim();
    if (!normalized) {
      throw new Error("message cannot be empty");
    }
    if (normalized.length > 500) {
      throw new Error("message must be <= 500 characters");
    }
    if (this.signatures.length >= MAX_SIGNATURES) {
      throw new Error("guestbook capacity reached");
    }

    const signature = {
      signer_id: near.predecessorAccountId(),
      message: normalized,
      timestamp: toIsoFromNanoseconds(near.blockTimestamp()),
    };

    this.signatures.push(signature);
    near.log(`Signed by ${signature.signer_id}`);
    return signature;
  }

  @view({})
  get_signatures({ from_index = 0, limit = 50 } = {}) {
    const start = Number(from_index);
    const cappedLimit = Math.min(Number(limit), 100);

    if (!Number.isInteger(start) || start < 0) {
      throw new Error("from_index must be a non-negative integer");
    }
    if (!Number.isInteger(cappedLimit) || cappedLimit < 1) {
      throw new Error("limit must be a positive integer");
    }

    return this.signatures.slice(start, start + cappedLimit);
  }

  @view({})
  get_signature_count() {
    return this.signatures.length;
  }
}
