import { Can } from "@/components/common/Can";
import NiceModal from "@ebay/nice-modal-react";
import { motion } from "motion/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { z } from "zod";
import { FieldTypes } from "@/components/common/Fields/Enums/Field";
import { confirmAction } from "@/components/common/Modal/ConfirmDialog";
import FormModal from "@/components/common/Modal/FormModal";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { isSafeUrl } from "@/helpers/url";
import { cn } from "@/lib/utils";
import { useHasPermission } from "@/hooks/useHasPermission";
import { fetchAll } from "@/modules/shared/core/lookups";
import { useRestaurantId } from "@/modules/shared/core/restaurant";
import { Meter, PageHead } from "@/modules/shared/ui/parts";
import { PLATFORMS, socialApi, type ISocialLink } from "../../core/api";
import { PLATFORM_HUE, PlatformIcon } from "../components/PlatformIcon";

const EASE = [0.16, 1, 0.3, 1] as const;

/** What a guest would recognise: "@name" for profile links, the number for WhatsApp, else the address without its scheme. */
const handleOf = (url: string, platform: string) => {
  try {
    const u = new URL(url);
    const first = u.pathname.split("/").filter(Boolean)[0];
    if (platform === "WhatsApp" && first) return `+${first.replace(/\D/g, "")}`;
    if (first) return first.startsWith("@") ? first : `@${first}`;
    return u.host.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** One link per platform per restaurant: every platform has its place on the wall, linked or waiting to be. */
export default function SocialPage() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const restaurantId = useRestaurantId();
  const { hasPermission } = useHasPermission();
  const q = useQuery({ queryKey: ["restaurant-social-links", restaurantId], queryFn: () => fetchAll<ISocialLink>("restaurant-social-links", restaurantId ? { restaurantId } : {}) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["restaurant-social-links"] });
  const byPlatform = new Map((q.data ?? []).map((l) => [l.platform, l]));
  const urlRule = z.string().trim().url(t("invalid_url")).max(500).refine((v) => /^https?:\/\//i.test(v), t("invalid_url"));
  const linked = byPlatform.size;
  const n = (v: number) => v.toLocaleString(i18n.language);

  const add = (platform: number) =>
    NiceModal.show(FormModal, {
      title: t("link_platform", { p: PLATFORMS[platform] }),
      initialState: { url: "" },
      validationSchema: z.object({ url: urlRule }),
      fields: [{ name: "url", control: FieldTypes.text, label: t("url"), required: true, placeholder: "https://" }],
      query: () => socialApi.useCreate(),
      valuesBody: (v: any) => ({ restaurantId, platform, url: v.url.trim() }),
      onDone: refresh,
    });
  const edit = (l: ISocialLink) =>
    NiceModal.show(FormModal, {
      title: PLATFORMS[l.platform],
      initialState: { url: l.url },
      validationSchema: z.object({ url: urlRule }),
      fields: [{ name: "url", control: FieldTypes.text, label: t("url"), required: true }],
      query: () => socialApi.useUpdate(l.id),
      valuesBody: (v: any) => ({ url: v.url.trim() }),
      onDone: refresh,
    });
  const remove = async (l: ISocialLink) => {
    if (!(await confirmAction({ title: t("delete_confirm_title"), subject: PLATFORMS[l.platform], description: t("delete_irreversible"), confirmText: t("delete"), danger: true }))) return;
    await socialApi.remove(l.id);
    refresh();
  };
  const canAdd = hasPermission("RestaurantSocialLinks.Add") && !!restaurantId;

  return (
    <section className="space-y-7">
      <PageHead title={t("social_links")} description={t("social_desc")}>
        {!q.isLoading && (
          <div className="flex max-w-xs items-center gap-3 pt-2">
            <span className="shrink-0 text-sm tabular-nums text-foreground">{t("social_linked_of", { n: n(linked), total: n(PLATFORMS.length) })}</span>
            <Meter value={linked / PLATFORMS.length} label={t("social_links")} thin />
          </div>
        )}
      </PageHead>

      {q.isLoading ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">{PLATFORMS.map((p) => <Skeleton key={p} className="h-40 rounded-2xl" />)}</div>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">
          {PLATFORMS.map((p, i) => {
            const l = byPlatform.get(i);
            const hue = PLATFORM_HUE[p];
            return (
              <motion.li
                key={p}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, ease: EASE, delay: i * 0.05 }}
                className={cn(
                  "group/plat relative flex min-h-40 flex-col rounded-2xl border p-4 transition-[border-color,box-shadow,background-color] duration-200",
                  l ? "border-border bg-card shadow-card" : "border-dashed border-input bg-transparent hover:bg-card/60",
                )}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={cn("grid size-12 shrink-0 place-items-center rounded-2xl transition-colors", l ? "text-white shadow-[0_8px_18px_-10px_var(--plat)]" : "border border-border bg-card")}
                    style={{ "--plat": hue, background: l ? hue : undefined, color: l ? undefined : hue } as React.CSSProperties}
                  >
                    <PlatformIcon name={p} className="size-6" />
                  </span>
                  <span className="min-w-0 flex-1 pt-0.5">
                    <span className="block font-semibold text-foreground">{p}</span>
                    {l ? (
                      <bdi dir="ltr" className="block truncate text-sm text-muted-foreground">{handleOf(l.url, p)}</bdi>
                    ) : (
                      <span className="block text-sm text-muted-foreground">{t("not_linked")}</span>
                    )}
                  </span>
                </div>

                <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                  {l ? (
                    <>
                      {isSafeUrl(l.url) ? (
                        <a href={l.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          <ExternalLink className="size-3.5" />
                          {t("open_link")}
                        </a>
                      ) : (
                        <span />
                      )}
                      <span className="flex">
                        <Can permission="RestaurantSocialLinks.Edit"><Button type="button" variant="ghost" size="icon" aria-label={`${t("edit")}: ${p}`} onClick={() => edit(l)}><Pencil className="size-4" /></Button></Can>
                        <Can permission="RestaurantSocialLinks.Delete"><Button type="button" variant="ghost" size="icon" aria-label={`${t("delete")}: ${p}`} onClick={() => remove(l)} className="hover:text-destructive"><Trash2 className="size-4" /></Button></Can>
                      </span>
                    </>
                  ) : canAdd ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => add(i)} className="w-full">
                      <Plus />
                      {t("link_platform", { p })}
                    </Button>
                  ) : null}
                </div>
              </motion.li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
