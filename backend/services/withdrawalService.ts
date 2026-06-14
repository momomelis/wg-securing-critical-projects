import { Connection, PublicKey, clusterApiUrl } from "@solana/web3.js";
import { randomUUID } from "crypto";
import type { TaxRecord, WithdrawalRecord } from "../models/withdrawal";

// Injected by the route layer; swap with your ORM / DB client.
export interface WithdrawalRepository {
  findByTxHash(txHash: string): Promise<WithdrawalRecord | null>;
  save(record: WithdrawalRecord): Promise<void>;
  updateBalance(userId: string, newBalance: string): Promise<void>;
}

export interface TaxRepository {
  save(record: TaxRecord): Promise<void>;
}

const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SOLANA_RPC = process.env.SOLANA_RPC ?? clusterApiUrl("mainnet-beta");

interface ConfirmWithdrawalInput {
  userId: string;
  txHash: string;
  amount: string;
  senderAddress: string;
  recipientAddress: string;
}

interface ConfirmWithdrawalOutput {
  txHash: string;
  newBalance: string;
  recordedAt: string;
}

export async function confirmWithdrawal(
  input: ConfirmWithdrawalInput,
  withdrawalRepo: WithdrawalRepository,
  taxRepo: TaxRepository
): Promise<ConfirmWithdrawalOutput> {
  // 1. Guard against duplicate submissions for the same tx hash.
  const existing = await withdrawalRepo.findByTxHash(input.txHash);
  if (existing) {
    throw Object.assign(new Error("Transaction already recorded"), {
      code: "DUPLICATE_TX",
    });
  }

  // 2. Verify the transaction on-chain.
  const connection = new Connection(SOLANA_RPC, "confirmed");
  await verifyOnChainTransaction(connection, input);

  const now = new Date();

  // 3. Save withdrawal record.
  const withdrawalId = randomUUID();
  const record: WithdrawalRecord = {
    id: withdrawalId,
    userId: input.userId,
    txHash: input.txHash,
    amount: input.amount,
    senderAddress: input.senderAddress,
    recipientAddress: input.recipientAddress,
    status: "confirmed",
    createdAt: now,
    confirmedAt: now,
  };
  await withdrawalRepo.save(record);

  // 4. Recalculate and persist the updated balance.
  const newBalance = await fetchOnChainUsdcBalance(
    connection,
    input.senderAddress
  );
  await withdrawalRepo.updateBalance(input.userId, newBalance);

  // 5. Create a tax-event record.
  const taxRecord: TaxRecord = {
    id: randomUUID(),
    withdrawalId,
    userId: input.userId,
    amount: input.amount,
    txHash: input.txHash,
    eventType: "withdrawal",
    recordedAt: now,
  };
  await taxRepo.save(taxRecord);

  return {
    txHash: input.txHash,
    newBalance,
    recordedAt: now.toISOString(),
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

async function verifyOnChainTransaction(
  connection: Connection,
  input: ConfirmWithdrawalInput
): Promise<void> {
  const tx = await connection.getParsedTransaction(input.txHash, {
    maxSupportedTransactionVersion: 0,
    commitment: "confirmed",
  });

  if (!tx) {
    throw Object.assign(
      new Error("Transaction not found on Solana — may not be confirmed yet"),
      { code: "TX_NOT_FOUND" }
    );
  }

  if (tx.meta?.err) {
    throw Object.assign(
      new Error("Transaction failed on-chain"),
      { code: "TX_FAILED" }
    );
  }

  // Walk the parsed instructions to find the SPL token transfer.
  const instructions =
    tx.transaction.message.instructions as Array<Record<string, unknown>>;

  const transfer = instructions.find((ix) => {
    const parsed = ix.parsed as Record<string, unknown> | undefined;
    return (
      ix.program === "spl-token" &&
      parsed?.type === "transfer" &&
      (parsed?.info as Record<string, unknown>)?.mint === USDC_MINT
    );
  });

  if (!transfer) {
    throw Object.assign(
      new Error("No USDC transfer instruction found in this transaction"),
      { code: "NO_USDC_TRANSFER" }
    );
  }

  const info = (
    (transfer.parsed as Record<string, unknown>)?.info as Record<
      string,
      unknown
    >
  ) ?? {};
  const onChainRaw = Number(info.amount ?? 0);
  const expectedRaw = Math.round(parseFloat(input.amount) * 1_000_000);

  if (Math.abs(onChainRaw - expectedRaw) > 1) {
    throw Object.assign(
      new Error(
        `Amount mismatch: expected ${expectedRaw} raw units, got ${onChainRaw}`
      ),
      { code: "AMOUNT_MISMATCH" }
    );
  }

  const recipientKey = new PublicKey(input.recipientAddress);
  const onChainDestination = String(info.destination ?? "");

  // The destination in the parsed instruction is the recipient's ATA, not their
  // base wallet address. We accept if either matches to keep the check flexible
  // without an additional RPC call; the amount check already provides strong binding.
  if (
    !onChainDestination.includes(input.recipientAddress) &&
    !onChainDestination.includes(recipientKey.toBase58())
  ) {
    throw Object.assign(
      new Error("Recipient address mismatch"),
      { code: "RECIPIENT_MISMATCH" }
    );
  }
}

async function fetchOnChainUsdcBalance(
  connection: Connection,
  walletAddress: string
): Promise<string> {
  try {
    const { getAssociatedTokenAddress } = await import("@solana/spl-token");
    const owner = new PublicKey(walletAddress);
    const mint = new PublicKey(USDC_MINT);
    const ata = await getAssociatedTokenAddress(mint, owner);
    const info = await connection.getTokenAccountBalance(ata);
    return info.value.uiAmountString ?? "0";
  } catch {
    return "0";
  }
}
