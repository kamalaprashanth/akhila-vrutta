/**
 * Blocks other areas add to Money's pages without Money knowing them (shared loans, 10 Dec 2026): set once at start,
 * empty until then. Kept apart so Money's pages don't import those areas (and the parity checks see no change).
 */
export const moneyExtras = {
  /** Below a loan's page: who it's shared with, and + Share. */
  loanBlock: (_loanId: string): string => "",
  /** Under Accounts › Loans: loans other people share with you. */
  sharedLoans: (): string => "",
};
