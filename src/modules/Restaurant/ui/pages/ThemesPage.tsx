import { Can } from "@/components/common/Can";
import { useState } from "react";
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Check, Loader2, Moon, Palette, Pencil, Plus, Sun, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { confirmAction } from "@/components/common/Modal/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { getDirection } from "@/Translation/i18n";
import { cn } from "@/lib/utils";
import { fetchAll } from "@/modules/shared/core/lookups";
import { useRestaurantId } from "@/modules/shared/core/restaurant";
import { EmptyState, FilePickButton, PageHead } from "@/modules/shared/ui/parts";
import { useCurrentRestaurant } from "@/modules/shared/core/restaurant";
import { useMenuData } from "@/modules/Dashboard/ui/components/SufraMap";
import { primaryImage } from "@/modules/Menu/core/api";
import { isSafeUrl } from "@/helpers/url";
import { createContext, useContext, useMemo } from "react";
import { activateTheme, DEFAULT_THEME, LOGO_POSITIONS, themesApi, THEME_MODES, TRANSITIONS, uploadThemeImage, type ITheme } from "../../core/api";

const FONTS = ["Inter", "IBM Plex Sans", "IBM Plex Sans Arabic", "Cairo", "Tajawal", "Poppins", "Playfair Display", "Montserrat", "Lora", "Roboto"];

const DEFAULT = DEFAULT_THEME;

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const EASE = [0.16, 1, 0.3, 1] as const;

/** WCAG contrast of two hex colours (1 to 21), or null when either is missing or unreadable. */
const contrast = (a?: string | null, b?: string | null): number | null => {
  const lum = (h?: string | null) => {
    if (!h || !HEX.test(h)) return null;
    const x = h.length === 4 ? h.slice(1).split("").map((c) => c + c).join("") : h.slice(1);
    const [r, g, bl] = [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [la, lb] = [lum(a), lum(b)];
  if (la === null || lb === null) return null;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

/** Starting palettes: one tap sets every colour; the name, fonts and images stay as they are. */
type Colours = Pick<ITheme, "menuBackgroundColor" | "headerBackgroundColor" | "headerTextColor" | "footerBackgroundColor" | "footerTextColor" | "categoryBackgroundColor" | "categoryTextColor" | "subCategoryBackgroundColor" | "subCategoryTextColor" | "itemBackgroundColor" | "itemTextColor">;
const PRESETS: { key: string; mode: number; c: Colours }[] = [
  { key: "preset_shoof", mode: 0, c: { menuBackgroundColor: "#FBF5E9", headerBackgroundColor: "#541F2D", headerTextColor: "#FBF5E9", footerBackgroundColor: "#261C1A", footerTextColor: "#FBF5E9", categoryBackgroundColor: "#E9DDCF", categoryTextColor: "#261C1A", subCategoryBackgroundColor: "#F3E7D6", subCategoryTextColor: "#261C1A", itemBackgroundColor: "#FFFFFF", itemTextColor: "#261C1A" } },
  { key: "preset_olive", mode: 0, c: { menuBackgroundColor: "#F4F1E6", headerBackgroundColor: "#3F5B3A", headerTextColor: "#FFFFFF", footerBackgroundColor: "#2B3B28", footerTextColor: "#F4F1E6", categoryBackgroundColor: "#DCE5C8", categoryTextColor: "#1F2A1C", subCategoryBackgroundColor: "#ECEFDF", subCategoryTextColor: "#1F2A1C", itemBackgroundColor: "#FFFFFF", itemTextColor: "#1F2A1C" } },
  { key: "preset_sea", mode: 0, c: { menuBackgroundColor: "#F2F6F7", headerBackgroundColor: "#16465B", headerTextColor: "#FFFFFF", footerBackgroundColor: "#0E2F3D", footerTextColor: "#E4EEF1", categoryBackgroundColor: "#D3E5EC", categoryTextColor: "#0E2F3D", subCategoryBackgroundColor: "#E6F0F3", subCategoryTextColor: "#0E2F3D", itemBackgroundColor: "#FFFFFF", itemTextColor: "#13262E" } },
  { key: "preset_saffron", mode: 0, c: { menuBackgroundColor: "#FFF8EC", headerBackgroundColor: "#9A5418", headerTextColor: "#FFFFFF", footerBackgroundColor: "#4A2A10", footerTextColor: "#FFF1DC", categoryBackgroundColor: "#F6DFC0", categoryTextColor: "#3B220D", subCategoryBackgroundColor: "#FBEBD5", subCategoryTextColor: "#3B220D", itemBackgroundColor: "#FFFFFF", itemTextColor: "#2E1C0C" } },
  { key: "preset_night", mode: 1, c: { menuBackgroundColor: "#1A1311", headerBackgroundColor: "#261C1A", headerTextColor: "#E9DDCF", footerBackgroundColor: "#130D0C", footerTextColor: "#E9DDCF", categoryBackgroundColor: "#3A2A26", categoryTextColor: "#F3E9DC", subCategoryBackgroundColor: "#2A201E", subCategoryTextColor: "#F3E9DC", itemBackgroundColor: "#251B19", itemTextColor: "#F3E9DC" } },
  { key: "preset_charcoal", mode: 1, c: { menuBackgroundColor: "#121417", headerBackgroundColor: "#1C2026", headerTextColor: "#F2C14E", footerBackgroundColor: "#0B0D10", footerTextColor: "#C9CED6", categoryBackgroundColor: "#2A2F37", categoryTextColor: "#F5F6F8", subCategoryBackgroundColor: "#20242B", subCategoryTextColor: "#E1E4E9", itemBackgroundColor: "#1A1D22", itemTextColor: "#F5F6F8" } },
];

function ColorField({ label, value, onChange }: { label: string; value?: string | null; onChange: (v: string) => void }) {
  const ok = !value || HEX.test(value);
  return (
    <label className="flex flex-col gap-2 text-xs font-medium text-muted-foreground">
      {label}
      <span className="flex items-center gap-2">
        <input type="color" value={value && HEX.test(value) && value.length === 7 ? value : "#000000"} onChange={(e) => onChange(e.target.value.toUpperCase())} aria-label={label} className="size-10 shrink-0 cursor-pointer rounded-lg border border-input bg-background p-0.5" />
        <Input dir="ltr" value={value ?? ""} maxLength={20} onChange={(e) => onChange(e.target.value)} aria-invalid={!ok} className="h-10 font-mono text-xs" />
      </span>
    </label>
  );
}

function FontField({ label, value, onChange }: { label: string; value?: string | null; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-2 text-xs font-medium text-muted-foreground">
      {label}
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value)} className="block h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground">
        {FONTS.map((f) => (
          <option key={f}>{f}</option>
        ))}
      </select>
    </label>
  );
}

/** What the miniature menus show: this restaurant's name and, when it has them, its own first category and dishes. */
interface Sample {
  restaurant: string;
  logo?: string | null;
  category: string;
  sub: string;
  dishes: { name: string; price: string; photo?: string }[];
}
const SampleContext = createContext<Sample | null>(null);

function useSample(): Sample {
  const { t, i18n } = useTranslation();
  const { restaurant } = useCurrentRestaurant();
  const data = useMenuData(restaurant?.id);
  return useMemo(() => {
    const cats = data.data?.categories ?? [];
    const items = data.data?.items ?? [];
    const tops = cats.filter((c) => !c.parentCategoryId).sort((a, b) => a.displayOrder - b.displayOrder);
    // the first category with photographed dishes makes the most honest sample
    const photographed = (id: string) => items.filter((i) => i.menuCategoryId === id && primaryImage(i));
    const cat = tops.find((c) => photographed(c.id).length >= 2) ?? tops[0];
    const sub = cat ? cats.find((c) => c.parentCategoryId === cat.id) : undefined;
    const picked = cat ? [...new Set([...photographed(cat.id), ...items.filter((i) => i.menuCategoryId === cat.id)])].slice(0, 3) : [];
    const price = (v: number, iso?: string | null) => `${v.toLocaleString(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${iso ?? ""}`.trim();
    return {
      restaurant: restaurant?.name || t("sample_restaurant"),
      logo: restaurant?.logoUrl,
      category: cat?.name ?? t("sample_category"),
      sub: sub?.name ?? t("sample_subcategory"),
      dishes: picked.length
        ? picked.map((i) => ({ name: i.name, price: price(i.price, i.currencyIsoCode), photo: primaryImage(i)?.url }))
        : [{ name: t("sample_dish_1"), price: price(9.5) }, { name: t("sample_dish_2"), price: price(7.25) }],
    };
  }, [data.data, restaurant, t, i18n.language]);
}

/** A miniature of the public menu in the theme's colours and fonts, redrawn on every change; `small` for the catalogue. */
function Preview({ th, small }: { th: Partial<ITheme>; small?: boolean }) {
  const sample = useContext(SampleContext);
  const { i18n } = useTranslation();
  if (!sample) return null;
  const f = (x?: string | null) => (x ? { fontFamily: `"${x}", "IBM Plex Sans Arabic", sans-serif` } : undefined);
  const logoUrl = th.headerLogoUrl ?? sample.logo;
  const logo = (
    <span className="grid size-7 shrink-0 place-items-center overflow-hidden rounded-lg bg-current/15 text-[0.625rem] font-bold">
      {logoUrl && isSafeUrl(logoUrl) ? <img src={logoUrl} alt="" className="size-7 object-cover" /> : sample.restaurant.charAt(0)}
    </span>
  );
  const pos = th.headerLogoPosition ?? 1;
  const dishes = small ? sample.dishes.slice(0, 2) : sample.dishes;
  const bg = th.menuBackgroundImageUrl && isSafeUrl(th.menuBackgroundImageUrl) ? `url(${th.menuBackgroundImageUrl})` : undefined;
  return (
    <div
      dir={i18n.dir()}
      className={cn("mx-auto w-full overflow-hidden border-[#261c1a] shadow-[0_24px_40px_-26px_rgb(38_28_26/0.6)] ring-1 ring-white/10", small ? "max-w-[13.5rem] rounded-[1.4rem] border-[5px]" : "max-w-[19rem] rounded-[1.9rem] border-[7px]")}
      style={{ background: th.menuBackgroundColor ?? "#fff", backgroundImage: bg, backgroundSize: "cover" }}
    >
      <div
        dir="ltr"
        className={cn("flex items-center gap-2 px-3 py-3", pos === 1 ? "flex-col justify-center gap-1.5 py-3.5" : "justify-between", pos === 2 && "flex-row-reverse")}
        style={{ background: th.headerBackgroundColor ?? undefined, color: th.headerTextColor ?? undefined, ...f(th.headerFooterFontFamily) }}
      >
        {logo}
        <span dir="auto" className="max-w-full truncate text-sm font-semibold">{sample.restaurant}</span>
        {pos === 1 ? null : <span className="size-7" />}
      </div>
      <div className={cn("space-y-2.5", small ? "p-2.5" : "p-3")}>
        <div className="truncate rounded-lg px-3 py-2 text-sm font-semibold" style={{ background: th.categoryBackgroundColor ?? undefined, color: th.categoryTextColor ?? undefined, ...f(th.categoryFontFamily) }}>{sample.category}</div>
        {!small && <div className="truncate rounded-md px-3 py-1.5 text-xs font-medium" style={{ background: th.subCategoryBackgroundColor ?? undefined, color: th.subCategoryTextColor ?? undefined, ...f(th.subCategoryFontFamily) }}>{sample.sub}</div>}
        {dishes.map((d) => (
          <div key={d.name} className="flex items-center gap-2.5 rounded-xl p-2 shadow-sm" style={{ background: th.itemBackgroundColor ?? undefined, color: th.itemTextColor ?? undefined, ...f(th.itemFontFamily) }}>
            {d.photo && isSafeUrl(d.photo) ? <img src={d.photo} alt="" className={cn("shrink-0 rounded-lg object-cover", small ? "size-9" : "size-12")} /> : <span className={cn("shrink-0 rounded-lg bg-current/10", small ? "size-9" : "size-12")} />}
            <span className="min-w-0 flex-1 truncate text-[0.8125rem] font-medium">{d.name}</span>
            <bdi className="shrink-0 text-xs font-semibold tabular-nums">{d.price}</bdi>
          </div>
        ))}
      </div>
      <div className="truncate px-3 py-2.5 text-center text-[0.6875rem]" style={{ background: th.footerBackgroundColor ?? undefined, color: th.footerTextColor ?? undefined, ...f(th.headerFooterFontFamily) }}>© {sample.restaurant}</div>
    </div>
  );
}

/** A part of the menu and its colours. With a background / text pair it says when the text would be hard to read (WCAG AA, 4.5:1). */
function Group({ title, pair, children }: { title: string; pair?: [string | null | undefined, string | null | undefined]; children: React.ReactNode }) {
  const { t, i18n } = useTranslation();
  const ratio = pair ? contrast(pair[0], pair[1]) : null;
  const weak = ratio !== null && ratio < 4.5;
  return (
    <fieldset className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <legend className="flex items-center gap-2 px-1 text-sm font-semibold text-foreground">
        {title}
        {ratio !== null && (
          <span
            title={t("contrast_hint")}
            className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.6875rem] font-medium tabular-nums", weak ? "bg-warning/12 text-warning" : "bg-muted text-muted-foreground")}
          >
            {weak && <AlertTriangle className="size-3" aria-hidden />}
            {weak ? t("contrast_weak") : t("contrast_ok")}
            <bdi dir="ltr">{ratio.toLocaleString(i18n.language, { maximumFractionDigits: 1 })}:1</bdi>
          </span>
        )}
      </legend>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

const ThemeEditor = NiceModal.create(({ theme, restaurantId }: { theme?: ITheme; restaurantId: string }) => {
  const modal = useModal();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [th, setTh] = useState<Partial<ITheme>>(theme ?? DEFAULT);
  const sample = useSample();
  const set = (k: keyof ITheme) => (v: string | number) => setTh((s) => ({ ...s, [k]: v }));
  const refresh = () => qc.invalidateQueries({ queryKey: ["menu-themes"] });
  const bad = [th.menuBackgroundColor, th.headerBackgroundColor, th.headerTextColor, th.footerBackgroundColor, th.footerTextColor, th.categoryBackgroundColor, th.categoryTextColor, th.subCategoryBackgroundColor, th.subCategoryTextColor, th.itemBackgroundColor, th.itemTextColor].some((c) => c && !HEX.test(c));

  const save = useMutation({
    mutationFn: async () => {
      const { id: _id, restaurantId: _r, themeMode, isActive: _a, ...rest } = th as ITheme;
      void _id; void _r; void _a;
      return theme ? themesApi.update({ id: theme.id, body: rest }) : themesApi.create({ ...rest, restaurantId, themeMode } as never);
    },
    onSuccess: (r) => {
      refresh();
      toast.success(t(theme ? "success_update" : "success_add"));
      if (!theme) setTh(r);
      else modal.hide();
      if (!theme) modal.hide();
    },
  });
  const img = (kind: "background-image" | "header-logo") => (f: File) => {
    if (!theme) return void toast.info(t("save_first"));
    uploadThemeImage(theme.id, kind, f).then((r) => { setTh((s) => ({ ...s, ...(kind === "header-logo" ? { headerLogoUrl: r.headerLogoUrl } : { menuBackgroundImageUrl: r.menuBackgroundImageUrl }) })); refresh(); });
  };

  return (
    <Sheet open={modal.visible} onOpenChange={(o) => !o && modal.hide()}>
      <SheetContent dir={getDirection()} side="right" className="w-full gap-0 p-0 sm:max-w-5xl">
        <SheetHeader className="border-b border-border px-6 py-4 pe-14 text-start">
          <SheetTitle className="flex items-center gap-2.5 text-base"><span aria-hidden className="h-5 w-1 rounded-full bg-terracotta" />{theme ? t("edit_theme") : t("add_theme")}</SheetTitle>
          <SheetDescription className="sr-only">{t("themes")}</SheetDescription>
        </SheetHeader>
        <SampleContext.Provider value={sample}>
        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-h-0 space-y-4 overflow-y-auto px-6 py-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-2 text-xs font-medium text-muted-foreground">
                {t("name")} *
                <Input value={th.name ?? ""} maxLength={200} onChange={(e) => set("name")(e.target.value)} className="h-10" />
              </label>
              <label className="flex flex-col gap-2 text-xs font-medium text-muted-foreground">
                {t("theme_mode")}
                <select disabled={!!theme} value={th.themeMode} onChange={(e) => set("themeMode")(Number(e.target.value))} className="block h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground disabled:opacity-60">
                  {THEME_MODES.map((m, i) => <option key={m} value={i}>{t(`mode_${m.toLowerCase()}`)}</option>)}
                </select>
              </label>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">{t("start_from_palette")}</p>
              <div className="flex flex-wrap gap-2">
                {PRESETS.filter((p) => p.mode === (th.themeMode ?? 0)).map((p) => {
                  const on = (Object.keys(p.c) as (keyof Colours)[]).every((k) => (th[k] ?? "").toString().toUpperCase() === p.c[k]);
                  return (
                    <button
                      key={p.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setTh((cur) => ({ ...cur, ...p.c }))}
                      className={cn("inline-flex items-center gap-2 rounded-full border py-1 pe-3 ps-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "border-primary bg-primary/8 text-foreground" : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground")}
                    >
                      <span aria-hidden className="flex overflow-hidden rounded-full border border-black/10">
                        {[p.c.headerBackgroundColor, p.c.categoryBackgroundColor, p.c.menuBackgroundColor].map((c, i) => <span key={i} className="h-5 w-2.5" style={{ background: c ?? undefined }} />)}
                      </span>
                      {t(p.key)}
                      {on && <Check className="size-3.5 text-primary" />}
                    </button>
                  );
                })}
              </div>
            </div>
            <Group title={t("theme_menu")}>
              <ColorField label={t("bg_color")} value={th.menuBackgroundColor} onChange={set("menuBackgroundColor")} />
              <div className="flex flex-col gap-2 text-xs font-medium text-muted-foreground">{t("bg_image")}<div><FilePickButton accept=".jpg,.jpeg,.png,.webp" label={t("upload")} onPick={img("background-image")} size="sm" /></div></div>
            </Group>
            <Group title={t("theme_header")} pair={[th.headerBackgroundColor, th.headerTextColor]}>
              <ColorField label={t("bg_color")} value={th.headerBackgroundColor} onChange={set("headerBackgroundColor")} />
              <ColorField label={t("text_color")} value={th.headerTextColor} onChange={set("headerTextColor")} />
              <label className="flex flex-col gap-2 text-xs font-medium text-muted-foreground">{t("logo_position")}
                <select value={th.headerLogoPosition} onChange={(e) => set("headerLogoPosition")(Number(e.target.value))} className="block h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground">
                  {LOGO_POSITIONS.map((p, i) => <option key={p} value={i}>{t(`pos_${p.toLowerCase()}`)}</option>)}
                </select>
              </label>
              <div className="flex flex-col gap-2 text-xs font-medium text-muted-foreground">{t("header_logo")}<div><FilePickButton accept=".jpg,.jpeg,.png,.webp" label={t("upload")} onPick={img("header-logo")} size="sm" /></div></div>
            </Group>
            <Group title={t("theme_footer")} pair={[th.footerBackgroundColor, th.footerTextColor]}>
              <ColorField label={t("bg_color")} value={th.footerBackgroundColor} onChange={set("footerBackgroundColor")} />
              <ColorField label={t("text_color")} value={th.footerTextColor} onChange={set("footerTextColor")} />
            </Group>
            <Group title={t("category")} pair={[th.categoryBackgroundColor, th.categoryTextColor]}>
              <ColorField label={t("bg_color")} value={th.categoryBackgroundColor} onChange={set("categoryBackgroundColor")} />
              <ColorField label={t("text_color")} value={th.categoryTextColor} onChange={set("categoryTextColor")} />
            </Group>
            <Group title={t("subcategory")} pair={[th.subCategoryBackgroundColor, th.subCategoryTextColor]}>
              <ColorField label={t("bg_color")} value={th.subCategoryBackgroundColor} onChange={set("subCategoryBackgroundColor")} />
              <ColorField label={t("text_color")} value={th.subCategoryTextColor} onChange={set("subCategoryTextColor")} />
            </Group>
            <Group title={t("item")} pair={[th.itemBackgroundColor, th.itemTextColor]}>
              <ColorField label={t("bg_color")} value={th.itemBackgroundColor} onChange={set("itemBackgroundColor")} />
              <ColorField label={t("text_color")} value={th.itemTextColor} onChange={set("itemTextColor")} />
            </Group>
            <Group title={t("theme_fonts")}>
              <FontField label={t("font_header")} value={th.headerFooterFontFamily} onChange={set("headerFooterFontFamily")} />
              <FontField label={t("category")} value={th.categoryFontFamily} onChange={set("categoryFontFamily")} />
              <FontField label={t("subcategory")} value={th.subCategoryFontFamily} onChange={set("subCategoryFontFamily")} />
              <FontField label={t("item")} value={th.itemFontFamily} onChange={set("itemFontFamily")} />
              <label className="flex flex-col gap-2 text-xs font-medium text-muted-foreground sm:col-span-2">{t("page_transition")}
                <select value={th.pageTransitionEffect} onChange={(e) => set("pageTransitionEffect")(Number(e.target.value))} className="block h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground">
                  {TRANSITIONS.map((p, i) => <option key={p} value={i}>{t(`trans_${p.toLowerCase()}`)}</option>)}
                </select>
              </label>
            </Group>
          </div>
          <aside className="hidden border-s border-border bg-muted/40 p-5 lg:block">
            <p className="mb-3 text-center text-xs font-semibold text-muted-foreground">{t("live_preview")}</p>
            <div className="sticky top-5"><Preview th={th} /></div>
          </aside>
        </div>
        </SampleContext.Provider>
        <div className="flex items-center justify-end gap-2 border-t border-border px-6 py-3">
          <Button type="button" variant="outline" onClick={() => modal.hide()}>{t("cancel")}</Button>
          <Button type="button" variant="primary" disabled={!th.name?.trim() || bad || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" />}
            {t("save")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
});

/**
 * Each restaurant can own many themes, but only one Light and one Dark theme is active (published to the menu) at a time.
 * The page reads that way: the two places on the menu first (day and night), each showing the theme guests see now; then
 * every theme as the menu it would make, with the way to put it on.
 */
export default function ThemesPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const restaurantId = useRestaurantId();
  const sample = useSample();
  const q = useQuery({ queryKey: ["menu-themes", "all", restaurantId], queryFn: () => fetchAll<ITheme>("menu-themes", restaurantId ? { restaurantId } : {}) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["menu-themes"] });
  const act = useMutation({ mutationFn: (id: string) => activateTheme(id), onSuccess: () => { refresh(); toast.success(t("theme_activated")); } });
  const themes = q.data ?? [];

  const activate = async (th: ITheme) => {
    if (await confirmAction({ title: t("activate_theme_q"), description: t("activate_theme_hint"), confirmText: t("activate"), neutral: true } as never)) act.mutate(th.id);
  };
  const remove = async (th: ITheme) => {
    if (!(await confirmAction({ title: t("delete_confirm_title"), subject: th.name, description: t("delete_irreversible"), confirmText: t("delete"), danger: true }))) return;
    await themesApi.remove(th.id);
    refresh();
  };
  const open = (theme?: ITheme) => NiceModal.show(ThemeEditor, { theme, restaurantId });

  const slots = [
    { mode: 0, icon: Sun, title: t("slot_day"), hint: t("slot_day_hint") },
    { mode: 1, icon: Moon, title: t("slot_night"), hint: t("slot_night_hint") },
  ];

  const editButtons = (th: ITheme) => (
    <>
      <Can permission="MenuThemes.Edit"><Button type="button" variant="ghost" size="icon" aria-label={`${t("edit")}: ${th.name}`} onClick={() => open(th)}><Pencil className="size-4" /></Button></Can>
      {!th.isActive && <Can permission="MenuThemes.Delete"><Button type="button" variant="ghost" size="icon" aria-label={`${t("delete")}: ${th.name}`} onClick={() => remove(th)} className="hover:text-destructive"><Trash2 className="size-4" /></Button></Can>}
    </>
  );

  return (
    <SampleContext.Provider value={sample}>
      <section className="space-y-8">
        <PageHead
          title={t("themes")}
          description={t("themes_desc")}
          actions={
            <Can permission="MenuThemes.Add">
              <Button type="button" variant="primary" disabled={!restaurantId} onClick={() => open()}>
                <Plus />
                {t("add_theme")}
              </Button>
            </Can>
          }
        />

        {q.isLoading ? (
          <div className="grid gap-5 md:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-[30rem] rounded-3xl" />)}</div>
        ) : themes.length === 0 ? (
          <EmptyState icon={Palette} title={t("no_themes")} hint={t("no_themes_hint")} />
        ) : (
          <>
            {/* The stand: what guests see now, by day and by night. */}
            <div className="grid gap-5 md:grid-cols-2">
              {slots.map(({ mode, icon: Icon, title, hint }) => {
                const th = themes.find((x) => x.isActive && x.themeMode === mode);
                return (
                  <article key={mode} className={cn("theme-stand relative overflow-hidden rounded-3xl border border-border", mode === 1 ? "is-night" : "is-day")}>
                    <div className="flex items-start justify-between gap-3 p-5 pb-0">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-card/80 text-foreground shadow-sm"><Icon className="size-5" /></span>
                        <div className="min-w-0">
                          <h2 className="text-base font-semibold text-foreground">{title}</h2>
                          <p className="truncate text-sm text-muted-foreground">{th ? th.name : hint}</p>
                        </div>
                      </div>
                      {th && <span className="flex shrink-0 items-center rounded-xl bg-card/80 p-0.5 shadow-sm">{editButtons(th)}</span>}
                    </div>
                    <div className="px-5 pb-6 pt-5">
                      {th ? (
                        <motion.div key={th.id} initial={{ opacity: 0, y: 16, rotate: mode ? 1.5 : -1.5 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ duration: 0.7, ease: EASE }}>
                          <Preview th={th} />
                        </motion.div>
                      ) : (
                        <div className="mx-auto grid h-[26rem] max-w-[19rem] place-items-center rounded-[1.9rem] border-2 border-dashed border-input bg-card/40 p-6 text-center text-sm text-muted-foreground">
                          {t("slot_empty")}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Every theme, as the menu it would make. */}
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-foreground">{t("all_themes_n", { n: themes.length })}</h2>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(15.5rem,1fr))] gap-5">
                {themes.map((th, i) => (
                  <motion.li
                    key={th.id}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, ease: EASE, delay: Math.min(i * 0.05, 0.4) }}
                    className={cn("group/theme flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card", th.isActive ? "border-primary/50" : "border-border")}
                  >
                    <button type="button" onClick={() => open(th)} aria-label={`${t("edit")}: ${th.name}`} className="block bg-muted/50 px-4 pb-0 pt-5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                      <div className="h-56 overflow-hidden transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/theme:-translate-y-1.5">
                        <Preview th={th} small />
                      </div>
                    </button>
                    <div className="flex items-center gap-2 border-t border-border px-4 py-3">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-foreground">{th.name}</span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                          {th.themeMode === 1 ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />}
                          {t(th.themeMode === 1 ? "mode_dark" : "mode_light")}
                        </span>
                      </span>
                      {th.isActive ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-success/12 px-2.5 py-1 text-xs font-medium text-success"><Check className="size-3.5" />{t("on_the_menu")}</span>
                      ) : (
                        <Can permission="MenuThemes.Activate">
                          <Button type="button" variant="outline" size="sm" disabled={act.isPending} onClick={() => activate(th)}>{t("put_on_menu")}</Button>
                        </Can>
                      )}
                      <span className="flex">{editButtons(th)}</span>
                    </div>
                  </motion.li>
                ))}
              </ul>
            </div>
          </>
        )}
      </section>
    </SampleContext.Provider>
  );
}
