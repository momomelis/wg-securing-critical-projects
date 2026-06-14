import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { confirmWithdrawal } from "../services/withdrawalService";
import type {
  TaxRepository,
  WithdrawalRepository,
} from "../services/withdrawalService";

// Swap these stub factories with your real DB/ORM implementations.
import {
  createTaxRepository,
  createWithdrawalRepository,
} from "../db/repositories";

export function buildWithdrawalRouter(
  withdrawalRepo: WithdrawalRepository = createWithdrawalRepository(),
  taxRepo: TaxRepository = createTaxRepository()
): Router {
  const router = Router();

  const confirmSchema = z.object({
    txHash: z.string().min(1),
    amount: z
      .string()
      .regex(/^\d+(\.\d+)?$/, "Amount must be a positive decimal string"),
    recipientAddress: z.string().min(32).max(44),
    senderAddress: z.string().min(32).max(44),
  });

  /**
   * POST /api/withdrawals/confirm
   *
   * Called by the frontend after the on-chain transaction is confirmed.
   * Verifies the tx on Solana, persists a withdrawal record, updates the
   * user's balance, and writes a tax-event record.
   */
  router.post("/confirm", async (req: Request, res: Response) => {
    const parsed = confirmSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ message: "Invalid request", errors: parsed.error.flatten() });
    }

    // userId must come from the authenticated session, never the request body.
    const userId: string | undefined = (req as Request & { userId?: string })
      .userId;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    try {
      const result = await confirmWithdrawal(
        { userId, ...parsed.data },
        withdrawalRepo,
        taxRepo
      );
      return res.status(200).json({ success: true, ...result });
    } catch (err) {
      const error = err as Error & { code?: string };

      const statusMap: Record<string, number> = {
        DUPLICATE_TX: 409,
        TX_NOT_FOUND: 404,
        TX_FAILED: 422,
        NO_USDC_TRANSFER: 422,
        AMOUNT_MISMATCH: 422,
        RECIPIENT_MISMATCH: 422,
      };

      const status = error.code ? (statusMap[error.code] ?? 500) : 500;
      return res
        .status(status)
        .json({ message: error.message, code: error.code });
    }
  });

  return router;
}
