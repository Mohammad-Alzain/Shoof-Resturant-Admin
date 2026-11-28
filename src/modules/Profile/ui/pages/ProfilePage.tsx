import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Check, Crown, Loader2, Mail, Store } from "lucide-react";
import { cn } from "@/lib/utils";
import { myRoles } from "@/modules/Auth/core/permissions";
import { useCurrentRestaurant } from "@/modules/shared/core/restaurant";
import { PageHead } from "@/modules/shared/ui/parts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { parseApiError } from "@/Api/httpClient";
import { AuthField } from "@/modules/Auth/ui/components/AuthField";
import { useChangeMyPassword, useMe, useUpdateMe } from "../../core/hooks";
import useAuthStore from "@/modules/Auth/core/store/AuthStore";

function ProfileForm() {
  const { t } = useTranslation();
  const fetchProfile = useAuthStore((s) => s.fetchProfile);
  const me = useMe();
  const save = useUpdateMe();
  const isPrimary = false;

  const schema = z.object({
    fullName: z.string().trim().min(1, t("field_required")).max(200),
    email: z.string().email(t("invalid_email")),
    phoneNumber: z.string().max(30).optional().nullable(),
  });
  type Values = z.infer<typeof schema>;
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (me.data) reset({ fullName: me.data.fullName ?? me.data.name ?? "", email: me.data.email, phoneNumber: me.data.phoneNumber ?? "" });
  }, [me.data, reset]);

  const onSubmit = async (v: Values) => {
    try {
      // Email is read-only except for the primary SuperAdmin.
      await save.mutateAsync({ fullName: v.fullName, phoneNumber: v.phoneNumber?.trim() || null });
      toast.success(t("success_request"));
      await fetchProfile();
      reset(v);
    } catch (error) {
      const { fieldErrors } = parseApiError(error);
      Object.entries(fieldErrors).forEach(([k, m]) => setError(k as keyof Values, { message: m[0] }));
    }
  };

  if (me.isLoading) return <Skeleton className="h-40 w-full" />;

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      <AuthField label={t("full_name")} error={errors.fullName?.message} {...register("fullName")} />
      <AuthField label={t("phone")} dir="ltr" className="text-start" error={errors.phoneNumber?.message} {...register("phoneNumber")} />
      <AuthField label={t("email")} type="email" readOnly={!isPrimary} aria-readonly={!isPrimary} error={errors.email?.message} {...register("email")} />
      <Button type="submit" variant="primary" disabled={isSubmitting || !isDirty}>
        {isSubmitting && <Loader2 className="animate-spin" />}
        {t("save")}
      </Button>
    </form>
  );
}

function PasswordForm() {
  const { t } = useTranslation();
  const applySession = useAuthStore((s) => s.applySession);
  const change = useChangeMyPassword();
  const schema = z
    .object({
      currentPassword: z.string().min(1, t("field_required")),
      newPassword: z.string().min(8, t("password_min_length", { count: 8 })),
      confirm: z.string(),
    })
    .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: t("passwords_do_not_match") });
  type Values = z.infer<typeof schema>;
  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { currentPassword: "", newPassword: "", confirm: "" } });
  const [next, confirm, current] = watch(["newPassword", "confirm", "currentPassword"]);
  const checks = [
    { ok: next.length >= 8, label: t("pw_rule_length") },
    { ok: /[A-Za-z\u0600-\u06FF]/.test(next) && /\d/.test(next), label: t("pw_rule_mix") },
    { ok: !!next && next !== current, label: t("pw_rule_new") },
    { ok: !!next && next === confirm, label: t("pw_rule_match") },
  ];

  const onSubmit = async ({ currentPassword, newPassword }: Values) => {
    try {
      // The reply carries a fresh token pair: replace both.
      const reply = await change.mutateAsync({ currentPassword, newPassword });
      applySession({ ...reply, mustChangePassword: false });
      // a new token pair is a new session: read its roles and permissions again, as sign-in does
      await useAuthStore.getState().fetchProfile();
      toast.success(t("password_changed"));
      reset();
    } catch (error) {
      const { fieldErrors } = parseApiError(error);
      Object.entries(fieldErrors).forEach(([k, m]) => setError(k as keyof Values, { message: m[0] }));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      <AuthField label={t("current_password")} type="password" autoComplete="current-password" error={errors.currentPassword?.message} {...register("currentPassword")} />
      <AuthField label={t("new_password")} type="password" autoComplete="new-password" error={errors.newPassword?.message} {...register("newPassword")} />
      <AuthField label={t("confirm_new_password")} type="password" autoComplete="new-password" error={errors.confirm?.message} {...register("confirm")} />
      <ul className="grid gap-1.5 sm:grid-cols-2" aria-live="polite">
        {checks.map((c) => (
          <li key={c.label} className={cn("flex items-center gap-2 text-xs transition-colors", c.ok ? "text-success" : "text-muted-foreground")}>
            <span className={cn("grid size-4 shrink-0 place-items-center rounded-full border transition-colors", c.ok ? "border-success bg-success text-white" : "border-input")}>{c.ok && <Check className="size-2.5" strokeWidth={3} />}</span>
            {c.label}
          </li>
        ))}
      </ul>
      <Button type="submit" variant="primary" disabled={isSubmitting || !current || !checks[0].ok || !checks[3].ok}>
        {isSubmitting && <Loader2 className="animate-spin" />}
        {t("change_password")}
      </Button>
    </form>
  );
}

/** Who is signed in: the person, their roles and the restaurant they work in. */
function IdentityCard() {
  const me = useMe();
  const auth = useAuthStore((st) => st.auth);
  const { restaurant } = useCurrentRestaurant();
  const name = me.data?.fullName ?? me.data?.name ?? "";
  const roles = myRoles(auth ?? undefined);
  const initials = name.trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
  return (
    <aside className="overflow-hidden rounded-3xl border border-border bg-card shadow-card lg:sticky lg:top-4">
      <div className="relative bg-[#541f2d] px-6 pb-14 pt-6 text-[#fbf5e9] dark:bg-[#2e1a1f]">
        <span aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.08]" style={{ backgroundImage: "radial-gradient(currentColor 1px, transparent 1.2px)", backgroundSize: "14px 14px" }} />
        <p className="relative flex items-center gap-2 text-xs opacity-80"><Store className="size-3.5" />{restaurant?.name ?? "—"}</p>
      </div>
      <div className="relative -mt-10 space-y-4 px-6 pb-6">
        <span aria-hidden className="grid size-20 place-items-center rounded-3xl border-4 border-card bg-[var(--souk-bin)] font-display text-2xl font-semibold text-primary shadow-card">{initials || "·"}</span>
        <div className="space-y-1">
          <p className="truncate font-display text-xl font-semibold text-foreground">{me.isLoading ? <Skeleton className="h-6 w-40" /> : name || "—"}</p>
          <p className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground"><Mail className="size-3.5 shrink-0" /><bdi dir="ltr" className="truncate">{me.data?.email ?? auth?.user?.email ?? "—"}</bdi></p>
        </div>
        {roles.length > 0 && (
          <div className="flex flex-wrap gap-1.5 border-t border-dashed border-border pt-4">
            {roles.map((r) => (
              <span key={r} className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium", r.toLowerCase() === "owner" ? "bg-primary/10 text-primary" : "bg-muted text-foreground")}>
                {r.toLowerCase() === "owner" && <Crown className="size-3" />}
                {r}
              </span>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

export default function ProfilePage() {
  const { t } = useTranslation();
  return (
    <section className="space-y-7">
      <PageHead title={t("my_profile")} description={t("my_profile_desc")} />
      <div className="grid items-start gap-6 lg:grid-cols-[19rem_minmax(0,1fr)]">
        <IdentityCard />
        <div className="space-y-6">
          <div className="rounded-3xl border border-border bg-card p-6 shadow-card sm:p-7">
            <h2 className="mb-5 text-base font-semibold text-foreground">{t("personal_details")}</h2>
            <ProfileForm />
          </div>
          <div className="rounded-3xl border border-border bg-card p-6 shadow-card sm:p-7">
            <h2 className="mb-1 text-base font-semibold text-foreground">{t("change_password")}</h2>
            <p className="mb-5 text-sm text-muted-foreground">{t("change_password_desc")}</p>
            <PasswordForm />
          </div>
        </div>
      </div>
    </section>
  );
}
