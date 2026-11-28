import { cn } from "@/lib/utils";
import { CopyButton } from "@/components/common/CopyButton";
import { can } from "@/modules/Auth/core/can";
import { Can } from "@/components/common/Can";
import { useMemo, useState } from "react";
import NiceModal from "@ebay/nice-modal-react";
import { motion } from "motion/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Download, ExternalLink, Loader2, Pencil, Plus, Printer, QrCode, Sparkles, Table2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { FieldTypes } from "@/components/common/Fields/Enums/Field";
import { confirmAction } from "@/components/common/Modal/ConfirmDialog";
import FormModal from "@/components/common/Modal/FormModal";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { isSafeUrl } from "@/helpers/url";
import { fetchAll } from "@/modules/shared/core/lookups";
import { useCurrentRestaurant } from "@/modules/shared/core/restaurant";
import { EmptyState, Meter, PageHead } from "@/modules/shared/ui/parts";
import { generateQr, tablesApi, type IQr, type ITable } from "../../core/api";
import { ListSearch, useListSearch, useMatchingIds } from "@/modules/shared/ui/ListSearch";
import { queryParam, setQueryParams } from "@/helpers/query";

const EASE = [0.16, 1, 0.3, 1] as const;

const download = async (url: string, name: string) => {
  try {
    const blob = await (await fetch(url)).blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.png`;
    a.click();
    URL.revokeObjectURL(a.href);
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
};

/**
 * A printable sheet of table tents, drawn like the ones on screen: the restaurant's name on a burgundy crown, the code,
 * the table's name large and a line telling the guest what to do. The browser's print dialog does the rest.
 */
const printSheet = (cards: { label: string; image: string }[], restaurant: string, cta: string, dir: "rtl" | "ltr") => {
  const w = window.open("", "_blank", "noopener,noreferrer,width=900,height=700");
  if (!w) return;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
  w.document.write(`<!doctype html><html dir="${dir}"><meta charset="utf-8"><title>${esc(restaurant)}</title><style>
    @page{margin:12mm}body{font-family:"IBM Plex Sans Arabic","IBM Plex Sans",system-ui,sans-serif;margin:0;color:#261c1a}
    .g{display:grid;grid-template-columns:repeat(auto-fill,minmax(62mm,1fr));gap:8mm}
    .c{border:1.5px solid #e3d6c6;border-radius:5mm;overflow:hidden;text-align:center;break-inside:avoid;background:#fffdf8}
    .h{background:#541f2d;color:#fbf5e9;font-weight:600;font-size:11pt;padding:3mm 4mm}
    .c img{width:44mm;height:44mm;margin:5mm auto 2mm;display:block}
    .c b{display:block;font-size:20pt;line-height:1.2}.c small{display:block;color:#6e5d58;font-size:9pt;margin:1.5mm 0 5mm}
  </style><div class="g">${cards
    .filter((c) => /^https?:\/\//i.test(c.image) || c.image.startsWith("/"))
    .map((c) => `<div class="c"><div class="h">${esc(restaurant)}</div><img src="${esc(c.image)}" alt=""><b>${esc(c.label)}</b><small>${esc(cta)}</small></div>`)
    .join("")}</div><script>window.onload=()=>setTimeout(()=>window.print(),400)</scr` + `ipt></html>`);
  w.document.close();
};

/** Where a QR leads: the full menu URL, opened in a new tab and copyable. Anything that is not http(s) stays plain text. */
function MenuLink({ url }: { url: string }) {
  const { t } = useTranslation();
  const safe = /^https?:\/\//i.test(url) && isSafeUrl(url);
  return (
    <span className="flex min-w-0 max-w-full items-center gap-1.5">
      {safe ? (
        <a href={url} target="_blank" rel="noreferrer" title={t("open_menu")} className="inline-flex min-w-0 items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline">
          <ExternalLink className="size-3.5 shrink-0" />
          <bdi dir="ltr" className="truncate">{url.replace(/^https?:\/\//, "")}</bdi>
        </a>
      ) : (
        <bdi dir="ltr" className="truncate text-sm text-muted-foreground">{url}</bdi>
      )}
      <CopyButton value={url} label={t("menu_link")} />
    </span>
  );
}

/** The tent itself: the object that stands on the guest's table. A table without a code shows the empty slot and the way to make one. */
function Tent({ label, restaurant, qr, cta, off, children }: { label: string; restaurant: string; qr?: IQr; cta: string; off?: boolean; children?: React.ReactNode }) {
  const img = qr?.imageUrl && isSafeUrl(qr.imageUrl) ? qr.imageUrl : null;
  return (
    <div className={cn("table-tent", off && "is-off")}>
      <div className="table-tent-card">
        <p className="truncate bg-primary px-3 py-2 text-center text-xs font-semibold text-primary-foreground">{restaurant}</p>
        <div className="flex flex-col items-center px-4 pb-4 pt-3.5">
          {img ? (
            <img src={img} alt="" className="size-32 rounded-md bg-white p-1.5" />
          ) : (
            <span className="table-tent-empty grid size-32 place-items-center rounded-md">{children ?? <QrCode className="size-8 text-muted-foreground" />}</span>
          )}
          <p className="mt-3 max-w-full truncate text-center font-display text-xl font-semibold leading-tight text-foreground">{label}</p>
          <p className="mt-0.5 text-center text-[0.6875rem] text-muted-foreground">{cta}</p>
        </div>
      </div>
    </div>
  );
}

const STATUSES = ["", "active", "inactive"] as const;

/** Tables, each with its QR code as a printable table tent; the general QR (no table) opens the whole menu. QR codes cannot be edited or deleted. */
export default function TablesPage() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const { restaurant } = useCurrentRestaurant();
  const rid = restaurant?.id ?? "";
  const name = restaurant?.name ?? "";
  const dir = i18n.dir() as "rtl" | "ltr";
  const cta = t("tent_scan_cta");
  const tables = useQuery({ queryKey: ["tables", "all", rid], queryFn: () => fetchAll<ITable>("tables", rid ? { restaurantId: rid } : {}) });
  const qrs = useQuery({ queryKey: ["qr-codes", "all", rid], queryFn: () => fetchAll<IQr>("qr-codes", rid ? { restaurantId: rid } : {}) });
  const [busy, setBusy] = useState<string>("");
  const search = useListSearch();
  const [status, setStatus] = useState<(typeof STATUSES)[number]>(() => STATUSES.find((s) => s === queryParam("status")) ?? "");
  const pickStatus = (next: (typeof STATUSES)[number]) => {
    setQueryParams({ status: next });
    setStatus(next);
  };
  const matches = useMatchingIds("tables", search.term, rid ? { restaurantId: rid } : {}, status ? { isActive: status === "active" } : {});
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["tables"] });
    qc.invalidateQueries({ queryKey: ["qr-codes"] });
  };
  const qrOf = useMemo(() => new Map((qrs.data ?? []).filter((q) => q.tableId).map((q) => [q.tableId as string, q])), [qrs.data]);
  const general = (qrs.data ?? []).find((q) => !q.tableId);

  const make = useMutation({
    mutationFn: (tableId: string | null) => {
      setBusy(tableId ?? "general");
      return generateQr(rid, tableId);
    },
    onSuccess: refresh,
    onSettled: () => setBusy(""),
  });

  const all = tables.data ?? [];
  const missing = all.filter((tb) => !qrOf.has(tb.id));
  const withQr = all.length - missing.length;
  const activeCount = all.filter((tb) => tb.isActive).length;
  /** One code after another (the server makes them one at a time); the tents fill in as each arrives. */
  const makeMissing = useMutation({
    mutationFn: async () => {
      let done = 0;
      for (const tb of missing) {
        setBusy(tb.id);
        try {
          await generateQr(rid, tb.id);
          done++;
          qc.invalidateQueries({ queryKey: ["qr-codes"] });
        } catch {
          /* the error was already shown; carry on with the next table */
        }
      }
      return done;
    },
    onSuccess: (n) => {
      refresh();
      if (n) toast.success(t("tents_generated", { n }));
    },
    onSettled: () => setBusy(""),
  });

  const add = () =>
    NiceModal.show(FormModal, {
      title: t("add_table"),
      initialState: { label: "" },
      validationSchema: z.object({ label: z.string().trim().min(1, t("field_required")).max(50) }),
      fields: [{ name: "label", control: FieldTypes.text, label: t("table_label"), required: true }],
      query: () => tablesApi.useCreate(),
      valuesBody: (v: any) => ({ restaurantId: rid, label: v.label.trim() }),
      onDone: refresh,
    });
  const rename = (tb: ITable) =>
    NiceModal.show(FormModal, {
      title: t("edit"),
      initialState: { label: tb.label, isActive: tb.isActive },
      validationSchema: z.object({ label: z.string().trim().min(1, t("field_required")).max(50), isActive: z.boolean() }),
      fields: [
        { name: "label", control: FieldTypes.text, label: t("table_label"), required: true },
        { name: "isActive", control: FieldTypes.switch, label: t("active") },
      ],
      query: () => tablesApi.useUpdate(tb.id),
      valuesBody: (v: any) => ({ label: v.label.trim(), isActive: !!v.isActive }),
      onDone: refresh,
    });
  const remove = async (tb: ITable) => {
    if (!(await confirmAction({ title: t("delete_confirm_title"), subject: tb.label, description: t("delete_irreversible"), confirmText: t("delete"), danger: true }))) return;
    await tablesApi.remove(tb.id);
    refresh();
  };
  // The switch and its label answer at once, from the same value; a failed save puts both back.
  const toggle = useMutation({
    mutationFn: ({ tb, on }: { tb: ITable; on: boolean }) => tablesApi.update({ id: tb.id, body: { label: tb.label, isActive: on } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["tables"] });
      await qc.invalidateQueries({ queryKey: ["qr-codes"] });
    },
  });
  const isOn = (tb: ITable) => (toggle.isPending && toggle.variables?.tb.id === tb.id ? toggle.variables.on : tb.isActive);
  const shown = all.filter((tb) => (!matches || matches.has(tb.id)) && (!status || isOn(tb) === (status === "active")));

  const allQr = [...(general?.imageUrl ? [{ label: t("general_qr_short"), image: general.imageUrl }] : []), ...all.flatMap((tb) => (qrOf.get(tb.id)?.imageUrl ? [{ label: tb.label, image: qrOf.get(tb.id)!.imageUrl as string }] : []))];
  const n = (v: number) => v.toLocaleString(i18n.language);
  const working = make.isPending || makeMissing.isPending;

  return (
    <section className="space-y-7">
      <PageHead
        title={t("tables_qr")}
        description={t("tables_desc")}
        actions={
          <>
            <Button type="button" variant="outline" disabled={allQr.length === 0} onClick={() => printSheet(allQr, name, cta, dir)}>
              <Printer />
              {t("print_all_tents", { n: n(allQr.length) })}
            </Button>
            <Can permission="Tables.Add">
              <Button type="button" variant="primary" disabled={!rid} onClick={add}>
                <Plus />
                {t("add_table")}
              </Button>
            </Can>
          </>
        }
      />

      {/* The door sign: the general code, larger, with where it leads. Beside it the floor's state in one hairline ledger. */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5 rounded-3xl border border-border bg-card p-5 shadow-card sm:flex-row sm:items-center sm:p-6">
          <div className="w-44 shrink-0 self-center">
            <Tent label={t("general_qr_short")} restaurant={name} qr={general} cta={cta}>
              <Can permission="QrCodes.Add">
                <Button type="button" variant="primary" size="sm" disabled={working || !rid} onClick={() => make.mutate(null)}>
                  {busy === "general" ? <Loader2 className="animate-spin" /> : <QrCode />}
                  {t("generate_qr")}
                </Button>
              </Can>
            </Tent>
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-foreground">{t("general_qr")}</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">{t("general_qr_desc")}</p>
            </div>
            {general?.targetUrl && <MenuLink url={general.targetUrl} />}
            {general?.imageUrl && (
              <div className="flex flex-wrap gap-2 pt-1">
                <Button type="button" variant="outline" size="sm" onClick={() => download(general.imageUrl!, "menu-qr")}><Download />{t("download")}</Button>
                <Button type="button" variant="outline" size="sm" onClick={() => printSheet([{ label: t("general_qr_short"), image: general.imageUrl! }], name, cta, dir)}><Printer />{t("print")}</Button>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-card">
          <dl className="grid flex-1 grid-cols-3">
            {[
              [t("tables_count"), all.length, undefined],
              [t("tables_with_qr"), withQr, all.length],
              [t("tables_active"), activeCount, all.length],
            ].map(([label, v, of], i) => (
              <div key={i} className="flex min-w-0 flex-col justify-center gap-2.5 border-s border-border p-4 first:border-s-0 sm:p-5">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="flex items-baseline gap-1.5 font-display text-[1.75rem] font-semibold leading-none tabular-nums text-foreground">
                  {tables.isLoading ? <Skeleton className="h-7 w-10" /> : n(v as number)}
                  {of !== undefined && !tables.isLoading && <span className="font-sans text-xs font-normal text-muted-foreground">{t("of_n", { n: n(of as number) })}</span>}
                </dd>
                {of !== undefined && <Meter value={(of as number) ? (v as number) / (of as number) : 0} label={label as string} thin />}
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-border px-4 py-3 sm:px-5">
            <p className="text-sm text-muted-foreground">{missing.length ? t("tents_missing", { n: n(missing.length) }) : all.length ? t("tents_all_ready") : t("no_tables_hint")}</p>
            {missing.length > 0 && (
              <Can permission="QrCodes.Add">
                <Button type="button" variant="primary" size="sm" disabled={working || !rid} onClick={() => makeMissing.mutate()}>
                  {makeMissing.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}
                  {t("generate_missing_qr", { n: n(missing.length) })}
                </Button>
              </Can>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ListSearch value={search.text} onChange={search.setText} />
        <div role="radiogroup" aria-label={t("status")} className="inline-flex rounded-full border border-border bg-muted/60 p-0.5">
          {STATUSES.map((s) => (
            <button
              key={s || "all"}
              type="button"
              role="radio"
              aria-checked={status === s}
              onClick={() => pickStatus(s)}
              className={cn("rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", status === s ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              {t(s || "all")}
            </button>
          ))}
        </div>
      </div>

      {tables.isLoading ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] gap-x-5 gap-y-8">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-80 rounded-2xl" />)}</div>
      ) : all.length === 0 ? (
        <EmptyState icon={Table2} title={t("no_tables")} hint={t("no_tables_hint")} />
      ) : shown.length === 0 ? (
        <EmptyState icon={Table2} title={t("no_search_results")} hint={t("no_search_results_hint")} />
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] gap-x-5 gap-y-8">
          {shown.map((tb, i) => {
            const qr = qrOf.get(tb.id);
            const on = isOn(tb);
            return (
              <motion.li key={tb.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE, delay: Math.min(i * 0.045, 0.4) }} className="group/tent flex flex-col gap-3">
                <Tent label={tb.label} restaurant={name} qr={qr} cta={cta} off={!on}>
                  <Can permission="QrCodes.Add" fallback={<QrCode className="size-8 text-muted-foreground" />}>
                    <Button type="button" variant="outline" size="sm" disabled={working} onClick={() => make.mutate(tb.id)}>
                      {busy === tb.id ? <Loader2 className="animate-spin" /> : <QrCode />}
                      {t("generate_qr")}
                    </Button>
                  </Can>
                </Tent>
                <div className="flex items-center justify-between gap-1 px-1">
                  <label className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                    <Switch checked={on} disabled={!can("Tables.Edit") || toggle.isPending} onCheckedChange={(v) => toggle.mutate({ tb, on: v })} aria-label={`${t("active")}: ${tb.label}`} />
                    <span className="truncate">{on ? t("active") : t("inactive")}</span>
                  </label>
                  <span className="flex items-center">
                    {qr?.imageUrl && (
                      <>
                        <Button type="button" variant="ghost" size="icon" aria-label={`${t("download")}: ${tb.label}`} onClick={() => download(qr.imageUrl!, tb.label)}><Download className="size-4" /></Button>
                        <Button type="button" variant="ghost" size="icon" aria-label={`${t("print")}: ${tb.label}`} onClick={() => printSheet([{ label: tb.label, image: qr.imageUrl! }], name, cta, dir)}><Printer className="size-4" /></Button>
                      </>
                    )}
                    <Can permission="Tables.Edit"><Button type="button" variant="ghost" size="icon" aria-label={`${t("edit")}: ${tb.label}`} onClick={() => rename(tb)}><Pencil className="size-4" /></Button></Can>
                    <Can permission="Tables.Delete"><Button type="button" variant="ghost" size="icon" aria-label={`${t("delete")}: ${tb.label}`} onClick={() => remove(tb)} className="hover:text-destructive"><Trash2 className="size-4" /></Button></Can>
                  </span>
                </div>
              </motion.li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">{t("qr_note")}</p>
    </section>
  );
}
