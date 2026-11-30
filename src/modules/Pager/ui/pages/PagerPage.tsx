/* eslint-disable @typescript-eslint/no-explicit-any */
import NiceModal from "@ebay/nice-modal-react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { toast } from "sonner";
import { Bell, BellOff, BellRing, Check, Pencil, Plus, QrCode, Settings2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Can } from "@/components/common/Can";
import { confirmAction } from "@/components/common/Modal/ConfirmDialog";
import FormModal from "@/components/common/Modal/FormModal";
import { FieldTypes } from "@/components/common/Fields/Enums/Field";
import { cn } from "@/lib/utils";
import { useRestaurantId } from "@/modules/shared/core/restaurant";
import { relativeTime } from "@/modules/shared/core/format";
import { ListSearch, useListSearch } from "@/modules/shared/ui/ListSearch";
import { EmptyState, PageHead } from "@/modules/shared/ui/parts";
import { getPagerSettings, isNotIncluded, PagerStatus, useBoard, useOrderAction, useSavePagerSettings, type IPagerOrder, type PagerAction } from "../../core/api";
import OrderSheet from "../components/OrderSheet";
import QrDialog from "../components/QrDialog";

const STATUS: Record<number, { key: string; variant: "warning" | "success" | "info" | "secondary" }> = {
  [PagerStatus.Preparing]: { key: "pager_preparing", variant: "warning" },
  [PagerStatus.Ready]: { key: "pager_ready", variant: "success" },
  [PagerStatus.Acknowledged]: { key: "pager_on_the_way", variant: "info" },
  [PagerStatus.Dismissed]: { key: "pager_dismissed", variant: "secondary" },
};

/** The counter's live board: every order not yet picked up, with only the actions its status allows. */
export default function PagerPage() {
  const { t, i18n } = useTranslation();
  const restaurantId = useRestaurantId();
  const search = useListSearch();
  const board = useBoard(restaurantId, search.term);
  const act = useOrderAction();
  const useSettingsSave = () => useSavePagerSettings(restaurantId);
  const orders = board.data?.data ?? [];

  const openOrder = async (order?: IPagerOrder) => {
    const saved = (await NiceModal.show(OrderSheet, { restaurantId, order })) as IPagerOrder | undefined;
    // A new ticket is only useful once the customer has its QR.
    if (!order && saved?.id) NiceModal.show(QrDialog, { order: saved });
  };

  const run = async (order: IPagerOrder, action: PagerAction) => {
    if (action === "cancel" && !(await confirmAction({ title: `${t("cancel_order_confirm")} · ${order.orderNumber}`, confirmText: t("cancel_order"), danger: true }))) return;
    act.mutate({ id: order.id, action }, { onSuccess: () => toast.success(t(`pager_done_${action}`, { n: order.orderNumber })) });
  };

  const openSettings = async () => {
    const current = await getPagerSettings(restaurantId);
    const whole = (max: number, min: number) => z.preprocess((v) => (v === "" || v === null || v === undefined ? undefined : Number(v)), z.number({ message: t("field_required") }).int().min(min, t("pager_settings_rule")).max(max, t("pager_settings_rule")));
    NiceModal.show(FormModal, {
      title: t("pager_settings"),
      query: useSettingsSave,
      initialState: { ...current },
      validationSchema: z.object({ autoRingEnabled: z.boolean(), autoRingIntervalMinutes: whole(30, 1), autoRingMaxCount: whole(10, 0) }),
      valuesBody: (v: any) => ({ autoRingEnabled: !!v.autoRingEnabled, autoRingIntervalMinutes: Number(v.autoRingIntervalMinutes), autoRingMaxCount: Number(v.autoRingMaxCount) }),
      fields: [
        { name: "autoRingEnabled", control: FieldTypes.switch, label: t("auto_ring"), helpertext: t("auto_ring_hint") },
        { name: "autoRingIntervalMinutes", control: FieldTypes.number, label: t("auto_ring_interval"), required: true },
        { name: "autoRingMaxCount", control: FieldTypes.number, label: t("auto_ring_max"), required: true, helpertext: t("auto_ring_max_hint") },
      ],
    });
  };

  if (board.isError && isNotIncluded(board.error))
    return (
      <section className="space-y-6">
        <PageHead title={t("pager")} description={t("pager_desc")} />
        <EmptyState icon={BellOff} title={t("pager_not_included")} hint={t("pager_not_included_hint")} />
      </section>
    );

  return (
    <section className="space-y-6">
      <PageHead
        title={t("pager")}
        description={t("pager_desc")}
        actions={
          <>
            <Can permission="PagerSettings.View">
              <Button type="button" variant="outline" disabled={!restaurantId} onClick={openSettings}>
                <Settings2 />
                {t("pager_settings")}
              </Button>
            </Can>
            <Can permission="Pager.Add">
              <Button type="button" variant="primary" disabled={!restaurantId} onClick={() => openOrder()}>
                <Plus />
                {t("new_order")}
              </Button>
            </Can>
          </>
        }
      />

      <ListSearch value={search.text} onChange={search.setText} />

      {board.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-48 rounded-2xl" />)}</div>
      ) : board.isError ? (
        <EmptyState icon={BellOff} title={t("unexpected_error")} action={<Button type="button" variant="outline" onClick={() => board.refetch()}>{t("try_again")}</Button>} />
      ) : !orders.length ? (
        <EmptyState icon={Bell} title={search.term ? t("no_search_results") : t("pager_empty")} hint={search.term ? t("no_search_results_hint") : t("pager_empty_hint")} />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {orders.map((o) => {
            const s = STATUS[o.status] ?? STATUS[PagerStatus.Preparing];
            const busy = act.isPending && act.variables?.id === o.id;
            const ready = o.status === PagerStatus.Ready;
            return (
              <li key={o.id} className={cn("flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-card", ready ? "border-success/50" : "border-border")}>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-display text-3xl font-bold leading-none text-foreground">
                    <bdi dir="ltr">{o.orderNumber}</bdi>
                  </h2>
                  <span className="flex items-center gap-2">
                    <Badge variant={s.variant} appearance="light" size="md">{t(s.key)}</Badge>
                    {o.hasPush ? <Bell className="size-4 text-success" role="img" aria-label={t("pager_has_push")} /> : <BellOff className="size-4 text-warning" role="img" aria-label={t("pager_no_push")} />}
                  </span>
                </div>
                {!o.hasPush && <p className="text-xs text-warning">{t("pager_no_push")}</p>}
                {o.notCollectedRaised && <p role="status" className="rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs font-medium text-destructive">{t("pager_not_collected")}</p>}
                <ul className="space-y-0.5 text-sm text-foreground">
                  {o.items.slice(0, 4).map((i) => (
                    <li key={i.id} className="flex items-baseline gap-2">
                      <span className="tabular-nums text-muted-foreground">{i.quantity.toLocaleString(i18n.language)}×</span>
                      <span className="min-w-0 truncate">{i.name}</span>
                    </li>
                  ))}
                  {o.items.length > 4 && <li className="text-xs text-muted-foreground">{t("more_lines", { n: o.items.length - 4 })}</li>}
                </ul>
                <p className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-border pt-3 text-xs text-muted-foreground">
                  <bdi dir="ltr" className="text-sm font-semibold tabular-nums text-foreground">{o.total.toLocaleString(i18n.language, { minimumFractionDigits: 2 })} {o.currencyIsoCode}</bdi>
                  <span>
                    {o.readyAt ? `${t("pager_ready")} ${relativeTime(o.readyAt, i18n.language)}` : relativeTime(o.creationDateTime, i18n.language)}
                    {o.notifyCount > 0 && ` · ${t("rings_sent", { n: o.notifyCount })}`}
                  </span>
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Can permission="Pager.Edit">
                    {o.status === PagerStatus.Preparing && (
                      <Button type="button" variant="primary" size="sm" disabled={busy} onClick={() => run(o, "ready")}>
                        <BellRing />
                        {t("pager_mark_ready")}
                      </Button>
                    )}
                    {ready && (
                      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => run(o, "ring")}>
                        <BellRing />
                        {t("ring_again")}
                      </Button>
                    )}
                    <Button type="button" variant={o.status === PagerStatus.Preparing ? "outline" : "primary"} size="sm" disabled={busy} onClick={() => run(o, "close")}>
                      <Check />
                      {t("picked_up")}
                    </Button>
                  </Can>
                  <span className="ms-auto flex items-center">
                    <Button type="button" variant="ghost" size="icon" aria-label={t("show_qr")} title={t("show_qr")} onClick={() => NiceModal.show(QrDialog, { order: o })}>
                      <QrCode className="size-4" />
                    </Button>
                    <Can permission="Pager.Edit">
                      <Button type="button" variant="ghost" size="icon" aria-label={t("edit_order")} title={t("edit_order")} onClick={() => openOrder(o)}>
                        <Pencil className="size-4" />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" aria-label={t("cancel_order")} title={t("cancel_order")} disabled={busy} onClick={() => run(o, "cancel")} className="hover:text-destructive">
                        <X className="size-4" />
                      </Button>
                    </Can>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
