import { createCrudApi } from "@/Api/crud";

/** A time-boxed discount on a dish. Both dates are inclusive. */
export interface IDiscount {
  id: string;
  /** 0 percentage, 1 fixed amount */
  discountType: number;
  discountAmount: number;
  fromDate: string;
  toDate: string;
}

export const itemDiscountsApi = createCrudApi<IDiscount, Record<string, unknown>, Record<string, unknown>>("menu-item-discounts", "menu-item-discounts");

/** The price after a discount: the API returns the full price only. */
export const discountedPrice = (price: number, d: Pick<IDiscount, "discountType" | "discountAmount">): number => {
  const value = d.discountType === 0 ? price - (price * d.discountAmount) / 100 : price - d.discountAmount;
  return Math.max(0, Math.round(value * 100) / 100);
};

/**
 * The day picked in a form → the UTC instant sent to the API (request dates are UTC): the discount covers whole days
 * of the operator's calendar, first minute to last.
 */
export const dayToUtc = (day: unknown, edge: "start" | "end"): string | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day ?? ""));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  return (edge === "start" ? new Date(y, mo, d, 0, 0, 0) : new Date(y, mo, d, 23, 59, 59)).toISOString();
};

/** Responses carry local dates: the first ten characters are the calendar day. */
export const dayOf = (iso?: string | null): string => (iso ?? "").slice(0, 10);

export const todayKey = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
