"use client";

import { useEffect, useId, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

export const GROUP_MODES = [
  { value: "day", label: "By day" },
  { value: "category", label: "By category" },
  { value: "depo", label: "By depo" },
] as const;

export type GroupMode = (typeof GROUP_MODES)[number]["value"];

const TYPE_FILTERS: { value?: string; label: string }[] = [
  { label: "All" },
  { value: "income", label: "In" },
  { value: "expense", label: "Out" },
  { value: "transfer", label: "Transfers" },
  { value: "debt", label: "Debts" },
];

// Categories tag money out and sources tag money in, so the picker is only offered when it can only mean one.
function kindFor(activeType?: string, category?: string, source?: string): "income" | "expense" | null {
  if (category && source) return null;
  if (category) return "expense";
  if (source) return "income";
  if (activeType === "income" || activeType === "expense") return activeType;
  return null;
}

type Params = Record<string, string | undefined>;

export function TransactionControls({
  params,
  depos,
  categories,
  sources,
  activeType,
  groupMode,
}: {
  params: Params;
  depos: { id: string; name: string }[];
  categories: { id: string; name: string }[];
  sources: { id: string; name: string }[];
  activeType?: string;
  groupMode: GroupMode;
}) {
  const activeKind = kindFor(activeType, params.category, params.source);
  const searchId = useId();
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState(params.q ?? "");
  const submitted = useRef(params.q ?? "");

  const go = (patch: Params) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...params, ...patch })) {
      if (value) next.set(key, value);
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  // Stay in step with the log when a filter link clears the search or Back restores it.
  useEffect(() => {
    const incoming = params.q ?? "";
    if (incoming !== submitted.current) {
      submitted.current = incoming;
      setQuery(incoming);
    }
  }, [params.q]);

  // Each pause in typing reads the log once, so a long word doesn't fire a query per letter.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === submitted.current) return;
    const timer = setTimeout(() => {
      submitted.current = trimmed;
      go({ q: trimmed || undefined });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const filtered = Boolean(params.q || params.depo || params.type || params.category || params.source);

  return (
    <div className="txn-controls">
      <div className="txn-search">
        <label className="txn-label" htmlFor={searchId}>
          Search
        </label>
        <input
          id={searchId}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Titles, descriptions, depos"
          autoComplete="off"
        />
        {query && (
          <button type="button" className="txn-search-clear" onClick={() => setQuery("")} aria-label="Clear search">
            &times;
          </button>
        )}
      </div>

      {/* Offered only when the picker can mean one thing: a category or a source, never both. */}
      {activeKind && (
        <label className="txn-pick">
          <span className="txn-label">{activeKind === "income" ? "Source" : "Category"}</span>
          <select
            value={activeKind === "income" ? (params.source ?? "") : (params.category ?? "")}
            onChange={(e) =>
              go(
                activeKind === "income"
                  ? { source: e.target.value || undefined }
                  : { category: e.target.value || undefined }
              )
            }
          >
            <option value="">All</option>
            {(activeKind === "income" ? sources : categories).map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <nav className="txn-filters" aria-label="Filter by type">
        {TYPE_FILTERS.map((f) => (
          <button
            key={f.label}
            type="button"
            aria-pressed={activeType === f.value}
            className={`txn-filter ${activeType === f.value ? "is-active" : ""}`}
            onClick={() => go({ type: f.value })}
          >
            {f.label}
          </button>
        ))}
      </nav>

      <label className="txn-pick">
        <span className="txn-label">Depo</span>
        <select value={params.depo ?? ""} onChange={(e) => go({ depo: e.target.value || undefined })}>
          <option value="">All depos</option>
          {depos.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>

      <div className="txn-pick" role="group" aria-label="Group the log by">
        <span className="txn-label">Group</span>
        <div className="txn-filters">
          {GROUP_MODES.map((g) => (
            <button
              key={g.value}
              type="button"
              aria-pressed={groupMode === g.value}
              className={`txn-filter ${groupMode === g.value ? "is-active" : ""}`}
              onClick={() => go({ group: g.value === "day" ? undefined : g.value })}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {filtered && (
        <button type="button" className="txn-clear" onClick={() => router.replace(pathname, { scroll: false })}>
          Clear
        </button>
      )}
    </div>
  );
}