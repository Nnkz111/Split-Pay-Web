export function roundKipToThousand(amount: number): number {
  const safe = Math.trunc(amount);
  const rounded = Math.trunc(safe / 1000) * 1000;
  return rounded === 0 ? 0 : rounded;
}

export function formatKip(amount: number, includeSign = false): string {
  const safe = roundKipToThousand(amount);
  const absFormatted = Math.abs(safe)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (safe < 0) return `−${absFormatted} ₭`;
  if (includeSign && safe > 0) return `+${absFormatted} ₭`;
  return `${absFormatted} ₭`;
}

export function formatKipPlain(amount: number): string {
  const safe = Math.trunc(amount);
  const absFormatted = Math.abs(safe)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return safe < 0 ? `-${absFormatted}` : absFormatted;
}

export function parseKipInput(raw: string): number | null {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return null;
  const num = Number(digits);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

export function formatDateShort(dateStr: string): string {
  try {
    const parts = dateStr.split("-");
    const d =
      parts.length === 3
        ? new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
        : new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return new Intl.DateTimeFormat("lo-LA", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(d);
  } catch {
    return dateStr;
  }
}

export function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat("lo-LA", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return iso;
  }
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
