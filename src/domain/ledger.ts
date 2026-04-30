import { sumMoney, type Money } from "./money.js";
import type { CancellationRefundQuote } from "./cancellationCalculator.js";
import type { ReturnRefundQuote } from "./refundCalculator.js";

export type LedgerAccount =
  | "CUSTOMER_REFUND_PAYABLE"
  | "PAYMENT_GATEWAY_CLEARING"
  | "SALES_REVENUE"
  | "VAT_PAYABLE"
  | "SHIPPING_REVENUE"
  | "DISCOUNT_EXPENSE";

export type EntryDirection = "DEBIT" | "CREDIT";

export interface LedgerEntry {
  ledgerEntryId: string;
  transactionId: string;
  orderId: string;
  account: LedgerAccount;
  direction: EntryDirection;
  amount: Money;
  currency: string;
  memo: string;
  createdAt: string;
}

export function buildReturnLedgerEntries(input: {
  transactionId: string;
  orderId: string;
  quote: ReturnRefundQuote;
  now: string;
}): LedgerEntry[] {
  const { transactionId, orderId, quote, now } = input;
  const entries: LedgerEntry[] = [
    entry(transactionId, orderId, "SALES_REVENUE", "DEBIT", quote.subtotalRefund, quote.currency, now, "Return item revenue reversal"),
    entry(transactionId, orderId, "VAT_PAYABLE", "DEBIT", quote.vatRefund, quote.currency, now, "Return VAT reversal"),
    entry(transactionId, orderId, "SHIPPING_REVENUE", "CREDIT", quote.shippingDeduction, quote.currency, now, "Return shipping retained"),
    entry(transactionId, orderId, "DISCOUNT_EXPENSE", "CREDIT", quote.discountReversal, quote.currency, now, "Return discount reversal"),
    entry(transactionId, orderId, "CUSTOMER_REFUND_PAYABLE", "CREDIT", quote.totalRefund, quote.currency, now, "Return customer refund payable"),
  ].filter((candidate) => candidate.amount > 0);

  assertBalanced(entries);
  return entries;
}

export function buildCancellationLedgerEntries(input: {
  transactionId: string;
  orderId: string;
  quote: CancellationRefundQuote;
  now: string;
}): LedgerEntry[] {
  const { transactionId, orderId, quote, now } = input;
  const entries: LedgerEntry[] = [
    entry(transactionId, orderId, "SALES_REVENUE", "DEBIT", quote.subtotalRefund, quote.currency, now, "Cancellation item revenue reversal"),
    entry(transactionId, orderId, "VAT_PAYABLE", "DEBIT", quote.vatRefund, quote.currency, now, "Cancellation VAT reversal"),
    entry(transactionId, orderId, "SHIPPING_REVENUE", "DEBIT", quote.shippingRefund, quote.currency, now, "Cancellation shipping refund"),
    entry(transactionId, orderId, "DISCOUNT_EXPENSE", "CREDIT", quote.discountReversal, quote.currency, now, "Cancellation discount reversal"),
    entry(transactionId, orderId, "CUSTOMER_REFUND_PAYABLE", "CREDIT", quote.totalRefund, quote.currency, now, "Cancellation customer refund payable"),
  ].filter((candidate) => candidate.amount > 0);

  assertBalanced(entries);
  return entries;
}

export function assertBalanced(entries: LedgerEntry[]): void {
  const debits = sumMoney(entries.filter((entry) => entry.direction === "DEBIT").map((entry) => entry.amount));
  const credits = sumMoney(entries.filter((entry) => entry.direction === "CREDIT").map((entry) => entry.amount));

  if (debits !== credits) {
    throw new Error(`Ledger transaction is not balanced. debits=${debits} credits=${credits}`);
  }
}

function entry(
  transactionId: string,
  orderId: string,
  account: LedgerAccount,
  direction: EntryDirection,
  amount: Money,
  currency: string,
  now: string,
  memo: string,
): LedgerEntry {
  return {
    ledgerEntryId: crypto.randomUUID(),
    transactionId,
    orderId,
    account,
    direction,
    amount,
    currency,
    memo,
    createdAt: now,
  };
}
