import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useTranslation } from "react-i18next";
import { Ban, Box, Check, CheckCheck, ImageOff, Loader2, Search, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { isSafeUrl } from "@/helpers/url";
import { fetchAll } from "@/modules/shared/core/lookups";
import { SourceSelect } from "../components/SourceSelect";
import { EmptyState, Meter, PageHead, QuotaStrip } from "@/modules/shared/ui/parts";
import { primaryImage, type IItem } from "@/modules/Menu/core/api";
import { ModelSource, remainingCap, useBulkGenerate, useCancelBatch, useQuota, type IBulkResult } from "../../core/api";

const MAX = 500;
const EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Fill the oven: the dishes laid out by category as photos, picked by tapping (a whole category at once), capped at what
 * the quota allows. The tray at the foot shows what goes in and how much of the allowance it spends; the result says per
 * dish what happened.
 */
export default function BulkPage() {
  const { t, i18n } = useTranslation();
  const [onlyMissing, setOnlyMissing] = useState(true);
  const [term, setTerm] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [forceNew, setForceNew] = useState(false);
  const [source, setSource] = useState<ModelSource>(ModelSource.Auto);
  const [result, setResult] = useState<IBulkResult | null>(null);
  const quota = useQuota();
  const bulk = useBulkGenerate();
  const cancelBatch = useCancelBatch();

  const items = useQuery({ queryKey: ["menu-items", "bulk", onlyMissing], queryFn: () => fetchAll<IItem>("menu-items", { isActive: true, ...(onlyMissing ? { withoutModelOnly: true } : {}) }) });
  const shown = useMemo(() => (items.data ?? []).filter((i) => !term.trim() || i.name.toLowerCase().includes(term.trim().toLowerCase())), [items.data, term]);
  const groups = useMemo(() => {
    const m = new Map<string, { name: string; items: IItem[] }>();
    for (const i of shown) {
      const k = i.menuCategoryId;
      if (!m.has(k)) m.set(k, { name: i.menuCategoryName ?? "—", items: [] });
      m.get(k)!.items.push(i);
    }
    return [...m.entries()].map(([id, g]) => ({ id, ...g }));
  }, [shown]);
  const cap = remainingCap(quota.data);
  const limit = Math.min(MAX, cap ?? MAX);
  const byId = useMemo(() => new Map((items.data ?? []).map((i) => [i.id, i])), [items.data]);
  const n = (v: number) => v.toLocaleString(i18n.language);

  const toggle = (id: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else if (next.size < limit) next.add(id);
      else toast.warning(t("bulk_cap_reached", { n: limit }));
      return next;
    });
  /** A whole category in or out; adding stops at the cap. */
  const toggleGroup = (ids: string[]) =>
    setPicked((s) => {
      const next = new Set(s);
      if (ids.every((id) => next.has(id))) ids.forEach((id) => next.delete(id));
      else {
        for (const id of ids) {
          if (next.size >= limit) {
            toast.warning(t("bulk_cap_reached", { n: limit }));
            break;
          }
          next.add(id);
        }
      }
      return next;
    });
  const selectAll = () => setPicked(new Set(shown.slice(0, limit).map((i) => i.id)));

  const run = () =>
    bulk.mutate(
      { menuItemIds: [...picked], forceNew, source },
      {
        onSuccess: (r) => {
          setResult(r);
          setPicked(new Set());
          items.refetch();
          window.scrollTo({ top: 0, behavior: "smooth" });
        },
      },
    );

  const SKIP: Record<string, string> = { NotFound: "skip_notfound", AlreadyProcessing: "skip_processing", NoMeaningfulChange: "skip_nochange", QuotaExceeded: "skip_quota", MonthlyQuotaExceeded: "skip_monthly", NoPhoto: "skip_nophoto" };
  const tray = [...picked].slice(-6).map((id) => byId.get(id)).filter(Boolean) as IItem[];

  return (
    <section className="space-y-6 pb-28">
      <PageHead title={t("bulk_generation")} description={t("bulk_desc")} />
      <QuotaStrip />

      {result && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3 rounded-3xl border border-success/30 bg-success/[0.06] p-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="grid size-9 place-items-center rounded-full bg-success text-white"><CheckCheck className="size-5" /></span>
            <p className="flex-1 font-semibold text-foreground">{t("bulk_started", { n: result.created.length })}</p>
            {result.batchId && (
              <>
                <Link to={`/dashboard/generation/jobs?batchId=${result.batchId}` as never} className="text-sm font-medium text-primary underline-offset-4 hover:underline">{t("track_progress")}</Link>
                <Button type="button" variant="outline" size="sm" disabled={cancelBatch.isPending} onClick={() => cancelBatch.mutate(result.batchId!, { onSuccess: (c) => toast.success(t("bulk_cancelled", { n: c })) })}>
                  <Ban />
                  {t("cancel_remaining")}
                </Button>
              </>
            )}
            <Button type="button" variant="ghost" size="icon" aria-label={t("close")} onClick={() => setResult(null)}><X className="size-4" /></Button>
          </div>
          {result.skipped.length > 0 && (
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card text-sm">
              {result.skipped.map((s) => (
                <li key={s.menuItemId} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="truncate font-medium">{byId.get(s.menuItemId)?.name ?? s.menuItemId}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{t(SKIP[s.reason] ?? "skip_other")}</span>
                </li>
              ))}
            </ul>
          )}
        </motion.div>
      )}

      <div className="space-y-4 rounded-3xl border border-border bg-card p-4 shadow-card sm:p-5">
        <SourceSelect value={source} onChange={setSource} disabled={bulk.isPending} />
        <div className="flex flex-wrap items-center gap-2.5 border-t border-dashed border-border pt-4">
          <div className="relative min-w-52 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t("search_for_item")} className="h-10 ps-9" />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-medium">
            <Switch checked={onlyMissing} onCheckedChange={(v) => { setOnlyMissing(v); setPicked(new Set()); }} aria-label={t("only_without_model")} />
            {t("only_without_model")}
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-medium" title={t("force_new_hint")}>
            <Switch checked={forceNew} onCheckedChange={setForceNew} aria-label={t("force_new")} />
            {t("force_new")}
          </label>
          <span className="ms-auto flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={selectAll} disabled={!shown.length}>{t("select_all")}</Button>
            {picked.size > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => setPicked(new Set())}>{t("clear")}</Button>}
          </span>
        </div>
      </div>

      {items.isLoading ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="aspect-[4/5] rounded-2xl" />)}</div>
      ) : shown.length === 0 ? (
        <EmptyState icon={Box} title={onlyMissing ? t("bulk_all_done") : t("no_items")} hint={onlyMissing ? t("bulk_all_done_hint") : undefined} />
      ) : (
        <div className="space-y-8">
          {groups.map((g) => {
            const ids = g.items.map((i) => i.id);
            const have = ids.filter((id) => picked.has(id)).length;
            const all = have === ids.length;
            return (
              <section key={g.id} className="space-y-3">
                <header className="flex items-center gap-3">
                  <h2 className="text-base font-semibold text-foreground">{g.name}</h2>
                  <span className="text-sm tabular-nums text-muted-foreground">{have ? t("n_of_m_picked", { n: n(have), m: n(ids.length) }) : t("n_dishes", { n: n(ids.length) })}</span>
                  <span aria-hidden className="h-px flex-1 bg-border" />
                  <Button type="button" variant="ghost" size="sm" onClick={() => toggleGroup(ids)}>{all ? t("unpick_category") : t("pick_category")}</Button>
                </header>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
                  {g.items.map((i) => {
                    const on = picked.has(i.id);
                    const img = primaryImage(i)?.url;
                    return (
                      <li key={i.id}>
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggle(i.id)}
                          className={cn(
                            "oven-dish group/dish relative block aspect-[4/5] w-full overflow-hidden rounded-2xl text-start shadow-card outline-none transition-[transform,box-shadow] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                            on ? "scale-[0.96] shadow-none ring-[3px] ring-primary" : "hover:-translate-y-0.5",
                          )}
                        >
                          {img && isSafeUrl(img) ? (
                            <img src={img} alt="" loading="lazy" className={cn("absolute inset-0 size-full object-cover transition-transform duration-500", !on && "group-hover/dish:scale-105")} />
                          ) : (
                            <span className="souk-hatch absolute inset-0 grid place-items-center text-muted-foreground">
                              <span className="flex flex-col items-center gap-1 text-[0.6875rem]"><ImageOff className="size-5" />{t("no_photo_name_only")}</span>
                            </span>
                          )}
                          <span aria-hidden className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-[#261c1a]/85 via-[#261c1a]/35 to-transparent" />
                          <span className="absolute inset-x-0 bottom-0 p-2.5">
                            <span className="block truncate text-sm font-semibold text-[#fbf5e9]">{i.name}</span>
                          </span>
                          <span className={cn("absolute end-2 top-2 grid size-7 place-items-center rounded-full border-2 transition-colors", on ? "border-primary bg-primary text-primary-foreground" : "border-[#fbf5e9]/90 bg-[#261c1a]/25 text-transparent backdrop-blur-sm")}>
                            <Check className="size-4" strokeWidth={3} />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {/* The tray: what goes into the oven, and how much of today's allowance it spends. */}
      <AnimatePresence>
        {picked.size > 0 && (
          <motion.div
            initial={{ y: 48, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 48, opacity: 0 }}
            transition={{ duration: 0.45, ease: EASE }}
            className="fixed inset-x-3 bottom-3 z-30 mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-3 rounded-3xl border border-border bg-card/95 p-3 shadow-[0_24px_48px_-20px_rgb(38_28_26/0.55)] backdrop-blur-md sm:p-3.5 md:inset-x-6"
          >
            <div className="flex -space-x-3 ps-1 rtl:space-x-reverse" aria-hidden>
              <AnimatePresence initial={false}>
                {tray.map((i) => {
                  const img = primaryImage(i)?.url;
                  return (
                    <motion.span key={i.id} layout initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={{ duration: 0.35, ease: EASE }} className="grid size-10 place-items-center overflow-hidden rounded-full border-2 border-card bg-[var(--souk-bin)] text-muted-foreground">
                      {img && isSafeUrl(img) ? <img src={img} alt="" className="size-full object-cover" /> : <ImageOff className="size-4" />}
                    </motion.span>
                  );
                })}
              </AnimatePresence>
            </div>
            <div className="min-w-[10rem] flex-1 space-y-1.5">
              <p className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-semibold text-foreground">{t("n_selected", { n: picked.size })}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{cap === null ? t("no_cap") : t("of_allowance", { n: n(picked.size), cap: n(limit) })}</span>
              </p>
              <Meter value={limit ? picked.size / limit : 0} tone={picked.size >= limit ? "warning" : "usage"} label={t("bulk_generation")} thin />
            </div>
            <Button type="button" variant="primary" size="lg" disabled={bulk.isPending} onClick={run} className="w-full sm:w-auto">
              {bulk.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}
              {t("generate_n", { n: picked.size })}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
