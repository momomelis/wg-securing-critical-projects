export type WithdrawalStep =
  | "idle"
  | "amount"
  | "address"
  | "review"
  | "signing"
  | "broadcasting"
  | "polling"
  | "confirming_backend"
  | "success"
  | "error";

export interface WithdrawalFormState {
  amount: string;
  recipientAddress: string;
}

export interface WithdrawalResult {
  txHash: string;
  confirmedAt: string;
  newBalance: string;
}

export interface BackendConfirmRequest {
  txHash: string;
  amount: string;
  recipientAddress: string;
  senderAddress: string;
}

export interface BackendConfirmResponse {
  success: boolean;
  txHash: string;
  newBalance: string;
  recordedAt: string;
}

export interface WithdrawalError {
  step: WithdrawalStep;
  message: string;
  code?: string;
}
