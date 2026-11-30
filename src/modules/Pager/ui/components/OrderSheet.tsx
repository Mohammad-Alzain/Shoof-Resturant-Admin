/* eslint-disable @typescript-eslint/no-explicit-any */
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { useFieldArray, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { errorId } from "@/components/ui/field-a11y";
import { getDirection } from "@/Translation/i18n";
import { fetchAll } from "@/modules/shared/core/lookups";
import type { IItem } from "@/modules/Menu/core/api";
import { useSaveOrder, type IPagerOrder } from "../../core/api";

const MAX_LINES = 100;
const emptyLine = { menuItemId: "", name: "", quantity: "1", unitPrice: "", notes: "" };

/** Create or edit a ticket: an order number and its lines. The total is the server's; none is ever sent. */
const OrderSheet = NiceModal.create(({ restaurantId, order }: { restaurantId: string; order?: IPagerOrder }) => {
  const modal = useModal();
  const { t } = useTranslation();
  const save = useSaveOrder();
  // Only this restaurant's dishes may be linked: a linked line shows the dish's photo to the customer.
  const dishes = useQuery({ queryKey: ["menu-items", "pager", restaurantId], queryFn: () => fetchAll<IItem>("menu-items", { restaurantId }), staleTime: 60_000 });

  const number = z.preprocess((v) => (v === "" || v === null || v === undefined ? undefined : Number(v)), z.number({ message: t("field_required") }));
  const schema = z.object({
    orderNumber: z.string().trim().min(1, t("field_required")).max(20, t("order_number_rule")),
    items: z
      .array(
        z.object({
          menuItemId: z.string().optional(),
          name: z.string().trim().min(1, t("field_required")).max(200),
          quantity: number.pipe(z.number().int(t("quantity_rule")).min(1, t("quantity_rule")).max(999, t("quantity_rule"))),
          unitPrice: number.pipe(z.number().min(0, t("price_not_negative"))),
          notes: z.string().max(500).optional(),
        }),
      )
      .min(1)
      .max(MAX_LINES),
  });

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm<any>({
    resolver: zodResolver(schema) as any,
    defaultValues: {
      orderNumber: order?.orderNumber ?? "",
      items: order?.items.map((i) => ({ menuItemId: i.menuItemId ?? "", name: i.name, quantity: String(i.quantity), unitPrice: String(i.unitPrice), notes: i.notes ?? "" })) ?? [emptyLine],
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const lineErrors = errors.items as any;

  const submit = handleSubmit((v: any) =>
    save.mutate(
      {
        id: order?.id,
        restaurantId,
        orderNumber: v.orderNumber.trim(),
        items: v.items.map((i: any) => ({ name: i.name.trim(), quantity: Number(i.quantity), unitPrice: Number(i.unitPrice), notes: i.notes?.trim() || null, menuItemId: i.menuItemId || null })),
      },
      {
        onSuccess: (saved) => {
          modal.resolve(saved);
          modal.hide();
        },
      },
    ),
  );

  const pickDish = (index: number, id: string) => {
    const dish = dishes.data?.find((d) => d.id === id);
    if (!dish) return;
    setValue(`items.${index}.name`, dish.name, { shouldValidate: true });
    setValue(`items.${index}.unitPrice`, String(dish.price), { shouldValidate: true });
  };

  const field = (path: string, label: string, error: { message?: string } | undefined, props: React.ComponentProps<typeof Input>, className?: string) => (
    <div className={className}>
      <Label htmlFor={path} className="mb-1 block text-xs">{label}</Label>
      <Input id={path} {...register(path)} {...props} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId(path) : undefined} />
      {error?.message && <p id={errorId(path)} role="alert" className="mt-1 text-xs text-destructive">{error.message}</p>}
    </div>
  );

  return (
    <Sheet open={modal.visible} onOpenChange={(o) => !o && modal.hide()}>
      <SheetContent dir={getDirection()} side="right" className="w-full gap-0 p-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border px-6 py-4 pe-14 text-start">
          <SheetTitle className="flex items-center gap-2.5 text-base">
            <span aria-hidden className="h-5 w-1 rounded-full bg-terracotta" />
            {order ? `${t("edit_order")} · ${order.orderNumber}` : t("new_order")}
          </SheetTitle>
          <SheetDescription>{t("order_form_hint")}</SheetDescription>
        </SheetHeader>
        <form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="sheet-form min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {field("orderNumber", t("order_number"), errors.orderNumber as any, { dir: "ltr", maxLength: 20, placeholder: "A-42", autoFocus: !order })}
            <ol className="space-y-3">
              {fields.map((line, i) => (
                <li key={line.id} className="space-y-3 rounded-2xl border border-border bg-card p-3.5">
                  <div className="flex items-end gap-2">
                    <div className="min-w-0 flex-1">
                      <Label htmlFor={`items.${i}.menuItemId`} className="mb-1 block text-xs">{t("from_menu_optional")}</Label>
                      <select
                        id={`items.${i}.menuItemId`}
                        {...register(`items.${i}.menuItemId`, { onChange: (e) => pickDish(i, e.target.value) })}
                        className="h-8.5 w-full rounded-md border border-input bg-background px-2 text-[0.8125rem]"
                      >
                        <option value="">{t("free_text_line")}</option>
                        {(dishes.data ?? []).map((d) => (
                          <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                      </select>
                    </div>
                    <Button type="button" variant="ghost" size="icon" aria-label={t("remove_line")} disabled={fields.length === 1} onClick={() => remove(i)} className="hover:text-destructive">
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  {field(`items.${i}.name`, t("name"), lineErrors?.[i]?.name, { maxLength: 200 })}
                  <div className="grid grid-cols-2 gap-3">
                    {field(`items.${i}.quantity`, t("quantity"), lineErrors?.[i]?.quantity, { type: "number", min: 1, max: 999, dir: "ltr" })}
                    {field(`items.${i}.unitPrice`, t("line_unit_price"), lineErrors?.[i]?.unitPrice, { type: "number", min: 0, step: "any", dir: "ltr" })}
                  </div>
                  {field(`items.${i}.notes`, t("notes"), lineErrors?.[i]?.notes, { maxLength: 500 })}
                </li>
              ))}
            </ol>
            <Button type="button" variant="outline" disabled={fields.length >= MAX_LINES} onClick={() => append(emptyLine)}>
              <Plus />
              {t("add_line")}
            </Button>
          </div>
          <div className="flex justify-end border-t border-border px-6 py-3">
            <Button type="submit" variant="primary" disabled={save.isPending}>
              {save.isPending && <Loader2 className="animate-spin" />}
              {order ? t("save") : t("create_order")}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
});

export default OrderSheet;
