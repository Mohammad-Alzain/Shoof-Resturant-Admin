/* eslint-disable @typescript-eslint/no-explicit-any */
import type { TFunction } from "i18next";
import { z } from "zod";
import { FieldTypes } from "@/components/common/Fields/Enums/Field";
import { strOrNull } from "@/helpers/body";
import type { IRestaurant } from "@/modules/shared/core/restaurant";

/**
 * The profile, landing-page and language fields of the restaurant form (guide §4 `UpdateRestaurantDto`). `PUT`
 * replaces every field, so all of them travel with each save.
 */

export const LANGUAGES = ["en", "ar"] as const;

const coordinate = (v: unknown) => (v === "" || v === null || v === undefined ? null : Number(String(v).replace(",", ".")));

export const profileState = (r: IRestaurant, bi: { en: Record<string, string>; ar: Record<string, string> }) => ({
  descriptionEn: bi.en.description,
  descriptionAr: bi.ar.description,
  addressEn: bi.en.address,
  addressAr: bi.ar.address,
  // Text, not number inputs: a coordinate may be negative.
  latitude: r.latitude ?? "",
  longitude: r.longitude ?? "",
  showOnLandingPage: r.showOnLandingPage ?? false,
  supportedLanguages: r.supportedLanguages?.length ? r.supportedLanguages : [...LANGUAGES],
  defaultLanguage: r.defaultLanguage ?? "en",
});

/** The whole form's schema: the page's own fields plus these, with the rules that span two fields. */
export const profileSchema = (t: TFunction, own: z.ZodRawShape) =>
  z
    .object({
      ...own,
      descriptionEn: z.string().max(2000).optional().nullable(),
      descriptionAr: z.string().max(2000).optional().nullable(),
      addressEn: z.string().max(500).optional().nullable(),
      addressAr: z.string().max(500).optional().nullable(),
      latitude: z.any().optional(),
      longitude: z.any().optional(),
      showOnLandingPage: z.boolean().optional(),
      supportedLanguages: z.array(z.string()).optional().nullable(),
      defaultLanguage: z.string().optional().nullable(),
    })
    .superRefine((v: any, ctx) => {
      const lat = coordinate(v.latitude);
      const lng = coordinate(v.longitude);
      const bad = (n: number | null, max: number) => n !== null && !(Math.abs(n) <= max);
      if ((lat === null) !== (lng === null) || bad(lat, 90)) ctx.addIssue({ code: "custom", path: ["latitude"], message: t("coordinates_rule") });
      if (bad(lng, 180)) ctx.addIssue({ code: "custom", path: ["longitude"], message: t("coordinates_rule") });
      const offered: string[] = v.supportedLanguages?.length ? v.supportedLanguages : [...LANGUAGES];
      if (v.defaultLanguage && !offered.includes(v.defaultLanguage)) ctx.addIssue({ code: "custom", path: ["defaultLanguage"], message: t("default_language_rule") });
    });

export const profileBody = (v: any) => ({
  descriptionEn: strOrNull(v.descriptionEn),
  descriptionAr: strOrNull(v.descriptionAr),
  addressEn: strOrNull(v.addressEn),
  addressAr: strOrNull(v.addressAr),
  latitude: coordinate(v.latitude),
  longitude: coordinate(v.longitude),
  showOnLandingPage: !!v.showOnLandingPage,
  supportedLanguages: v.supportedLanguages ?? [],
  defaultLanguage: v.defaultLanguage ?? "",
});

export const profileFields = (t: TFunction) => {
  const languages = LANGUAGES.map((l) => ({ value: l, label: t(`lang_${l}`) }));
  return [
    { name: "descriptionEn", pairName: "descriptionAr", control: FieldTypes.bilingual, multiline: true, rows: 3, label: t("description") },
    { name: "addressEn", pairName: "addressAr", control: FieldTypes.bilingual, label: t("address") },
    { name: "latitude", control: FieldTypes.text, label: t("latitude"), placeholder: "33.5138" },
    { name: "longitude", control: FieldTypes.text, label: t("longitude"), placeholder: "36.2765" },
    { name: "supportedLanguages", control: FieldTypes.select, isMulti: true, label: t("supported_languages"), helpertext: t("supported_languages_hint"), options: languages },
    { name: "defaultLanguage", control: FieldTypes.select, label: t("default_language"), options: languages },
    { name: "showOnLandingPage", control: FieldTypes.switch, label: t("on_landing_page"), helpertext: t("landing_hint") },
  ];
};
