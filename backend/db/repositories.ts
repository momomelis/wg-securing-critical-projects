/**
 * Stub repository factories.
 *
 * Replace the in-memory implementations below with your actual ORM/DB client
 * (e.g., Prisma, TypeORM, Knex). The interfaces are defined in
 * ../services/withdrawalService.ts and are deliberately kept thin so that
 * swapping the persistence layer requires no changes to business logic.
 */
import { randomUUID } from "crypto";
import type { TaxRecord, WithdrawalRecord } from "../models/withdrawal";
import type {
  TaxRepository,
  WithdrawalRepository,
} from "../services/withdrawalService";

// ---------------------------------------------------------------------------
// In-memory stubs — replace with real DB queries in production
// ---------------------------------------------------------------------------

export function createWithdrawalRepository(): WithdrawalRepository {
  const store = new Map<string, WithdrawalRecord>();
  const balances = new Map<string, string>();

  return {
    async findByTxHash(txHash) {
      for (const record of store.values()) {
        if (record.txHash === txHash) return record;
      }
      return null;
    },

    async save(record) {
      store.set(record.id, record);
    },

    async updateBalance(userId, newBalance) {
      balances.set(userId, newBalance);
    },
  };
}

export function createTaxRepository(): TaxRepository {
  const store = new Map<string, TaxRecord>();

  return {
    async save(record) {
      store.set(record.id, record);
    },
  };
}
