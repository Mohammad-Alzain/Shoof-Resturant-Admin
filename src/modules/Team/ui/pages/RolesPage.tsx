import useAuthStore from "@/modules/Auth/core/store/AuthStore";
import { myRoles } from "@/modules/Auth/core/permissions";
import { Can } from "@/components/common/Can";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle, Box, Check, Coins, Crown, FolderTree, Globe, KeyRound, LayoutDashboard, LayoutGrid, Loader2, Lock, Palette,
  Plus, QrCode, Salad, Search, Share2, ShieldCheck, Sparkles, Store, Trash2, Users, UtensilsCrossed, Wheat,
} from "lucide-react";
import { toast } from "sonner";
import { confirmAction } from "@/components/common/Modal/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useHasPermission } from "@/hooks/useHasPermission";
import { fetchAll } from "@/modules/shared/core/lookups";
import { EmptyState, PageHead } from "@/modules/shared/ui/parts";
import { getPermissionCatalogue, getRole, rolesApi, type IAdminUser, type IRole } from "../../core/api";

type Icon = React.ComponentType<{ className?: string }>;

const GROUP_ICONS: Record<string, Icon> = {
  AdminUsers: Users, Roles: ShieldCheck, Restaurants: Store, MenuCategories: FolderTree, MenuItems: UtensilsCrossed,
  Ingredients: Wheat, MenuItemIngredients: Salad, MenuItem3DModels: Box, ModelGenerationJobs: Sparkles, QrCodes: QrCode,
  Tables: LayoutGrid, MenuThemes: Palette, RestaurantSocialLinks: Share2, Currencies: Coins, Countries: Globe, RestaurantDashboard: LayoutDashboard,
};

const ACTION_ORDER = ["View", "Add", "Edit", "Delete"];
const rank = (a: string) => ACTION_ORDER.indexOf(a) + 1 || 9;

/** `Group.Action` strings -> groups with their actions: built from the server's catalogue, never hard-coded. */
const parse = (catalogue: unknown) => {
  const out = new Map<string, string[]>();
  const list = Array.isArray(catalogue) ? (catalogue as { permissions?: unknown }[]) : [];
  for (const g of list) for (const p of Array.isArray(g?.permissions) ? (g.permissions as string[]) : []) {
    const i = p.indexOf(".");
    const group = i < 0 ? p : p.slice(0, i);
    const action = i < 0 ? "" : p.slice(i + 1);
    out.set(group, [...(out.get(group) ?? []), action]);
  }
  return [...out.entries()].map(([group, actions]) => ({ group, actions: actions.sort((a, b) => rank(a) - rank(b)) }));
};

/** The ledger's columns; any other action (Activate, …) sits as a chip under its row's name. */
const COLUMNS = ["View", "Add", "Edit", "Delete"] as const;
/** Rows are grouped the way the side menu is, so a role reads like the console it opens. */
const SECTION_OF: Record<string, string> = {
  MenuCategories: "nav_menu", MenuItems: "nav_menu", Ingredients: "nav_menu", MenuItemIngredients: "nav_menu",
  MenuItem3DModels: "nav_generation", ModelGenerationJobs: "nav_generation",
  Restaurants: "nav_restaurant", MenuThemes: "nav_restaurant", RestaurantSocialLinks: "nav_restaurant", Tables: "nav_restaurant", QrCodes: "nav_restaurant",
  AdminUsers: "nav_team", Roles: "nav_team",
};
const SECTION_ORDER = ["nav_menu", "nav_generation", "nav_restaurant", "nav_team", "perm_section_other"];

const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));

/** The editor for one role. Mounted with `key` so switching roles resets it. */
function RoleEditor({ role, onSaved, onDeleted, onDirty }: { role: IRole | null; onSaved: (r: IRole) => void; onDeleted: () => void; onDirty: (d: boolean) => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const catalogue = useQuery({ queryKey: ["roles", "catalogue"], queryFn: getPermissionCatalogue, staleTime: 10 * 60_000 });
  const initial = useMemo(() => new Set(role?.permissions ?? []), [role]);
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [perms, setPerms] = useState<Set<string>>(initial);
  const [filter, setFilter] = useState("");
  const isOwner = !!role && (role.isOwner ?? role.name === "Owner");
  /** The Owner role can only gain permissions: the ones it already has are locked on. */
  const locked = isOwner ? initial : new Set<string>();
  // A non-Owner can only tick permissions they hold themselves; ones already on the role may stay (Release 2).
  const auth = useAuthStore((st) => st.auth);
  const myPermissions = useAuthStore((st) => st.permissions);
  const iAmOwner = myRoles(auth).some((r) => r.toLowerCase() === "owner") || myPermissions.includes("*");
  const cannotGrant = (key: string) => !iAmOwner && !myPermissions.includes(key) && !initial.has(key);

  const groups = useMemo(() => parse(catalogue.data ?? []), [catalogue.data]);
  const total = useMemo(() => groups.reduce((n, g) => n + g.actions.length, 0), [groups]);
  const label = (g: string) => t(`perm_group_${g}`, { defaultValue: g.replace(/([a-z])([A-Z])/g, "$1 $2") });
  const needle = filter.trim().toLowerCase();
  const shown = groups.filter((g) => !needle || label(g.group).toLowerCase().includes(needle) || g.group.toLowerCase().includes(needle));
  const sections = SECTION_ORDER.map((key) => {
    const gs = shown.filter((g) => (SECTION_OF[g.group] ?? "perm_section_other") === key);
    const all = gs.flatMap((g) => g.actions.map((a) => `${g.group}.${a}`));
    return { key, groups: gs, total: all.length, on: all.filter((k) => perms.has(k)).length };
  }).filter((x) => x.groups.length);

  const dirty = name !== (role?.name ?? "") || description !== (role?.description ?? "") || !sameSet(perms, initial);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);

  const mutate = (fn: (n: Set<string>) => void) => setPerms((cur) => { const n = new Set(cur); fn(n); locked.forEach((p) => n.add(p)); return n; });
  /** Add/Edit/Delete need View to be of any use, and removing View removes them, so a role can't end up half-working. */
  const toggle = (g: string, a: string, actions: string[]) => mutate((n) => {
    const key = `${g}.${a}`;
    if (n.has(key)) {
      n.delete(key);
      if (a === "View") for (const x of actions) n.delete(`${g}.${x}`);
    } else {
      n.add(key);
      if (a !== "View" && actions.includes("View") && !cannotGrant(`${g}.View`)) n.add(`${g}.View`);
    }
  });
  const toggleGroup = (g: string, actions: string[]) => mutate((n) => {
    const all = actions.every((a) => n.has(`${g}.${a}`));
    for (const a of actions) {
      if (all) n.delete(`${g}.${a}`);
      else if (!cannotGrant(`${g}.${a}`)) n.add(`${g}.${a}`);
    }
  });
  const preset = (kind: "read" | "all" | "none") => mutate((n) => {
    n.clear();
    for (const { group, actions } of groups) for (const a of actions) if ((kind === "all" || (kind === "read" && a === "View")) && !cannotGrant(`${group}.${a}`)) n.add(`${group}.${a}`);
  });

  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), description: description.trim() || null, permissions: [...perms] };
      return role ? rolesApi.update({ id: role.id, body }) : rolesApi.create(body);
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ["roles"] });
      toast.success(t("saved"));
      onSaved({ id: saved?.id ?? role!.id, name: name.trim(), description: description.trim() || null, permissions: [...perms] });
    },
  });

  const remove = async () => {
    if (!role) return;
    const ok = await confirmAction({ title: t("delete_confirm_title"), subject: role.name, description: t("delete_role_revokes"), confirmText: t("delete"), danger: true });
    if (!ok) return;
    await rolesApi.remove(role.id);
    qc.invalidateQueries({ queryKey: ["roles"] });
    onDeleted();
  };

  return (
    <div className="flex min-h-0 flex-col rounded-2xl border border-border bg-card shadow-card">
      <div className="space-y-4 border-b border-border p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className={cn("grid size-11 place-items-center rounded-xl", isOwner ? "bg-terracotta text-white" : "bg-primary/10 text-primary")}>
              {isOwner ? <Crown className="size-5" /> : <ShieldCheck className="size-5" />}
            </span>
            <div>
              <h2 className="font-display text-lg font-semibold text-foreground">{role ? role.name : t("add_role")}</h2>
              <p className="text-xs text-muted-foreground">{t("n_of_perms", { n: perms.size, total })}</p>
            </div>
          </div>
          {role && !isOwner && <Can permission="Roles.Delete"><Button type="button" variant="ghost" size="sm" onClick={remove} className="text-muted-foreground hover:text-destructive"><Trash2 />{t("delete")}</Button></Can>}
        </div>
        {isOwner && <p className="flex items-start gap-2 rounded-xl bg-warning/10 p-3 text-sm"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />{t("owner_role_locked")}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-2 text-xs font-medium text-muted-foreground">{t("role_name")} *<Input value={name} maxLength={100} disabled={isOwner} onChange={(e) => setName(e.target.value)} className="h-10" /></label>
          <label className="flex flex-col gap-2 text-xs font-medium text-muted-foreground">{t("description")}<Input value={description} maxLength={500} disabled={isOwner} onChange={(e) => setDescription(e.target.value)} className="h-10" /></label>
        </div>
      </div>

      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("search_permissions")} className="h-9 ps-9" />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("presets")}>
            <Button type="button" variant="outline" size="sm" onClick={() => preset("read")}>{t("preset_read")}</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => preset("all")}>{t("preset_all")}</Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => preset("none")}>{t("preset_none")}</Button>
          </div>
        </div>

        {catalogue.isLoading ? (
          <div className="space-y-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-11 rounded-xl" />)}</div>
        ) : shown.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("no_results")}</p>
        ) : (
          <div className="perm-ledger overflow-hidden rounded-2xl border border-border">
            {/* The column heads switch a whole action on or off for the rows in view. */}
            <div className="perm-row sticky top-0 z-10 border-b border-border bg-muted/70 backdrop-blur-sm">
              <span className="px-3 py-2.5 text-xs font-medium text-muted-foreground">{t("permission")}</span>
              {COLUMNS.map((a) => {
                const keys = shown.filter((g) => g.actions.includes(a)).map((g) => `${g.group}.${a}`);
                const all = keys.length > 0 && keys.every((k) => perms.has(k));
                return (
                  <button
                    key={a}
                    type="button"
                    disabled={!keys.length}
                    onClick={() => mutate((n) => { for (const g of shown) if (g.actions.includes(a)) { if (all) { n.delete(`${g.group}.${a}`); if (a === "View") for (const x of g.actions) n.delete(`${g.group}.${x}`); } else if (!cannotGrant(`${g.group}.${a}`)) { n.add(`${g.group}.${a}`); if (a !== "View" && g.actions.includes("View") && !cannotGrant(`${g.group}.View`)) n.add(`${g.group}.View`); } } })}
                    title={all ? t("perm_column_off") : t("perm_column_on")}
                    className="grid place-items-center px-1 py-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:text-muted-foreground"
                  >
                    {t(`perm_${a.toLowerCase()}`, { defaultValue: a })}
                  </button>
                );
              })}
            </div>
            {sections.map((sec) => (
              <div key={sec.key}>
                <div className="flex items-center gap-2 border-b border-border bg-[var(--souk-bin)]/50 px-3 py-2">
                  <span className="text-xs font-semibold text-foreground">{t(sec.key)}</span>
                  <span className="text-[0.6875rem] tabular-nums text-muted-foreground">{t("n_of_m", { n: sec.on, m: sec.total })}</span>
                </div>
                {sec.groups.map(({ group, actions }) => {
                  const Ico = GROUP_ICONS[group] ?? KeyRound;
                  const have = actions.filter((a) => perms.has(`${group}.${a}`)).length;
                  const extra = actions.filter((a) => !COLUMNS.includes(a as (typeof COLUMNS)[number]));
                  const cell = (a: string) => {
                    const key = `${group}.${a}`;
                    const on = perms.has(key);
                    const isLocked = locked.has(key);
                    const blocked = !on && cannotGrant(key);
                    return (
                      <button
                        key={a}
                        type="button"
                        role="switch"
                        aria-checked={on}
                        aria-label={`${label(group)}: ${t(`perm_${a.toLowerCase()}`, { defaultValue: a })}`}
                        disabled={isLocked || blocked}
                        title={isLocked ? t("owner_permission_locked") : blocked ? t("cannot_grant_permission") : undefined}
                        onClick={() => toggle(group, a, actions)}
                        className={cn(
                          "perm-cell relative grid size-7 place-items-center rounded-[8px] border transition-[background-color,border-color,transform] duration-150 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-card disabled:cursor-not-allowed",
                          on ? "border-primary bg-primary text-primary-foreground" : blocked ? "border-dashed border-border bg-transparent" : "border-input bg-card hover:border-primary/60",
                        )}
                      >
                        {isLocked ? <Lock className="size-3" /> : on ? <Check className="size-4" strokeWidth={3} /> : null}
                      </button>
                    );
                  };
                  return (
                    <div key={group} className={cn("perm-row border-b border-border last:border-b-0 transition-colors", have ? "bg-primary/[0.03]" : "bg-card")}>
                      <div className="flex min-w-0 flex-col gap-1.5 px-3 py-2.5">
                        <button type="button" onClick={() => toggleGroup(group, actions)} title={have === actions.length ? t("clear") : t("all")} className="flex min-w-0 items-center gap-2.5 rounded-md text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg", have ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}><Ico className="size-3.5" /></span>
                          <span className="truncate text-sm font-medium text-foreground">{label(group)}</span>
                        </button>
                        {extra.length > 0 && (
                          <span className="flex flex-wrap gap-1.5 ps-9">
                            {extra.map((a) => {
                              const key = `${group}.${a}`;
                              const on = perms.has(key);
                              return (
                                <button key={a} type="button" role="switch" aria-checked={on} disabled={locked.has(key) || (!on && cannotGrant(key))} onClick={() => toggle(group, a, actions)} className={cn("inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[0.6875rem] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-70", on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground")}>
                                  {on && <Check className="size-3" />}
                                  {t(`perm_${a.toLowerCase()}`, { defaultValue: a })}
                                </button>
                              );
                            })}
                          </span>
                        )}
                      </div>
                      {COLUMNS.map((a) => (
                        <span key={a} className="grid place-items-center">
                          {actions.includes(a) ? cell(a) : <span aria-hidden className="h-px w-3 bg-border" />}
                        </span>
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      <Can permission={role ? "Roles.Edit" : "Roles.Add"}>
      <div className="sticky bottom-0 flex items-center justify-between gap-2 rounded-b-2xl border-t border-border bg-card/95 px-5 py-3 backdrop-blur-sm">
        <span className={cn("text-xs", dirty ? "font-medium text-warning" : "text-muted-foreground")}>{dirty ? t("unsaved_changes") : t("all_saved")}</span>
        <span className="flex gap-2">
          <Button type="button" variant="outline" disabled={!dirty} onClick={() => { setName(role?.name ?? ""); setDescription(role?.description ?? ""); setPerms(new Set(initial)); }}>{t("discard")}</Button>
          <Button type="button" variant="primary" disabled={!dirty || !name.trim() || perms.size === 0 || save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="animate-spin" />}{t("save")}</Button>
        </span>
      </div>
      </Can>
    </div>
  );
}

/** Roles are bundles of permissions: a list on one side, the selected role's permission grid on the other. */
export default function RolesPage() {
  const { t } = useTranslation();
  const { hasPermission } = useHasPermission();
  const list = useQuery({ queryKey: ["roles", "all"], queryFn: () => fetchAll<IRole>("roles") });
  // who holds each role (only when the team may be read): "3 members" beside a role name
  const members = useQuery({ queryKey: ["admin-users", "all"], queryFn: () => fetchAll<IAdminUser>("admin-users"), enabled: hasPermission("AdminUsers.View") });
  const countOf = (name: string) => (members.data ?? []).filter((u) => (u.roles ?? []).includes(name)).length;
  const [selected, setSelected] = useState<string | "new" | null>(null);
  const dirty = useRef(false);
  const setDirty = useCallback((d: boolean) => { dirty.current = d; }, []);
  const roles = list.data ?? [];
  const currentId = selected ?? roles[0]?.id ?? null;
  const detail = useQuery({ queryKey: ["roles", "detail", currentId], queryFn: () => getRole(currentId!), enabled: !!currentId && currentId !== "new" });

  const choose = async (id: string | "new") => {
    if (id === currentId) return;
    if (dirty.current && !(await confirmAction({ title: t("discard_changes_title"), description: t("discard_changes_desc"), confirmText: t("discard"), danger: true }))) return;
    dirty.current = false;
    setSelected(id);
  };

  return (
    <section className="space-y-5">
      <PageHead title={t("team_roles")} description={t("roles_desc")} />

      <div className="grid items-start gap-5 lg:grid-cols-[19rem_minmax(0,1fr)]">
        <aside className="space-y-2 lg:sticky lg:top-4">
          <Can permission="Roles.Add"><Button type="button" variant="primary" className="w-full" onClick={() => choose("new")}><Plus />{t("add_role")}</Button></Can>
          {list.isLoading ? (
            [0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)
          ) : roles.length === 0 && currentId !== "new" ? (
            <EmptyState icon={ShieldCheck} title={t("no_roles")} />
          ) : (
            <ul className="space-y-1.5">
              {roles.map((r) => {
                const active = r.id === currentId;
                const owner = r.isOwner ?? r.name === "Owner";
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => choose(r.id)}
                      aria-current={active}
                      className={cn("flex w-full items-center gap-3 rounded-xl border p-3 text-start transition-colors", active ? "border-primary bg-primary/8 shadow-sm" : "border-border bg-card hover:border-primary/40")}
                    >
                      <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", owner ? "bg-terracotta text-white" : active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                        {owner ? <Crown className="size-4" /> : <ShieldCheck className="size-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-foreground">{r.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">{members.data ? t("n_members", { count: countOf(r.name) }) : r.description || "—"}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <div className="min-w-0">
          {currentId === "new" ? (
            <RoleEditor key="new" role={null} onDirty={setDirty} onDeleted={() => setSelected(null)} onSaved={(r) => { dirty.current = false; setSelected(r.id); }} />
          ) : !currentId ? (
            list.isLoading ? <Skeleton className="h-96 rounded-2xl" /> : null
          ) : detail.isLoading || !detail.data ? (
            <Skeleton className="h-96 rounded-2xl" />
          ) : (
            <RoleEditor key={currentId} role={detail.data} onDirty={setDirty} onDeleted={() => { dirty.current = false; setSelected(null); }} onSaved={() => { dirty.current = false; }} />
          )}
        </div>
      </div>
    </section>
  );
}
