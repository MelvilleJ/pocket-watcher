"use client";

import { useRef, useState } from "react";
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

type Params = Record<string, string | undefined>;
type Option = { id: string; name: string };

// Categories tag money out and sources tag money in, so the picker is only offered when it can only mean one.
function kindFor(type?: string): "income" | "expense" | null {
  return type === "income" || type === "expense" ? type : null;
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4" strokeLinecap="round" />
    </svg>
  );
}

function Segmented({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value?: string; label: string }[];
  value?: string;
  onChange: (value?: string) => void;
}) {
  return (
    <div className="flt-field" role="group" aria-label={label}>
      <span className="flt-label">{label}</span>
      <div className="flt-seg">
        {options.map((o) => (
          <button
            key={o.label}
            type="button"
            aria-pressed={value === o.value}
            className={value === o.value ? "is-active" : ""}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function TransactionControls({
  params,
  depos,
  categories,
  sources,
  activeType,
  groupMode,
}: {
  params: Params;
  depos: Option[];
  categories: Option[];
  sources: Option[];
  activeType?: string;
  groupMode: GroupMode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const applied: Params = { ...params, type: activeType, group: groupMode === "day" ? undefined : groupMode };
  const [draft, setDraft] = useState<Params>(applied);

  const navigate = (next: Params) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (value) search.set(key, value);
    }
    const qs = search.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const open = () => {
    setDraft(applied);
    dialogRef.current?.showModal();
    searchRef.current?.focus();
  };
  const close = () => dialogRef.current?.close();

  const set = (patch: Params) => setDraft((d) => ({ ...d, ...patch }));
  const setType = (type?: string) =>
    set({
      type,
      category: kindFor(type) === "expense" ? draft.category : undefined,
      source: kindFor(type) === "income" ? draft.source : undefined,
    });

  const name = (list: Option[], id?: string) => list.find((o) => o.id === id)?.name;
  type Chip = { key: string; label?: string; clear: Params };
  const candidates: (Chip | false | undefined | "")[] = [
    params.q && { key: "q", label: `"${params.q}"`, clear: { q: undefined } },
    activeType && {
      key: "type",
      label: TYPE_FILTERS.find((f) => f.value === activeType)?.label ?? activeType,
      clear: { type: undefined, category: undefined, source: undefined },
    },
    params.category && { key: "category", label: name(categories, params.category), clear: { category: undefined } },
    params.source && { key: "source", label: name(sources, params.source), clear: { source: undefined } },
    params.depo && { key: "depo", label: name(depos, params.depo), clear: { depo: undefined } },
    groupMode !== "day" && {
      key: "group",
      label: GROUP_MODES.find((g) => g.value === groupMode)?.label,
      clear: { group: undefined },
    },
  ];
  const chips = candidates.filter((chip): chip is Chip & { label: string } => Boolean(chip && chip.label));

  const draftKind = kindFor(draft.type);
  const pickerOptions = draftKind === "income" ? sources : categories;

  return (
    <>
      <div className="flt-bar">
        <button type="button" className="flt-trigger" onClick={open}>
          <SearchIcon />
          <span className="truncate">{params.q ? `"${params.q}"` : "Search and filter"}</span>
        </button>
        {chips.length > 0 && (
          <ul className="flt-chips" aria-label="Active filters">
            {chips.map((chip) => (
              <li key={chip.key}>
                <span className="flt-chip">
                  <span className="truncate">{chip.label}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${chip.label}`}
                    onClick={() => navigate({ ...applied, ...chip.clear })}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                      <path d="M7 7l10 10M17 7L7 17" strokeLinecap="round" />
                    </svg>
                  </button>
                </span>
              </li>
            ))}
            {chips.length > 1 && (
              <li>
                <button type="button" className="flt-clear-all" onClick={() => navigate({})}>
                  Clear all
                </button>
              </li>
            )}
          </ul>
        )}
      </div>

      <button type="button" className="search-fab lg:hidden" onClick={open} aria-label="Search and filter transactions">
        <SearchIcon />
        {chips.length > 0 && <span className="search-fab-dot" aria-hidden="true" />}
      </button>

      <dialog
        ref={dialogRef}
        className="app-dialog"
        aria-labelledby="txn-filter-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <form
          className="dashboard-content app-dialog-body"
          onSubmit={(event) => {
            event.preventDefault();
            navigate({ ...draft, q: draft.q?.trim() || undefined });
            close();
          }}
        >
          <div className="app-dialog-head">
            <h2 id="txn-filter-title">Search and filter</h2>
            <button type="button" className="app-dialog-close" onClick={close} aria-label="Close">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <label className="flt-search">
            <SearchIcon />
            <input
              ref={searchRef}
              type="search"
              value={draft.q ?? ""}
              onChange={(e) => set({ q: e.target.value })}
              placeholder="Titles, descriptions, depos"
              aria-label="Search"
              autoComplete="off"
              enterKeyHint="search"
            />
          </label>

          <div className="flt-fields">
            <Segmented label="Type" options={TYPE_FILTERS} value={draft.type} onChange={setType} />

            {draftKind && (
              <label className="flt-field">
                <span className="flt-label">{draftKind === "income" ? "Source" : "Category"}</span>
                <select
                  value={(draftKind === "income" ? draft.source : draft.category) ?? ""}
                  onChange={(e) =>
                    set(draftKind === "income" ? { source: e.target.value || undefined } : { category: e.target.value || undefined })
                  }
                >
                  <option value="">All</option>
                  {pickerOptions.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="flt-field">
              <span className="flt-label">Depo</span>
              <select value={draft.depo ?? ""} onChange={(e) => set({ depo: e.target.value || undefined })}>
                <option value="">All depos</option>
                {depos.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>

            <Segmented
              label="Show as"
              options={GROUP_MODES}
              value={draft.group ?? "day"}
              onChange={(group) => set({ group: group === "day" ? undefined : group })}
            />
          </div>

          <div className="flt-actions">
            <button type="button" className="flt-reset" onClick={() => setDraft({})}>
              Reset
            </button>
            <button type="submit" className="tpl-btn tpl-btn-primary">
              Show transactions
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
