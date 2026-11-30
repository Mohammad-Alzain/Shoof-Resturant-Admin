import { useTranslation } from "react-i18next";
import { formatPrice, type ICurrency } from "@/modules/shared/core/lookups";
import { discountedPrice } from "@/modules/shared/core/discounts";
import { cn } from "@/lib/utils";
import type { IItem } from "../../core/api";

/** A dish's price as guests see it: the running discount's price, with the full price struck through beside it. */
export function PriceTag({ price, discount, currency, lang, className }: { price: number; discount?: IItem["activeDiscount"]; currency?: ICurrency; lang: string; className?: string }) {
  const { t } = useTranslation();
  if (!discount) return <bdi className={cn("tabular-nums", className)}>{formatPrice(price, currency, lang)}</bdi>;
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-1.5 tabular-nums", className)}>
      <bdi>{formatPrice(discountedPrice(price, discount), currency, lang)}</bdi>
      <s className="text-[0.75em] font-normal opacity-65">
        <span className="sr-only">{t("full_price")} </span>
        <bdi>{formatPrice(price, currency, lang)}</bdi>
      </s>
    </span>
  );
}
