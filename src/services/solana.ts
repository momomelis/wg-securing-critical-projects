import {
  Connection,
  PublicKey,
  Transaction,
  clusterApiUrl,
} from "@solana/web3.js";
import {
  getAssociatedTokenAddress,
  createTransferInstruction,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";

// USDC mint address on Solana mainnet
const USDC_MINT = new PublicKey(
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
);

const SOLANA_RPC =
  process.env.REACT_APP_SOLANA_RPC ?? clusterApiUrl("mainnet-beta");

export const connection = new Connection(SOLANA_RPC, "confirmed");

export function isValidSolanaAddress(address: string): boolean {
  try {
    new PublicKey(address);
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns the USDC balance (in human-readable units) for a given wallet address.
 */
export async function getUsdcBalance(walletAddress: string): Promise<string> {
  const owner = new PublicKey(walletAddress);
  const ata = await getAssociatedTokenAddress(USDC_MINT, owner);

  const accountInfo = await connection.getTokenAccountBalance(ata);
  return accountInfo.value.uiAmountString ?? "0";
}

/**
 * Builds an unsigned USDC transfer transaction.
 * Amount is in whole USDC (e.g. "10.5" → 10_500_000 raw units).
 */
export async function buildUsdcTransferTx(
  senderAddress: string,
  recipientAddress: string,
  amount: string
): Promise<Transaction> {
  const sender = new PublicKey(senderAddress);
  const recipient = new PublicKey(recipientAddress);
  const rawAmount = Math.round(parseFloat(amount) * 1_000_000); // USDC has 6 decimals

  const [senderAta, recipientAta] = await Promise.all([
    getAssociatedTokenAddress(USDC_MINT, sender),
    getAssociatedTokenAddress(USDC_MINT, recipient),
  ]);

  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash();

  const tx = new Transaction({
    feePayer: sender,
    blockhash,
    lastValidBlockHeight,
  });

  tx.add(
    createTransferInstruction(
      senderAta,
      recipientAta,
      sender,
      rawAmount,
      [],
      TOKEN_PROGRAM_ID
    )
  );

  return tx;
}

/**
 * Polls until the transaction reaches "finalized" status or times out.
 * Returns the confirmed slot number.
 */
export async function pollTransactionConfirmation(
  txHash: string,
  timeoutMs = 60_000
): Promise<number> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const status = await connection.getSignatureStatus(txHash, {
      searchTransactionHistory: true,
    });

    const confirmation = status.value?.confirmationStatus;
    if (confirmation === "confirmed" || confirmation === "finalized") {
      return status.value?.slot ?? 0;
    }

    if (status.value?.err) {
      throw new Error(
        `Transaction failed on-chain: ${JSON.stringify(status.value.err)}`
      );
    }

    await delay(2_000);
  }

  throw new Error("Transaction confirmation timed out");
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
