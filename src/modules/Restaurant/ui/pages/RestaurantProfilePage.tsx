import { can } from "@/modules/Auth/core/can";
import { Can } from "@/components/common/Can";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Clock, Coins, Globe2, Mail, Palette, Phone } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import FormBuilder from "@/components/common/FormBuilder";
import { FieldTypes } from "@/components/common/Fields/Enums/Field";
import { Skeleton } from "@/components/ui/skeleton";
import { strOrNull } from "@/helpers/body";
import { isSafeUrl } from "@/helpers/url";
import { http } from "@/Api/httpClient";
import { fetchAll, getBilingual, useCurrencies } from "@/modules/shared/core/lookups";
import { useCurrentRestaurant, type IRestaurant } from "@/modules/shared/core/restaurant";
import { FilePickButton, PageHead } from "@/modules/shared/ui/parts";
import { DEFAULT_THEME, uploadRestaurantLogo, type ITheme } from "../../core/api";
import { profileBody, profileFields, profileSchema, profileState } from "../components/ProfileFields";

interface ICountry {
  id: string;
  isoCode: string;
  nameEn: string;
  nameAr?: string | null;
  timeZoneId: string;
}

/**
 * The restaurant's identity: names, logo, currency and country (the country sets the time zone). Restaurants are created
 * by Shoof, not here. The page opens on the sign guests see at the top of the menu, in the active day theme's colours.
 */
export default function RestaurantProfilePage() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const { restaurant, loading } = useCurrentRestaurant();
  const currencies = useCurrencies();
  const countries = useQuery({ queryKey: ["countries", "all"], staleTime: 30 * 60_000, queryFn: () => fetchAll<ICountry>("countries") });
  const themes = useQuery({ queryKey: ["menu-themes", "all", restaurant?.id], enabled: !!restaurant, queryFn: () => fetchAll<ITheme>("menu-themes", { restaurantId: restaurant!.id }) });
  const bi = useQuery({ queryKey: ["restaurants", "bilingual", restaurant?.id, restaurant?.name, restaurant?.description, restaurant?.address], enabled: !!restaurant, queryFn: () => getBilingual<IRestaurant>("restaurants", restaurant!.id, ["name", "description", "address"]) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["restaurants"] });
  const save = useMutation({ mutationFn: (body: unknown) => http.put(`restaurants/${restaurant?.id}`, body) });

  if (loading || !restaurant || bi.isLoading || !currencies.data || !countries.data)
    return (
      <div className="space-y-6">
        <Skeleton className="h-16 max-w-md rounded-xl" />
        <Skeleton className="h-64 rounded-3xl" />
        <Skeleton className="h-96 rounded-3xl" />
      </div>
    );
  const ar = i18n.language.startsWith("ar");
  const country = countries.data.find((c) => c.id === restaurant.countryId);
  const zone = country?.timeZoneId ?? restaurant.timeZoneId;
  const countryName = country ? (ar && country.nameAr ? country.nameAr : country.nameEn) : restaurant.countryName;
  const day = (themes.data ?? []).find((th) => th.isActive && th.themeMode === 0) ?? DEFAULT_THEME;
  const logo = restaurant.logoUrl && isSafeUrl(restaurant.logoUrl) ? restaurant.logoUrl : null;

  const facts = [
    { icon: Globe2, label: t("country"), value: countryName || "—" },
    { icon: Clock, label: t("time_zone"), value: zone || "—", ltr: true },
    { icon: Coins, label: t("currency"), value: restaurant.currencyIsoCode || "—", ltr: true },
    { icon: Mail, label: t("contact_email"), value: restaurant.contactEmail || t("contact_email_owners"), ltr: !!restaurant.contactEmail },
    { icon: Phone, label: t("contact_phone"), value: restaurant.contactPhone || "—", ltr: true },
  ];

  return (
    <section className="space-y-7">
      <PageHead title={t("restaurant_profile")} description={t("profile_desc")} />

      {/* The sign: how the restaurant's name and logo open its menu. */}
      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-card">
        <div className="relative isolate px-6 pb-8 pt-10 text-center sm:px-10" style={{ background: day.headerBackgroundColor ?? undefined, color: day.headerTextColor ?? undefined }}>
          <span aria-hidden className="pointer-events-none absolute inset-0 -z-10 opacity-[0.07]" style={{ backgroundImage: "radial-gradient(currentColor 1px, transparent 1.2px)", backgroundSize: "14px 14px" }} />
          {logo ? (
            <img src={logo} alt="" className="mx-auto size-24 rounded-[1.75rem] object-cover shadow-[0_14px_30px_-14px_rgb(0_0_0/0.6)] ring-4 ring-current/15" />
          ) : (
            <span className="mx-auto grid size-24 place-items-center rounded-[1.75rem] bg-current/15 font-display text-4xl font-bold ring-4 ring-current/10">{restaurant.name.charAt(0).toUpperCase()}</span>
          )}
          <p className="mt-4 text-balance font-display text-3xl font-semibold leading-tight sm:text-[2.5rem]" style={{ fontFamily: day.headerFooterFontFamily ? `"${day.headerFooterFontFamily}", "IBM Plex Sans Arabic", sans-serif` : undefined }}>{restaurant.name}</p>
          <p className="mt-2 text-xs opacity-75">{t("sign_note")}</p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <Can permission="Restaurants.Edit">
              <FilePickButton accept=".jpg,.jpeg,.png,.webp" label={logo ? t("change_logo") : t("upload_logo")} onPick={(f) => uploadRestaurantLogo(restaurant.id, f).then(() => { refresh(); toast.success(t("success_update")); })} size="sm" className="border-current/30 bg-transparent text-current hover:bg-current/10" />
            </Can>
            <Link to={"/dashboard/restaurant/themes" as never} className="inline-flex h-8 items-center gap-1.5 rounded-[10px] px-3 text-xs font-medium text-current underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current">
              <Palette className="size-3.5" />
              {t("change_menu_colours")}
            </Link>
          </div>
        </div>
        <dl className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5">
          {facts.map(({ icon: Icon, label, value, ltr }) => (
            <div key={label} className="-mb-px -ms-px flex min-w-0 flex-col gap-1.5 border-b border-s border-border p-4 sm:p-5">
              <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3.5" />{label}</dt>
              <dd className="truncate text-sm font-medium text-foreground">{ltr ? <bdi dir="ltr">{value}</bdi> : value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="rounded-3xl border border-border bg-card p-5 shadow-card sm:p-7">
          <h2 className="mb-5 text-base font-semibold text-foreground">{t("restaurant_details")}</h2>
          <fieldset disabled={!can("Restaurants.Edit")} className="m-0 min-w-0 border-0 p-0">
            <FormBuilder
              query={() => save}
              initialState={{ nameEn: bi.data!.en.name, nameAr: bi.data!.ar.name, contactEmail: restaurant.contactEmail ?? "", contactPhone: restaurant.contactPhone ?? "", currencyId: restaurant.currencyId, countryId: restaurant.countryId, ...profileState(restaurant, bi.data!) }}
              validationSchema={profileSchema(t, { nameEn: z.string().min(1, t("field_required")).max(200), nameAr: z.string().max(200).optional().nullable(), contactEmail: z.union([z.literal(""), z.string().trim().email(t("contact_email_invalid"))]).optional().nullable(), contactPhone: z.string().max(50, t("phone_too_long")).optional().nullable(), currencyId: z.string().min(1, t("field_required")), countryId: z.string().min(1, t("field_required")) })}
              valuesBody={(v: any) => ({ nameEn: v.nameEn, nameAr: strOrNull(v.nameAr), logoUrl: restaurant.logoUrl ?? null, contactEmail: strOrNull(v.contactEmail), contactPhone: strOrNull(v.contactPhone), currencyId: String(v.currencyId), countryId: String(v.countryId), ...profileBody(v) })}
              refreshOnSubmit={false}
              buttonText={t("save")}
              onSuccessFunction={() => {
                refresh();
                toast.success(t("success_update"));
              }}
              fields={[
                { name: "nameEn", pairName: "nameAr", control: FieldTypes.bilingual, label: t("name"), required: true },
                { name: "contactEmail", control: FieldTypes.text, label: t("contact_email"), helpertext: t("contact_email_hint") },
                { name: "contactPhone", control: FieldTypes.text, label: t("contact_phone") },
                { name: "currencyId", control: FieldTypes.select, label: t("currency"), required: true, options: currencies.data.map((c) => ({ value: c.id, label: `${c.isoCode} · ${c.displayName}` })) },
                { name: "countryId", control: FieldTypes.select, label: t("country"), required: true, helpertext: t("country_sets_time_zone"), options: countries.data.map((c) => ({ value: c.id, label: ar && c.nameAr ? c.nameAr : c.nameEn })) },
                ...profileFields(t),
              ]}
            />
          </fieldset>
        </div>
        <aside className="space-y-3 rounded-3xl border border-dashed border-border p-5 text-sm leading-relaxed text-muted-foreground">
          <p className="font-medium text-foreground">{t("profile_where_title")}</p>
          <p>{t("profile_where_name")}</p>
          <p>{t("profile_where_currency")}</p>
          <p>{t("profile_where_email")}</p>
        </aside>
      </div>
    </section>
  );
}
