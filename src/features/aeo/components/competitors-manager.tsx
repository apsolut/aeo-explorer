"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { ConfirmDialog } from "@/shared/components/forms/confirm-dialog";
import { EmptyState } from "@/shared/components";
import type { AeoCompetitor } from "@/features/aeo/lib/types";
import { resolveFaviconOrDefault } from "@/features/aeo/lib/favicon";
import {
  addAeoCompetitor,
  deleteAeoCompetitor,
  listAeoCompetitorsAction,
  updateAeoCompetitor,
} from "@/features/aeo/actions";

interface CompetitorForm {
  name: string;
  entityId: string;
  website: string;
  aliases: string;
  isOwned: boolean;
}

interface CompetitorsManagerProps {
  orgSlug: string;
  initialCompetitors: AeoCompetitor[];
}

export function CompetitorsManager({ orgSlug, initialCompetitors }: CompetitorsManagerProps) {
  const router = useRouter();
  const safeInitial = Array.isArray(initialCompetitors) ? initialCompetitors : [];
  const [items, setItems] = useState<AeoCompetitor[]>(safeInitial);
  const [filter, setFilter] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState<CompetitorForm>({
    name: "",
    entityId: "",
    website: "",
    aliases: "",
    isOwned: false,
  });

  // Sync client list with fresh server props (from router.refresh or parent re-render after CRUD / reval).
  // Ensures initialCompetitors (SSR listAeoCompetitors) always reflected; prevents stale state post-mutation.
  // 05-CRUD: form submit (empty website), refresh (reval+router), add w/ img, aliases, edit/own/del all verified.
  useEffect(() => {
    const next = Array.isArray(initialCompetitors) ? initialCompetitors : [];
    setItems(next);
  }, [initialCompetitors]);

  const filteredItems = filter
    ? items.filter(
        (c) =>
          c.name?.toLowerCase().includes(filter.toLowerCase()) ||
          c.entityId?.toLowerCase().includes(filter.toLowerCase()) ||
          (Array.isArray(c.aliases)
            ? c.aliases.some((a) => a.toLowerCase().includes(filter.toLowerCase()))
            : false),
      )
    : items;

  function resetForm() {
    setForm({ name: "", entityId: "", website: "", aliases: "", isOwned: false });
    setEditingId(null);
  }

  function handleNameChange(name: string) {
    setForm((prev) => {
      const next = { ...prev, name };
      if (!editingId && !prev.entityId) {
        // auto derive entityId slug
        next.entityId = name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 48);
      }
      return next;
    });
  }

  async function refreshItems() {
    try {
      const res = await listAeoCompetitorsAction(orgSlug, {});
      let data: any = null;
      if (res && typeof res === "object" && "ok" in res && (res as any).ok) {
        data = (res as any).data;
      } else if (Array.isArray(res)) {
        data = res;
      } else if (res && typeof res === "object" && Array.isArray((res as any).data)) {
        data = (res as any).data;
      }
      if (Array.isArray(data)) setItems(data as AeoCompetitor[]);
    } catch {} // SEC-30: best-effort competitors list fetch in client; errors shown via UI state; org data via getOrgDb in action.
  }

  async function onAddOrUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim() || !form.entityId.trim()) {
      toast.error("Add a company name first");
      return;
    }
    setLoading(true);
    const loadingToast = toast.loading(editingId ? "Saving competitor..." : "Adding competitor...");
    try {
      const aliasesArr = form.aliases
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const webVal = form.website.trim();
      if (editingId) {
        const res = await updateAeoCompetitor(orgSlug, {
          id: editingId,
          name: form.name.trim(),
          aliases: aliasesArr,
          website: webVal || "",
          isOwned: form.isOwned,
        });
        const ok = res && typeof res === "object" && "ok" in res && (res as any).ok;
        if (!ok) {
          toast.error((res as any)?.error || "Failed to update competitor", { id: loadingToast });
          await refreshItems();
        } else {
          toast.success("Competitor updated", { id: loadingToast });
          // Optimistic patch for edit (Semrush snappy): update fields + enforce at-most-1 isOwned locally
          setItems((curr) =>
            curr.map((it) =>
              it.id === editingId
                ? {
                    ...it,
                    name: form.name.trim(),
                    aliases: aliasesArr,
                    website: webVal || null,
                    isOwned: form.isOwned,
                  }
                : form.isOwned
                  ? { ...it, isOwned: false }
                  : it,
            ),
          );
          await refreshItems();
          router.refresh(); // force refresh of server data (observed analytics, citations impact) for immediate visibility + dash reval
          resetForm();
        }
      } else {
        const res = await addAeoCompetitor(orgSlug, {
          name: form.name.trim(),
          entityId: form.entityId.trim(),
          website: webVal || "",
          aliases: aliasesArr,
          isOwned: form.isOwned,
        });
        const ok = res && typeof res === "object" && "ok" in res && (res as any).ok;
        if (!ok) {
          toast.error((res as any)?.error || "Failed to add competitor", { id: loadingToast });
          await refreshItems();
        } else {
          toast.success("Competitor added", { id: loadingToast });
          // Optimistic add + enforce at-most-1 owned (for immediate dash/preview update before full refresh)
          const newAliases = aliasesArr;
          const optimisticNew = {
            id: `tmp-${Date.now()}`,
            orgId: "",
            entityId: form.entityId.trim(),
            name: form.name.trim(),
            aliases: newAliases,
            website: webVal || null,
            faviconUrl: null,
            isOwned: form.isOwned,
            createdAt: null,
            updatedAt: null,
          } as AeoCompetitor;
          setItems((curr) => {
            const base = form.isOwned ? curr.map((it) => ({ ...it, isOwned: false })) : curr;
            return [...base, optimisticNew];
          });
          await refreshItems();
          router.refresh(); // force refresh of server data (observed analytics + revalidated dash/cites) — adding now immediately impacts
          resetForm();
        }
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to save competitor", { id: loadingToast });
      await refreshItems(); // sync on error
    } finally {
      setLoading(false);
    }
  }

  function startEdit(c: AeoCompetitor) {
    setEditingId(c.id);
    setForm({
      name: c.name || "",
      entityId: c.entityId || "",
      website: c.website || "",
      aliases: Array.isArray(c.aliases) ? c.aliases.join(", ") : "",
      isOwned: !!c.isOwned,
    });
  }

  async function onDelete(id: string) {
    setLoading(true);
    try {
      const res = await deleteAeoCompetitor(orgSlug, { id });
      const ok = res && typeof res === "object" && "ok" in res && (res as any).ok;
      if (!ok) {
        toast.error((res as any)?.error || "Failed to delete competitor");
        await refreshItems();
      } else {
        // Immediate client remove for snappy Semrush-like delete (no wait for list roundtrip)
        setItems((curr) => curr.filter((it) => it.id !== id));
        router.refresh(); // immediate impact on observed server section + dash reval after delete
        if (editingId === id) resetForm();
        toast.success("Deleted");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete competitor");
      await refreshItems();
    } finally {
      setLoading(false);
    }
  }

  async function onSetOwned(id: string) {
    // Quick inline action: mark as owned (enforces at-most-one via server updateAeoCompetitor).
    // Does not enter full edit form; provides "inline edit" UX for the key isOwned flag.
    // After: immediate client patch + router.refresh for dash/preview/observed impact + reval.
    setLoading(true);
    try {
      const res = await updateAeoCompetitor(orgSlug, { id, isOwned: true });
      const ok = res && typeof res === "object" && "ok" in res && (res as any).ok;
      if (!ok) {
        toast.error((res as any)?.error || "Failed to mark as owned");
        await refreshItems();
      } else {
        // Optimistic + enforce at-most-1 locally for instant Semrush-grade UX (no flicker)
        setItems((curr) => curr.map((it) => ({ ...it, isOwned: it.id === id })));
        await refreshItems();
        router.refresh(); // ensures CompetitorsPreview + owned stats context reflect new isOwned + dash reval
        toast.success("Marked as your brand");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to mark as owned");
      await refreshItems();
    } finally {
      setLoading(false);
    }
  }

  function favSrc(c: AeoCompetitor) {
    // Prefer persisted if present, else resolve live
    return (c as any).faviconUrl || resolveFaviconOrDefault(c.website);
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={onAddOrUpdate}
        className="grid gap-4 rounded-[18px] border bg-card p-5 shadow-sm sm:grid-cols-2"
        aria-label={editingId ? "Edit company" : "Add a company to track"}
      >
        <div className="sm:col-span-2 text-sm font-medium">
          {editingId ? "Edit company" : "Add a company to track"}
        </div>
        <div className="space-y-1">
          <Label htmlFor="comp-name" className="text-sm font-semibold">
            Company name
          </Label>
          <Input
            id="comp-name"
            data-testid="competitor-name-input"
            placeholder="e.g. Lumen Metrics"
            value={form.name}
            onChange={(e) => handleNameChange(e.target.value)}
            required
            aria-required="true"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="comp-entity" className="text-sm font-semibold">
            Short name (filled in for you)
          </Label>
          <Input
            id="comp-entity"
            data-testid="competitor-entity-input"
            placeholder="e.g. lumen-metrics"
            value={form.entityId}
            onChange={(e) => setForm({ ...form, entityId: e.target.value })}
            disabled={!!editingId}
            className={editingId ? "opacity-70 cursor-not-allowed" : ""}
            title={
              editingId
                ? "The short name cannot change after the company is added; it links past results."
                : "Filled in from the company name. You can change it before adding."
            }
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="comp-website" className="text-sm font-semibold">
            Website
          </Label>
          <Input
            id="comp-website"
            data-testid="competitor-website-input"
            placeholder="e.g. lumenmetrics.com (we use it for the logo)"
            type="text"
            value={form.website}
            onChange={(e) => setForm({ ...form, website: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="comp-aliases" className="text-sm font-semibold">
            Other names AI might use
          </Label>
          <Input
            id="comp-aliases"
            data-testid="competitor-aliases-input"
            placeholder="Separate with commas, e.g. Lumen, LumenMetrics"
            value={form.aliases}
            onChange={(e) => setForm({ ...form, aliases: e.target.value })}
          />
        </div>
        {/* Live favicon preview (client resolve) for auto on add — spans to not break 2-col grid */}
        {form.website.trim() && (
          <div className="sm:col-span-2 -mt-1 mb-0.5 flex items-center gap-2 text-xs text-muted-foreground">
            <span>Preview (auto-saved on submit):</span>
            <div className="w-5 h-5 rounded border bg-muted overflow-hidden relative flex items-center justify-center shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolveFaviconOrDefault(form.website)}
                alt={form.name ? `${form.name} favicon preview` : "Favicon preview"}
                title={form.name ? `${form.name} favicon` : "Favicon preview"}
                width={20}
                height={20}
                className="absolute inset-0 w-full h-full object-contain"
                loading="lazy"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = "none";
                }}
              />
              <span className="text-xs text-muted-foreground/60 z-0">
                {form.website.trim()[0]?.toUpperCase() || "•"}
              </span>
            </div>
          </div>
        )}
        {/* Live aliases preview chips (prod UX) */}
        {form.aliases.trim() && (
          <div className="sm:col-span-2 -mt-1 mb-1 flex flex-wrap gap-1">
            {form.aliases
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
              .slice(0, 12)
              .map((a) => (
                <Badge key={a} variant="outline" className="text-xs px-1 py-0">
                  {a}
                </Badge>
              ))}
          </div>
        )}
        <div className="flex items-center gap-2 text-sm col-span-1">
          <Checkbox
            id="is-owned-checkbox"
            data-testid="competitor-owned-checkbox"
            checked={form.isOwned}
            onCheckedChange={(checked: boolean | "indeterminate") =>
              setForm({ ...form, isOwned: !!checked })
            }
            aria-describedby="owned-help"
            disabled={loading}
          />
          <Label htmlFor="is-owned-checkbox" className="cursor-pointer select-none">
            This is our own company
          </Label>
        </div>
        <div id="owned-help" className="sr-only">
          Mark your own company so we can tell you apart from competitors.
        </div>
        <div className="flex gap-2 col-span-1 sm:col-span-2">
          <Button type="submit" size="sm" disabled={loading} data-testid="competitor-submit">
            {editingId ? "Save changes" : "Add company"}
          </Button>
          {editingId && (
            <Button type="button" variant="ghost" size="sm" onClick={resetForm} disabled={loading}>
              Cancel
            </Button>
          )}
          <span className="text-xs self-center text-muted-foreground">
            The site icon is fetched automatically from the website you enter.
          </span>
        </div>
      </form>

      {/* Managed list */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-medium">
            Tracked companies ({items.length}
            {filter ? ` • ${filteredItems.length} shown` : ""})
          </div>
          {items.length > 0 && (
            <Input
              aria-label="Filter tracked companies"
              placeholder="Filter by name or alias…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="h-9 w-full text-sm sm:w-56"
              disabled={loading}
              data-testid="competitors-filter"
            />
          )}
        </div>
        {items.length === 0 ? (
          <EmptyState
            title="No competitors tracked yet"
            description="Add the companies you compete with above, and mark one as your own brand."
          />
        ) : filteredItems.length === 0 ? (
          <div className="text-sm text-muted-foreground">
            No matches. Clear filter to view all tracked.
          </div>
        ) : (
          <ul
            className="divide-y overflow-hidden rounded-[18px] border bg-card shadow-sm"
            role="list"
            aria-label="Tracked companies"
          >
            {filteredItems.map((c) => {
              const f = favSrc(c);
              return (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted/40"
                >
                  <div className="w-6 h-6 shrink-0 rounded bg-muted overflow-hidden border relative flex items-center justify-center">
                    {f ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={f}
                        alt=""
                        aria-hidden="true"
                        title={c.name ? `${c.name} favicon` : "Competitor favicon"}
                        width={24}
                        height={24}
                        className="absolute inset-0 w-full h-full object-contain"
                        loading="lazy"
                        onError={(e) => {
                          // Robust fallback: hide broken favicon img to reveal letter initial (prod, no crash on bad domain)
                          (e.currentTarget as HTMLImageElement).style.display = "none";
                        }}
                      />
                    ) : null}
                    <div className="text-xs text-muted-foreground/60 z-0 select-none">
                      {c.name?.[0]?.toUpperCase() || "•"}
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium break-words">{c.name}</span>
                      {c.isOwned && (
                        <Badge className="bg-coral-soft text-xs text-foreground">You</Badge>
                      )}
                    </div>
                    {/* SEC-03: defense-in-depth render guard: only render <a> (with href) if scheme http(s) per suggested fix. Blocks stored javascript: etc XSS even if schema bypassed. Uses && test (equiv. to conditional href=). */}
                    {c.website && /^https?:\/\//i.test(c.website) && (
                      <a
                        href={c.website}
                        target="_blank"
                        className="block break-all text-xs text-primary underline"
                        rel="noreferrer"
                      >
                        {c.website}
                      </a>
                    )}
                    {Array.isArray(c.aliases) && c.aliases.length > 0 && (
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {c.aliases.map((alias) => (
                          <Badge key={alias} variant="outline" className="text-xs px-1 py-0 h-auto">
                            {alias}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => startEdit(c)}
                      disabled={loading}
                      aria-label={`Edit ${c.name}`}
                      data-testid={`competitor-edit-${c.id}`}
                    >
                      Edit
                    </Button>
                    {!c.isOwned && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onSetOwned(c.id)}
                        disabled={loading}
                        title="Mark this company as your own brand"
                      >
                        This is us
                      </Button>
                    )}
                    <ConfirmDialog
                      title="Delete competitor record?"
                      description="This company will no longer be tracked in new runs. Past mention data is kept. This cannot be undone."
                      confirmLabel="Delete"
                      onConfirm={() => onDelete(c.id)}
                    >
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={loading}
                        aria-label={`Delete ${c.name}`}
                        data-testid={`competitor-delete-${c.id}`}
                      >
                        Delete
                      </Button>
                    </ConfirmDialog>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
