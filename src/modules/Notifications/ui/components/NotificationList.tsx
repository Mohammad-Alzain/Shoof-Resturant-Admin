import { Ban, BadgeCheck, Box, CalendarClock, Coins, Layers, Megaphone, ShieldQuestion, XCircle } from "lucide-react";
import { getDirection } from "@/Translation/i18n";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { useEffect, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Bell, BellRing, Loader2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useMarkRead, useNotificationsInfinite, type NotificationFilter } from "../../core/hooks";
import { NOTIFICATION_TYPE_KEYS, notificationTarget, type INotification } from "../../core/api";

/** A notification's time in the interface language (dates arrive already in the restaurant's local time, docs 00 §2.6). */
const when = (iso: string, lang: string) => new Date(iso).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" });

/** Announcements from Shoof (type 4) are plain text: read in full here (spec 01 §17). */
const AnnouncementDialog = NiceModal.create(({ n }: { n: INotification }) => {
  const modal = useModal();
  const { t, i18n } = useTranslation();
  return (
    <Dialog open={modal.visible} onOpenChange={(o) => !o && modal.hide()}>
      <DialogContent dir={getDirection()} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Megaphone className="size-4 text-terracotta" />{n.title}</DialogTitle>
          <DialogDescription>{t("notif_announcement")} · {when(n.creationDateTime, i18n.language)}</DialogDescription>
        </DialogHeader>
        <p className="max-h-[60vh] overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-foreground">{n.body}</p>
      </DialogContent>
    </Dialog>
  );
});

/** Each kind of notice has its own mark, so a glance down the list says what happened. Red only for failure. */
const KIND: Record<number, { icon: React.ComponentType<{ className?: string }>; tone: string }> = {
  0: { icon: Box, tone: "bg-success/12 text-success" },
  1: { icon: XCircle, tone: "bg-destructive/10 text-destructive" },
  2: { icon: Ban, tone: "bg-muted text-muted-foreground" },
  3: { icon: Layers, tone: "bg-primary/10 text-primary" },
  4: { icon: Megaphone, tone: "bg-terracotta/12 text-terracotta" },
  5: { icon: ShieldQuestion, tone: "bg-warning/12 text-warning" },
  6: { icon: BadgeCheck, tone: "bg-success/12 text-success" },
  7: { icon: XCircle, tone: "bg-destructive/10 text-destructive" },
  8: { icon: Coins, tone: "bg-primary/10 text-primary" },
  9: { icon: CalendarClock, tone: "bg-warning/12 text-warning" },
  10: { icon: BellRing, tone: "bg-destructive/10 text-destructive" },
};

/** "Today", "Yesterday" or the date: the list is split by day. */
const dayOf = (iso: string, lang: string, t: (k: string) => string) => {
  const d = new Date(iso);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(new Date()) - start(d)) / 86_400_000);
  return diff === 0 ? t("today") : diff === 1 ? t("yesterday") : d.toLocaleDateString(lang, { weekday: "long", day: "numeric", month: "long" });
};
const timeOf = (iso: string, lang: string) => new Date(iso).toLocaleTimeString(lang, { hour: "numeric", minute: "2-digit" });

/** Notifications with infinite scroll: a sentinel at the end loads the next page when it scrolls into view. */
export function NotificationList({ filter, onOpen, className }: { filter: NotificationFilter; onOpen?: () => void; className?: string }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const read = useMarkRead();
  const query = useNotificationsInfinite(filter);
  const root = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasNextPage && !isFetchingNextPage) fetchNextPage();
      },
      { root: root.current, rootMargin: "80px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, query.data]);

  const items = query.data?.pages.flatMap((p) => p.data) ?? [];

  const open = async (n: INotification) => {
    if (!n.isRead) await read.mutateAsync(n.id).catch(() => undefined);
    if (n.type === 4) {
      onOpen?.();
      NiceModal.show(AnnouncementDialog, { n });
      return;
    }
    const target = notificationTarget(n);
    if (target) navigate({ to: target as never });
    onOpen?.();
  };

  return (
    <div ref={root} className={cn("overflow-y-auto", className)}>
      {query.isLoading ? (
        <div className="space-y-3 p-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : !items.length ? (
        <div className="flex flex-col items-center gap-2 p-10 text-muted-foreground">
          <Bell className="size-8 opacity-40" />
          <p className="text-sm">{t("no_notifications")}</p>
        </div>
      ) : (
        <div>
          {items.reduce<{ day: string; list: INotification[] }[]>((acc, n) => {
            const day = dayOf(n.creationDateTime, i18n.language, t);
            if (acc.at(-1)?.day === day) acc.at(-1)!.list.push(n);
            else acc.push({ day, list: [n] });
            return acc;
          }, []).map(({ day, list }) => (
            <section key={day}>
              <h3 className="sticky top-0 z-[1] border-b border-border bg-card/95 px-4 py-1.5 text-[0.6875rem] font-semibold text-muted-foreground backdrop-blur-sm">{day}</h3>
              <ul className="divide-y divide-border">
                {list.map((n) => {
                  const kind = KIND[n.type] ?? { icon: Bell, tone: "bg-muted text-muted-foreground" };
                  const Icon = kind.icon;
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => open(n)}
                        className={cn("group/n relative flex w-full items-start gap-3 px-4 py-3.5 text-start transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", !n.isRead && "bg-terracotta/[0.04]")}
                      >
                        <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", kind.tone)}><Icon className="size-4" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-2">
                            <span className={cn("min-w-0 flex-1 truncate text-sm text-foreground", n.isRead ? "font-medium" : "font-semibold")}>{n.title}</span>
                            <span className="shrink-0 text-[0.6875rem] tabular-nums text-muted-foreground">{timeOf(n.creationDateTime, i18n.language)}</span>
                          </span>
                          {n.body && <span className="mt-0.5 line-clamp-2 block text-[0.8125rem] leading-relaxed text-muted-foreground">{n.body}</span>}
                          <span className="mt-1 block text-[0.6875rem] text-muted-foreground">{t(NOTIFICATION_TYPE_KEYS[n.type] ?? "notif_generic")}</span>
                        </span>
                        {!n.isRead && <span aria-label={t("filter_unread")} className="mt-1.5 size-2 shrink-0 rounded-full bg-terracotta" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      <div ref={sentinel} className="flex h-10 items-center justify-center">
        {isFetchingNextPage && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      </div>
    </div>
  );
}
