import { Can } from "@/components/common/Can";
import { useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Ban, Box, Check, ChevronLeft, Clock3, ExternalLink, Flame, ImageIcon, Layers, Loader2, X, Zap } from "lucide-react";
import { FieldTypes } from "@/components/common/Fields/Enums/Field";
import { ResourcePage, RowAction } from "@/components/common/ResourcePage";
import { http } from "@/Api/httpClient";
import { cn } from "@/lib/utils";
import { isSafeUrl } from "@/helpers/url";
import { queryParam, setQueryParams } from "@/helpers/query";
import { relativeTime, shortDate } from "@/modules/shared/core/format";
import { categoryPicker, itemPicker, restaurantPicker } from "@/modules/shared/core/pickers";
import { useRestaurantId } from "@/modules/shared/core/restaurant";
import { QuotaStrip } from "@/modules/shared/ui/parts";
import { useMenuData } from "@/modules/Dashboard/ui/components/SufraMap";
import { primaryImage } from "@/modules/Menu/core/api";
import { JobKind, JobStatus, ModelSource, jobsApi, useCancelJob, type IJob } from "../../core/api";
import { SOURCE_LABEL } from "../components/SourceSelect";

/** The pass, in the order a job moves through it. Cancelled is a way out, not a station. */
const STATIONS = [
  { status: JobStatus.Pending, key: "station_queued", icon: Clock3 },
  { status: JobStatus.Processing, key: "station_oven", icon: Flame },
  { status: JobStatus.Ready, key: "station_ready", icon: Check },
  { status: JobStatus.Failed, key: "station_failed", icon: X },
] as const;

/** How many jobs stand at each station (the list's own total, one tiny read per station); re-read while any is cooking. */
function useStationCounts(batchId?: string) {
  return useQuery({
    queryKey: ["model-generation-jobs", "stations", batchId ?? ""],
    queryFn: async () => {
      const counts = await Promise.all(
        STATIONS.map((s) =>
          http.get<{ totalCount?: number }>("model-generation-jobs", { params: { status: s.status, pageSize: 1, page: 1, ...(batchId ? { batchId } : {}) }, silent: true } as never).then((r) => r?.totalCount ?? 0).catch(() => null),
        ),
      );
      return Object.fromEntries(STATIONS.map((s, i) => [s.status, counts[i]])) as Record<number, number | null>;
    },
    refetchInterval: (q) => ((q.state.data?.[JobStatus.Processing] ?? 0) + (q.state.data?.[JobStatus.Pending] ?? 0) > 0 ? 10_000 : false),
  });
}

/** Where a job is on the pass, drawn as the four stations with the current one lit; a failure burns the last. */
function Track({ job }: { job: IJob }) {
  const { t } = useTranslation();
  const at = job.status === JobStatus.Pending ? 0 : job.status === JobStatus.Processing ? 1 : job.status === JobStatus.Cancelled ? -1 : 2;
  const failed = job.status === JobStatus.Failed;
  const steps = [t("station_queued"), t("station_oven"), failed ? t("station_failed") : t("station_ready")];
  if (job.status === JobStatus.Cancelled)
    return <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"><Ban className="size-3.5" />{t("val_cancelled")}</span>;
  return (
    <ol className="flex items-center" aria-label={steps[at]}>
      {steps.map((label, i) => {
        const done = i < at || (i === at && at === 2);
        const now = i === at;
        return (
          <li key={i} className="flex items-center">
            {i > 0 && <span aria-hidden className={cn("h-0.5 w-5 sm:w-7", i <= at ? (failed && i === 2 ? "bg-destructive/60" : "bg-primary/60") : "bg-border")} />}
            <span
              title={label}
              className={cn(
                "relative grid size-6 place-items-center rounded-full border text-[0.625rem]",
                now && failed ? "border-destructive bg-destructive text-white" : done ? "border-primary bg-primary text-primary-foreground" : now ? "border-primary bg-card text-primary" : "border-border bg-card text-muted-foreground",
              )}
            >
              {now && i === 1 ? <Loader2 className="size-3.5 animate-spin" /> : now && failed ? <X className="size-3.5" /> : done ? <Check className="size-3.5" /> : now && job.queuePosition ? <span className="font-semibold tabular-nums">{job.queuePosition}</span> : <span className="size-1.5 rounded-full bg-current" />}
              {now && i === 1 && <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-primary/25 motion-reduce:hidden" />}
            </span>
          </li>
        );
      })}
      <li className={cn("ms-2.5 whitespace-nowrap text-xs font-medium", failed ? "text-destructive" : at === 2 ? "text-success" : "text-foreground")}>
        {steps[at]}
        {job.status === JobStatus.Pending && job.queuePosition ? <span className="ms-1 font-normal text-muted-foreground">{t("queue_place", { n: job.queuePosition })}</span> : null}
      </li>
    </ol>
  );
}

/** Every 3D / AI photo job as a ticket on the pass: queued, in the oven, ready or failed, with why it failed. */
export default function JobsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const cancel = useCancelJob();
  const restaurantId = useRestaurantId();
  const menu = useMenuData(restaurantId);
  const photoOf = new Map((menu.data?.items ?? []).map((i) => [i.id, primaryImage(i)?.url]));
  // the batch link in a row (and notification deep links) change only the query string: follow it
  const batch = useRouterState({ select: (s) => (s.location.search as { batchId?: string }).batchId }) || undefined;
  const [station, setStation] = useState<string>(() => queryParam("status"));
  const counts = useStationCounts(batch);
  const pick = (status: number) => {
    const next = station === String(status) ? "" : String(status);
    setQueryParams({ status: next || null, page: null });
    setStation(next);
  };
  const n = (v: number) => v.toLocaleString(i18n.language);

  const pass = (
    <div className="space-y-4">
      {batch && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card px-4 py-3 text-sm shadow-card">
          <Layers className="size-4 text-primary" />
          <span className="text-foreground">{t("showing_batch")}</span>
          <bdi dir="ltr" className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">{batch.slice(0, 8)}</bdi>
          <Link to={"/dashboard/generation/jobs" as never} className="ms-auto inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline">{t("all_jobs")}<ChevronLeft className="size-4 ltr:rotate-180" /></Link>
        </div>
      )}
      <div role="group" aria-label={t("the_pass")} className="grid grid-cols-2 overflow-hidden rounded-3xl border border-border bg-card shadow-card md:grid-cols-4">
        {STATIONS.map(({ status, key, icon: Icon }, i) => {
          const on = station === String(status);
          const c = counts.data?.[status];
          const hot = status === JobStatus.Failed && !!c;
          const cooking = status === JobStatus.Processing && !!c;
          return (
            <button
              key={status}
              type="button"
              aria-pressed={on}
              onClick={() => pick(status)}
              className={cn(
                "group/station relative -mb-px -ms-px flex min-w-0 flex-col items-start gap-3 border-b border-s border-border p-4 text-start transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-5",
                on ? "bg-primary/[0.06]" : "hover:bg-muted/50",
              )}
            >
              {on && <span aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-primary" />}
              <span className="flex w-full items-center justify-between gap-2">
                <span className={cn("grid size-9 place-items-center rounded-xl", hot ? "bg-destructive/10 text-destructive" : cooking ? "bg-terracotta/12 text-terracotta" : "bg-muted text-muted-foreground")}>
                  <Icon className={cn("size-[18px]", cooking && "animate-pulse motion-reduce:animate-none")} />
                </span>
                {i < STATIONS.length - 1 && <ChevronLeft aria-hidden className="hidden size-4 text-border md:block ltr:rotate-180" />}
              </span>
              <span className="space-y-1">
                <span className={cn("block font-display text-[1.75rem] font-semibold leading-none tabular-nums", hot ? "text-destructive" : "text-foreground")}>
                  {c === undefined ? <span className="inline-block h-7 w-8 animate-pulse rounded bg-muted" /> : c === null ? "—" : n(c)}
                </span>
                <span className="block text-sm text-muted-foreground">{t(key)}</span>
              </span>
            </button>
          );
        })}
      </div>
      <QuotaStrip compact />
    </div>
  );

  return (
    <ResourcePage<IJob>
      key={`${batch ?? "all"}|${station}`}
      permissionGroup="ModelGenerationJobs"
      title="generation_jobs"
      description={t("jobs_desc")}
      api={jobsApi}
      defaultParams={batch ? { batchId: batch } : undefined}
      canCreate={false}
      canEdit={() => false}
      canDelete={() => false}
      belowTitle={pass}
      cardGridClassName="grid gap-2.5"
      renderCard={(j, { actions }) => {
        const photo = j.resultThumbnailUrl ?? photoOf.get(j.menuItemId);
        const failed = j.status === JobStatus.Failed;
        const KindIcon = j.kind === JobKind.Image ? ImageIcon : Box;
        return (
          <article className={cn("job-ticket group/job relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-3 rounded-2xl border bg-card p-3 pe-4 shadow-card lg:grid-cols-[minmax(13rem,1fr)_minmax(0,19rem)_9rem_auto]", failed ? "is-hot border-destructive/30" : "border-border")}>
            <button type="button" onClick={() => navigate({ to: `/dashboard/menu/items/${j.menuItemId}` as never })} className="col-span-2 flex min-w-0 items-center gap-3 rounded-xl text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:col-span-1">
              <span className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-[var(--souk-bin)]">
                {photo && isSafeUrl(photo) ? <img src={photo} alt="" loading="lazy" className="size-full object-cover" /> : <KindIcon className="absolute inset-0 m-auto size-5 text-muted-foreground" />}
                <span className="absolute bottom-1 end-1 grid size-5 place-items-center rounded-md bg-card/90 text-primary shadow-sm"><KindIcon className="size-3" /></span>
              </span>
              <span className="min-w-0">
                <span className="block truncate font-semibold text-foreground">{j.menuItemName ?? "—"}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {j.kind === JobKind.Image ? t("job_kind_image") : t("job_kind_model")}
                  {j.kind === JobKind.Model && <> · {t(SOURCE_LABEL[j.source ?? ModelSource.Auto])}</>}
                </span>
              </span>
            </button>

            <div className="col-span-2 flex min-w-0 flex-col gap-1.5 lg:col-span-1">
              <Track job={j} />
              {j.isLibraryMatch && <span className="inline-flex w-fit items-center gap-1 text-[0.6875rem] font-medium text-info"><Zap className="size-3" />{t("library_reused")}</span>}
            </div>

            <div className="flex min-w-0 flex-col text-xs">
              <span className="text-foreground">{shortDate(j.submittedAt ?? j.creationDateTime, i18n.language)}</span>
              <span className="text-muted-foreground">{j.finishedAt ? `${t("finished")} ${relativeTime(j.finishedAt, i18n.language)}` : relativeTime(j.submittedAt ?? j.creationDateTime, i18n.language)}</span>
            </div>

            <div className="flex shrink-0 items-center justify-end gap-2">
              {j.batchId && !batch && (
                <button type="button" onClick={() => navigate({ to: `/dashboard/generation/jobs?batchId=${j.batchId}` as never })} title={t("batch")} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[0.6875rem] text-muted-foreground hover:bg-muted hover:text-foreground">
                  <Layers className="size-3.5" />
                  <bdi dir="ltr" className="font-mono">{j.batchId.slice(0, 6)}</bdi>
                </button>
              )}
              {actions}
            </div>

            {failed && j.errorMessage && (
              <p className="col-span-full rounded-xl bg-destructive/[0.06] px-3 py-2 text-xs leading-relaxed text-destructive">
                {j.errorMessage}
                {j.retryCount > 0 && <span className="ms-1.5 text-muted-foreground">{t("retried_n", { n: j.retryCount })}</span>}
              </p>
            )}
          </article>
        );
      }}
      columns={[
        { header: "item", sortKey: "menuItemName", access: "menuItemName" },
        { header: "status", sortKey: "status", access: "status" },
        { header: "time", sortKey: "creationDateTime", access: "creationDateTime" },
      ]}
      filters={[
        { ...itemPicker({ name: "menuItemId", label: t("item") }) },
        {
          name: "status",
          control: FieldTypes.select,
          label: t("status"),
          options: [
            { value: 0, label: t("job_queued") },
            { value: 1, label: t("job_generating") },
            { value: 2, label: t("val_ready") },
            { value: 3, label: t("val_failed") },
            { value: 4, label: t("val_cancelled") },
          ],
        },
        { name: "kind", control: FieldTypes.select, label: t("job_kind"), options: [{ value: 0, label: t("job_kind_model") }, { value: 1, label: t("job_kind_image") }] },
        { ...restaurantPicker({ label: t("restaurant") }) },
        { ...categoryPicker({ name: "menuCategoryId", label: t("category") }) },
        { name: "batchId", control: FieldTypes.text, label: t("batch") },
        { name: "fromDate", control: FieldTypes.date, label: t("from_date") },
        { name: "toDate", control: FieldTypes.date, label: t("to_date") },
      ]}
      schema={() => undefined}
      initialState={() => ({})}
      fields={() => []}
      rowActions={(j) =>
        j.status === JobStatus.Pending ? (
          <Can permission="ModelGenerationJobs.Add">
            <RowAction label={t("cancel_job")} tone="danger" onClick={() => cancel.mutate(j.id)}>
              <Ban className="size-[17px]" />
            </RowAction>
          </Can>
        ) : (
          <RowAction label={t("open_item")} onClick={() => navigate({ to: `/dashboard/menu/items/${j.menuItemId}` as never })}>
            <ExternalLink className="size-[17px]" />
          </RowAction>
        )
      }
    />
  );
}
