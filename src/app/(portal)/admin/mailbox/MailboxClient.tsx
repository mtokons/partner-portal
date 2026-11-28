"use client";

import { useState, useTransition } from "react";
import { ChevronLeft, ChevronRight, Inbox, Loader2, Mail, Paperclip, RefreshCw, Search, Send, X } from "lucide-react";
import {
  getMailboxMessageAction,
  listMailboxMessagesAction,
  type MailAddress,
  type MailboxFolder,
  type MailDetail,
  type MailSummary,
} from "./actions";

type ListResult = Awaited<ReturnType<typeof listMailboxMessagesAction>>;

const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};
const fmtAddr = (list: MailAddress[]) => list.map((a) => (a.name && a.name !== a.address ? `${a.name} <${a.address}>` : a.address)).join(", ");
const fmtSize = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default function MailboxClient({ initial }: { initial: ListResult }) {
  const [folder, setFolder] = useState<MailboxFolder>("sent");
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<ListResult>(initial);
  const [selected, setSelected] = useState<MailDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [opening, startOpening] = useTransition();

  function load(next: { folder?: MailboxFolder; page?: number; search?: string }) {
    const f = next.folder ?? folder;
    const p = next.page ?? page;
    const s = next.search ?? search;
    setFolder(f);
    setPage(p);
    setSelected(null);
    startLoading(async () => setResult(await listMailboxMessagesAction({ folder: f, page: p, search: s })));
  }

  function open(m: MailSummary) {
    setDetailError(null);
    startOpening(async () => {
      const res = await getMailboxMessageAction(m.id, folder);
      if (res.ok) setSelected(res.message);
      else setDetailError(res.error);
    });
  }

  const messages = result.ok ? result.messages : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Portal Mailbox</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Inbox and Sent Items of <span className="font-semibold text-foreground">{result.ok ? result.mailbox : "portal mailbox"}</span> — check whether portal emails were sent.
          </p>
        </div>
        <button
          type="button"
          onClick={() => load({})}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      <div className="flex flex-col lg:flex-row gap-3">
        <div className="flex gap-2">
          {([
            ["sent", "Sent Items", Send],
            ["inbox", "Inbox", Inbox],
          ] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => load({ folder: key, page: 0 })}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
                folder === key ? "bg-primary text-primary-foreground" : "bg-muted/50 text-muted-foreground hover:bg-muted"
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
        <form
          className="relative flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            load({ page: 0 });
          }}
        >
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by recipient, sender or subject and press Enter…"
            className="w-full pl-9 pr-4 py-2 text-sm rounded-xl border bg-background focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </form>
      </div>

      {!result.ok ? (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-5 text-sm text-destructive">{result.error}</div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-4">
          <div className="rounded-2xl border bg-card overflow-hidden">
            {loading ? (
              <div className="py-16 flex justify-center text-muted-foreground"><Loader2 className="w-6 h-6 animate-spin" /></div>
            ) : messages.length === 0 ? (
              <div className="py-16 text-center text-sm text-muted-foreground">
                <Mail className="w-10 h-10 mx-auto mb-3 opacity-30" /> No messages found
              </div>
            ) : (
              <ul className="divide-y">
                {messages.map((m) => {
                  const who = folder === "sent" ? `To: ${fmtAddr(m.to) || "—"}` : m.from ? fmtAddr([m.from]) : "—";
                  return (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => open(m)}
                        className={`w-full text-left px-4 py-3 hover:bg-muted/40 transition-colors ${selected?.id === m.id ? "bg-primary/5" : ""}`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <p className={`truncate text-sm ${m.isRead || folder === "sent" ? "text-foreground" : "font-bold text-foreground"}`}>{who}</p>
                          <span className="shrink-0 text-xs text-muted-foreground">{fmtDate(m.date)}</span>
                        </div>
                        <p className="truncate text-sm font-medium text-foreground mt-0.5 flex items-center gap-1.5">
                          {m.hasAttachments && <Paperclip className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />}
                          {m.subject}
                        </p>
                        <p className="truncate text-xs text-muted-foreground mt-0.5">{m.preview}</p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {!search && (page > 0 || result.hasMore) && (
              <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
                <button type="button" disabled={page === 0 || loading} onClick={() => load({ page: page - 1 })} className="inline-flex items-center gap-1 disabled:opacity-40">
                  <ChevronLeft className="w-4 h-4" /> Newer
                </button>
                <span>Page {page + 1}</span>
                <button type="button" disabled={!result.hasMore || loading} onClick={() => load({ page: page + 1 })} className="inline-flex items-center gap-1 disabled:opacity-40">
                  Older <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div className="rounded-2xl border bg-card min-h-[300px]">
            {opening ? (
              <div className="py-16 flex justify-center text-muted-foreground"><Loader2 className="w-6 h-6 animate-spin" /></div>
            ) : detailError ? (
              <div className="p-5 text-sm text-destructive">{detailError}</div>
            ) : !selected ? (
              <div className="py-16 text-center text-sm text-muted-foreground">Select a message to view it</div>
            ) : (
              <div className="flex flex-col h-full">
                <div className="border-b p-4 space-y-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-base font-bold text-foreground">{selected.subject}</h2>
                    <button type="button" onClick={() => setSelected(null)} aria-label="Close" className="p-1 rounded-lg hover:bg-muted">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-muted-foreground"><span className="font-semibold">From:</span> {selected.from ? fmtAddr([selected.from]) : "—"}</p>
                  <p className="text-xs text-muted-foreground"><span className="font-semibold">To:</span> {fmtAddr(selected.to) || "—"}</p>
                  {selected.cc.length > 0 && <p className="text-xs text-muted-foreground"><span className="font-semibold">CC:</span> {fmtAddr(selected.cc)}</p>}
                  <p className="text-xs text-muted-foreground"><span className="font-semibold">{folder === "sent" ? "Sent" : "Received"}:</span> {fmtDate(selected.date)}</p>
                  {selected.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {selected.attachments.map((a, i) => (
                        <span key={`${a.name}-${i}`} className="inline-flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-0.5 text-[11px]">
                          <Paperclip className="w-3 h-3" /> {a.name} ({fmtSize(a.size)})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {selected.bodyType === "html" ? (
                  <iframe
                    title="Email body"
                    sandbox="allow-popups allow-popups-to-escape-sandbox"
                    srcDoc={`<base target="_blank">${selected.bodyHtml}`}
                    className="w-full flex-1 min-h-[500px] bg-white rounded-b-2xl"
                  />
                ) : (
                  <pre className="p-4 text-sm whitespace-pre-wrap break-words font-sans">{selected.bodyHtml}</pre>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
