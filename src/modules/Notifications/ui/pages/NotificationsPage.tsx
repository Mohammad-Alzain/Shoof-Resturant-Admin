import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PageHead } from "@/modules/shared/ui/parts";
import { useMarkAllRead, useUnreadCount, type NotificationFilter } from "../../core/hooks";
import { NotificationList } from "../components/NotificationList";

export default function NotificationsPage() {
  const { t, i18n } = useTranslation();
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const readAll = useMarkAllRead();
  const unread = useUnreadCount();
  const count = unread.data ?? 0;

  return (
    <section className="max-w-3xl space-y-6">
      <PageHead
        title={t("notifications")}
        description={count ? t("unread_n", { n: count.toLocaleString(i18n.language) }) : t("all_caught_up")}
        actions={
          <Button type="button" variant="outline" disabled={readAll.isPending || !count} onClick={() => readAll.mutate()}>
            <CheckCheck />
            {t("mark_all_read")}
          </Button>
        }
      />
      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-card">
        <div role="tablist" aria-label={t("notifications")} className="flex gap-1 border-b border-border p-2">
          {(["all", "unread", "read"] as const).map((f) => (
            <button
              key={f}
              role="tab"
              type="button"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={cn("rounded-full px-3.5 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", filter === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
            >
              {t(`filter_${f}`)}
              {f === "unread" && count > 0 && <span className={cn("ms-1.5 rounded-full px-1.5 text-xs tabular-nums", filter === f ? "bg-primary-foreground/20" : "bg-terracotta/12 text-terracotta")}>{count.toLocaleString(i18n.language)}</span>}
            </button>
          ))}
        </div>
        <NotificationList filter={filter} className="max-h-[calc(100vh-17rem)]" />
      </div>
    </section>
  );
}
