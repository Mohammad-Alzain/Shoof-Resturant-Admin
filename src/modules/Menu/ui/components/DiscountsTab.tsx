/* eslint-disable @typescript-eslint/no-explicit-any */
import NiceModal from "@ebay/nice-modal-react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { BadgePercent, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Can } from "@/components/common/Can";
import { confirmAction } from "@/components/common/Modal/ConfirmDialog";
import FormModal from "@/components/common/Modal/FormModal";
import { FieldTypes } from "@/components/common/Fields/Enums/Field";
import { formatPrice, useCurrencies } from "@/modules/shared/core/lookups";
import { dayOf, dayToUtc, discountedPrice, itemDiscountsApi, todayKey, type IDiscount } from "@/modules/shared/core/discounts";
import { shortDate } from "@/modules/shared/core/format";
import { EmptyState } from "@/modules/shared/ui/parts";
import type { IItem } from "../../core/api";

const PERCENT = 0;
const FIXED = 1;

const state = (d: IDiscount) => {
  const today = todayKey();
  return dayOf(d.toDate) < today ? "ended" : dayOf(d.fromDate) > today ? "upcoming" : "running";
};
const TONE = { running: "success", upcoming: "info", ended: "secondary" } as const;

/** Time-boxed discounts of one dish, shown to guests on the menu. The dish's price stays the full price. */
export function DiscountsTab({ item }: { item: IItem }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const currencies = useCurrencies();
  const currency = currencies.data?.find((c) => c.id === item.currencyId);
  const list = itemDiscountsApi.useList({ menuItemId: item.id, page: 1, pageSize: 100 });
  const remove = itemDiscountsApi.useRemove();
  const rows = list.data?.data ?? [];
  // The dish (and every list of dishes) carries the running discount.
  const refreshDishes = () => qc.invalidateQueries({ queryKey: ["menu-items"] });
  const price = (v: number) => formatPrice(v, currency, i18n.language);

  const open = (row?: IDiscount) => {
    const schema = z
      .object({
        discountType: z.preprocess((v) => (v === "" || v === null || v === undefined ? undefined : Number(v)), z.number({ message: t("field_required") })),
        discountAmount: z.preprocess((v) => (v === "" || v === null || v === undefined ? undefined : Number(v)), z.number({ message: t("field_required") }).min(0)),
        fromDate: z.any().refine(Boolean, t("field_required")),
        toDate: z.any().refine(Boolean, t("field_required")),
      })
      .superRefine((v, ctx) => {
        if (v.discountType === PERCENT && v.discountAmount > 100) ctx.addIssue({ code: "custom", path: ["discountAmount"], message: t("percentage_0_100") });
        if (v.discountType === FIXED && v.discountAmount > item.price) ctx.addIssue({ code: "custom", path: ["discountAmount"], message: t("discount_above_price") });
        if (dayOf(String(v.fromDate)) > dayOf(String(v.toDate))) ctx.addIssue({ code: "custom", path: ["fromDate"], message: t("from_after_to") });
      });
    NiceModal.show(FormModal, {
      title: `${row ? t("edit_discount") : t("add_discount")} · ${item.name}`,
      query: row ? () => itemDiscountsApi.useUpdate(row.id) : () => itemDiscountsApi.useCreate(),
      initialState: {
        discountType: row?.discountType ?? PERCENT,
        discountAmount: row?.discountAmount ?? "",
        fromDate: row ? dayOf(row.fromDate) : todayKey(),
        toDate: row ? dayOf(row.toDate) : "",
      },
      validationSchema: schema,
      valuesBody: (v: any) => ({
        ...(row ? {} : { menuItemId: item.id }),
        discountType: Number(v.discountType),
        discountAmount: Number(v.discountAmount),
        fromDate: dayToUtc(v.fromDate, "start"),
        toDate: dayToUtc(v.toDate, "end"),
      }),
      onDone: refreshDishes,
      fields: [
        {
          name: "discountType",
          control: FieldTypes.select,
          label: t("discount_type"),
          required: true,
          options: [
            { value: PERCENT, label: t("discount_percentage") },
            { value: FIXED, label: t("discount_fixed") },
          ],
        },
        { name: "discountAmount", control: FieldTypes.number, label: t("discount"), required: true },
        { name: "fromDate", control: FieldTypes.date, label: t("from_date"), required: true },
        { name: "toDate", control: FieldTypes.date, label: t("to_date"), required: true, helpertext: t("discount_days_hint") },
      ],
    });
  };

  const del = async (row: IDiscount) => {
    if (!(await confirmAction({ title: t("delete_discount_confirm"), confirmText: t("delete"), danger: true }))) return;
    await remove(row.id);
    refreshDishes();
  };

  const add = (
    <Can permission="MenuItems.Add">
      <Button type="button" variant="primary" onClick={() => open()}>
        <Plus />
        {t("add_discount")}
      </Button>
    </Can>
  );

  if (list.isLoading) return <Skeleton className="h-48 max-w-2xl rounded-2xl" />;
  if (!rows.length) return <EmptyState icon={BadgePercent} title={t("no_discounts")} hint={t("item_discounts_hint")} action={add} />;
  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-md text-sm text-muted-foreground">{t("item_discounts_hint")}</p>
        {add}
      </div>
      <ul className="space-y-2">
        {rows.map((d) => (
          <li key={d.id} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-card">
            <span className="min-w-0 flex-1 space-y-1">
              <span className="flex flex-wrap items-center gap-2">
                <b dir="ltr" className="font-display text-lg font-semibold tabular-nums">
                  −{d.discountType === PERCENT ? `${d.discountAmount}%` : price(d.discountAmount)}
                </b>
                <Badge variant={TONE[state(d)]} appearance="light" size="sm">{t(`discount_${state(d)}`)}</Badge>
                <bdi className="text-sm tabular-nums text-muted-foreground">{price(discountedPrice(item.price, d))}</bdi>
              </span>
              <span className="block text-xs text-muted-foreground">{shortDate(d.fromDate, i18n.language)} → {shortDate(d.toDate, i18n.language)}</span>
            </span>
            <Can permission="MenuItems.Edit">
              <Button type="button" variant="ghost" size="icon" aria-label={t("edit")} onClick={() => open(d)}>
                <Pencil className="size-4" />
              </Button>
            </Can>
            <Can permission="MenuItems.Delete">
              <Button type="button" variant="ghost" size="icon" aria-label={t("delete")} onClick={() => del(d)} className="hover:text-destructive">
                <Trash2 className="size-4" />
              </Button>
            </Can>
          </li>
        ))}
      </ul>
    </div>
  );
}
