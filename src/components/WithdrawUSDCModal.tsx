import React, { useCallback, useEffect, useState } from "react";
import { isValidSolanaAddress } from "../services/solana";
import { useWithdrawal } from "../hooks/useWithdrawal";
import type { WithdrawalStep } from "../types/withdrawal";

interface Props {
  isOpen: boolean;
  availableBalance: string;
  onClose: () => void;
  onSuccess: (newBalance: string) => void;
}

// Maps each in-progress step to a human-readable status message shown in the UI.
const STEP_LABELS: Partial<Record<WithdrawalStep, string>> = {
  signing: "Waiting for Phantom signature…",
  broadcasting: "Broadcasting to Solana network…",
  polling: "Waiting for on-chain confirmation (5–30s)…",
  confirming_backend: "Recording transaction…",
};

export function WithdrawUSDCModal({
  isOpen,
  availableBalance,
  onClose,
  onSuccess,
}: Props) {
  const [amount, setAmount] = useState("");
  const [recipientAddress, setRecipientAddress] = useState("");
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [uiStep, setUiStep] = useState<"amount" | "address" | "review">(
    "amount"
  );

  const { step, error, result, execute, reset } = useWithdrawal();

  // Reset local state whenever the modal is (re-)opened.
  useEffect(() => {
    if (isOpen) {
      setAmount("");
      setRecipientAddress("");
      setReviewConfirmed(false);
      setUiStep("amount");
      reset();
    }
  }, [isOpen, reset]);

  // Step 10 — propagate the new balance to the parent once the backend confirms.
  useEffect(() => {
    if (step === "success" && result) {
      onSuccess(result.newBalance);
    }
  }, [step, result, onSuccess]);

  const handleClose = useCallback(() => {
    if (["signing", "broadcasting", "polling", "confirming_backend"].includes(step)) {
      return; // Prevent closing while a transaction is in-flight.
    }
    reset();
    onClose();
  }, [step, reset, onClose]);

  const handleAmountNext = useCallback(() => {
    const parsed = parseFloat(amount);
    if (isNaN(parsed) || parsed <= 0) return;
    if (parsed > parseFloat(availableBalance)) return;
    setUiStep("address");
  }, [amount, availableBalance]);

  const handleAddressNext = useCallback(() => {
    if (!isValidSolanaAddress(recipientAddress)) return;
    setUiStep("review");
  }, [recipientAddress]);

  const handleConfirm = useCallback(() => {
    execute(amount, recipientAddress);
  }, [execute, amount, recipientAddress]);

  if (!isOpen) return null;

  const isInFlight = ["signing", "broadcasting", "polling", "confirming_backend"].includes(step);
  const statusLabel = STEP_LABELS[step];

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="withdraw-title">
      <div className="modal-overlay" onClick={handleClose} />
      <div className="modal-panel">
        <button
          className="modal-close"
          onClick={handleClose}
          disabled={isInFlight}
          aria-label="Close"
        >
          ×
        </button>

        <h2 id="withdraw-title">Withdraw USDC</h2>

        {/* ── Step 1 & 2: Amount ─────────────────────────────────── */}
        {uiStep === "amount" && step === "idle" && (
          <div className="modal-step">
            <p className="balance-hint">Available: {availableBalance} USDC</p>
            <label htmlFor="withdraw-amount">Amount (USDC)</label>
            <input
              id="withdraw-amount"
              type="number"
              min="0.000001"
              step="0.000001"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              autoFocus
            />
            <button
              onClick={handleAmountNext}
              disabled={
                !amount ||
                parseFloat(amount) <= 0 ||
                parseFloat(amount) > parseFloat(availableBalance)
              }
            >
              Next
            </button>
          </div>
        )}

        {/* ── Step 3: Recipient address ───────────────────────────── */}
        {uiStep === "address" && step === "idle" && (
          <div className="modal-step">
            <button className="back-btn" onClick={() => setUiStep("amount")}>
              ← Back
            </button>
            <label htmlFor="withdraw-address">Recipient Solana Address</label>
            <input
              id="withdraw-address"
              type="text"
              value={recipientAddress}
              onChange={(e) => setRecipientAddress(e.target.value.trim())}
              placeholder="Enter Solana wallet address"
              spellCheck={false}
            />
            {recipientAddress && !isValidSolanaAddress(recipientAddress) && (
              <p className="field-error">Invalid Solana address</p>
            )}
            <button
              onClick={handleAddressNext}
              disabled={!isValidSolanaAddress(recipientAddress)}
            >
              Next
            </button>
          </div>
        )}

        {/* ── Step 4: Review & confirm ────────────────────────────── */}
        {uiStep === "review" && step === "idle" && (
          <div className="modal-step">
            <button className="back-btn" onClick={() => setUiStep("address")}>
              ← Back
            </button>
            <h3>Review Withdrawal</h3>
            <dl className="review-summary">
              <dt>Amount</dt>
              <dd>{amount} USDC</dd>
              <dt>To</dt>
              <dd className="address-preview">
                {recipientAddress.slice(0, 8)}…{recipientAddress.slice(-8)}
              </dd>
            </dl>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={reviewConfirmed}
                onChange={(e) => setReviewConfirmed(e.target.checked)}
              />
              I confirm this withdrawal is correct
            </label>
            <button onClick={handleConfirm} disabled={!reviewConfirmed}>
              Confirm &amp; Sign
            </button>
          </div>
        )}

        {/* ── Steps 5–9: In-flight status ─────────────────────────── */}
        {isInFlight && (
          <div className="modal-step modal-status" aria-live="polite">
            <div className="spinner" aria-hidden="true" />
            <p>{statusLabel}</p>
          </div>
        )}

        {/* ── Step 10 & 11: Success ───────────────────────────────── */}
        {step === "success" && result && (
          <div className="modal-step modal-success" aria-live="polite">
            <span className="success-icon" aria-label="Success">✓</span>
            <h3>Withdrawal Complete</h3>
            <dl className="review-summary">
              <dt>Amount</dt>
              <dd>{amount} USDC</dd>
              <dt>Transaction</dt>
              <dd>
                <a
                  href={`https://solscan.io/tx/${result.txHash}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tx-link"
                >
                  {result.txHash.slice(0, 8)}…{result.txHash.slice(-8)}
                </a>
              </dd>
              <dt>New Balance</dt>
              <dd>{result.newBalance} USDC</dd>
            </dl>
            <button onClick={handleClose}>Done</button>
          </div>
        )}

        {/* ── Error state ─────────────────────────────────────────── */}
        {step === "error" && error && (
          <div className="modal-step modal-error" aria-live="assertive">
            <span className="error-icon" aria-label="Error">!</span>
            <p className="error-message">{error.message}</p>
            <button onClick={reset}>Try Again</button>
          </div>
        )}
      </div>
    </div>
  );
}
