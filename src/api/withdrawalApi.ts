import type {
  BackendConfirmRequest,
  BackendConfirmResponse,
} from "../types/withdrawal";

const API_BASE = process.env.REACT_APP_API_BASE ?? "/api";

/**
 * Calls the backend after the Solana transaction is confirmed on-chain.
 * The backend verifies the tx, records it in the DB, updates the balance,
 * and creates a tax record.
 */
export async function confirmWithdrawal(
  payload: BackendConfirmRequest
): Promise<BackendConfirmResponse> {
  const res = await fetch(`${API_BASE}/withdrawals/confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    credentials: "include",
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      body.message ?? `Backend confirmation failed (HTTP ${res.status})`
    );
  }

  return res.json() as Promise<BackendConfirmResponse>;
}
