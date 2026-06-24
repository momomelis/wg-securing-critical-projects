import { useCallback, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import {
  buildUsdcTransferTx,
  isValidSolanaAddress,
  pollTransactionConfirmation,
} from "../services/solana";
import { confirmWithdrawal } from "../api/withdrawalApi";
import type {
  WithdrawalError,
  WithdrawalResult,
  WithdrawalStep,
} from "../types/withdrawal";

interface UseWithdrawalReturn {
  step: WithdrawalStep;
  error: WithdrawalError | null;
  result: WithdrawalResult | null;
  execute: (amount: string, recipientAddress: string) => Promise<void>;
  reset: () => void;
}

export function useWithdrawal(): UseWithdrawalReturn {
  const { publicKey, signTransaction } = useWallet();
  const [step, setStep] = useState<WithdrawalStep>("idle");
  const [error, setError] = useState<WithdrawalError | null>(null);
  const [result, setResult] = useState<WithdrawalResult | null>(null);

  const reset = useCallback(() => {
    setStep("idle");
    setError(null);
    setResult(null);
  }, []);

  const execute = useCallback(
    async (amount: string, recipientAddress: string) => {
      if (!publicKey || !signTransaction) {
        setError({ step: "idle", message: "Wallet not connected" });
        return;
      }

      if (!isValidSolanaAddress(recipientAddress)) {
        setError({
          step: "address",
          message: "Invalid Solana recipient address",
        });
        return;
      }

      const parsedAmount = parseFloat(amount);
      if (isNaN(parsedAmount) || parsedAmount <= 0) {
        setError({ step: "amount", message: "Amount must be greater than 0" });
        return;
      }

      try {
        // Step 5 — sign with Phantom
        setStep("signing");
        const tx = await buildUsdcTransferTx(
          publicKey.toBase58(),
          recipientAddress,
          amount
        );
        const signedTx = await signTransaction(tx);

        // Step 6 — broadcast to Solana network
        setStep("broadcasting");
        const { connection } = await import("../services/solana");
        const txHash = await connection.sendRawTransaction(
          signedTx.serialize(),
          { skipPreflight: false, preflightCommitment: "confirmed" }
        );

        // Step 7 — poll until confirmed (5–30s typical)
        setStep("polling");
        await pollTransactionConfirmation(txHash);

        // Step 9 — call backend: verify tx, save to DB, update balance, tax record
        setStep("confirming_backend");
        const backendResponse = await confirmWithdrawal({
          txHash,
          amount,
          recipientAddress,
          senderAddress: publicKey.toBase58(),
        });

        // Step 10 — update history & balance in UI
        setResult({
          txHash,
          confirmedAt: backendResponse.recordedAt,
          newBalance: backendResponse.newBalance,
        });
        setStep("success");
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Unknown error occurred";
        setError({ step, message });
        setStep("error");
      }
    },
    [publicKey, signTransaction, step]
  );

  return { step, error, result, execute, reset };
}
