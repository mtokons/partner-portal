/** Deterministic 16-digit SCCG card number derived from a stable id. */
export function partnerPassNumber(seed: string): string {
  let h1 = 2166136261 >>> 0;
  let h2 = 0x9e3779b9 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2654435761) >>> 0;
  }
  const parts = [h1 % 10000, (h1 >>> 4) % 10000, h2 % 10000, (h2 >>> 4) % 10000];
  return parts.map((p) => String(p).padStart(4, "0")).join(" ");
}

/** Cards are valid for 5 years from the member-since month (MM/YY). */
export function passValidThru(memberSince?: string): string {
  const base = memberSince && !Number.isNaN(Date.parse(memberSince)) ? new Date(memberSince) : new Date();
  base.setFullYear(base.getFullYear() + 5);
  return `${String(base.getMonth() + 1).padStart(2, "0")}/${String(base.getFullYear()).slice(-2)}`;
}
