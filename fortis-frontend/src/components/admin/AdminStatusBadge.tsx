const TONE: Record<string, string> = {
  pending: "admin-badge--warn",
  processing: "admin-badge--warn",
  paid: "admin-badge--ok",
  failed: "admin-badge--danger",
  cancelled: "admin-badge--neutral",
  refunded: "admin-badge--neutral",
  partially_refunded: "admin-badge--neutral",
  unfulfilled: "admin-badge--warn",
  ready: "admin-badge--olive",
  shipped: "admin-badge--olive",
  delivered: "admin-badge--ok",
  draft: "admin-badge--neutral",
  published: "admin-badge--ok",
  archived: "admin-badge--neutral",
  active: "admin-badge--ok",
  inactive: "admin-badge--neutral",
  low: "admin-badge--warn",
  out: "admin-badge--danger",
};

export function AdminStatusBadge({
  tone,
  children,
}: {
  tone?: string;
  children: React.ReactNode;
}) {
  const cls = tone ? TONE[tone] ?? "admin-badge--neutral" : "admin-badge--neutral";
  return <span className={`admin-badge ${cls}`}>{children}</span>;
}
