"use client";

import { useRef, useState } from "react";
import { TransactionForm } from "@/components/forms/transaction-form";

type Props = {
  depos: { id: string; name: string; color: string; icon: string }[];
  categories: { id: string; name: string }[];
  sources: { id: string; name: string }[];
};

export function QuickAdd({ depos, categories, sources }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Remounting the form on each open starts it from a clean slate.
  const [openCount, setOpenCount] = useState(0);

  const open = () => {
    setOpenCount((n) => n + 1);
    dialogRef.current?.showModal();
  };
  const close = () => dialogRef.current?.close();

  return (
    <>
      <button type="button" className="quick-add-fab lg:hidden" onClick={open} aria-label="Add transaction">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
          <path d="M12 5v14M5 12h14" strokeLinecap="round" />
        </svg>
      </button>

      <dialog
        ref={dialogRef}
        className="quick-add-sheet"
        aria-labelledby="quick-add-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <div className="dashboard-content quick-add-body">
          <div className="quick-add-head">
            <h2 id="quick-add-title">Add transaction</h2>
            <button type="button" className="quick-add-close" onClick={close} aria-label="Close">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          {openCount > 0 && (
            <TransactionForm
              key={openCount}
              depos={depos}
              categories={categories}
              sources={sources}
              onSaved={close}
            />
          )}
        </div>
      </dialog>
    </>
  );
}
