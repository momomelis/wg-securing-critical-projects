export interface WithdrawalRecord {
  id: string;
  userId: string;
  txHash: string;
  amount: string;
  senderAddress: string;
  recipientAddress: string;
  status: "pending" | "confirmed" | "failed";
  createdAt: Date;
  confirmedAt: Date | null;
}

export interface TaxRecord {
  id: string;
  withdrawalId: string;
  userId: string;
  amount: string;
  txHash: string;
  eventType: "withdrawal";
  recordedAt: Date;
}
