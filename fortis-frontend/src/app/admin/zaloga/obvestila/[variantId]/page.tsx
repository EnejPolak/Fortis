import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/commerce/admin";
import { getVariantByIdFromDb } from "@/lib/catalog/db";
import { getServiceSupabase } from "@/lib/supabase/admin";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ variantId: string }> };

const STATUS_LABEL: Record<string, string> = {
  pending_confirmation: "Nepotrjeno",
  active: "Čaka",
  notified: "Obveščeno",
  cancelled: "Preklicano",
};

const OUTBOX_LABEL: Record<string, string> = {
  pending: "V čakalni vrsti",
  sending: "Pošiljanje",
  sent: "Sprejeto pri ponudniku",
  failed: "Neuspelo",
  skipped: "Preskočeno",
};

function toneForStatus(status: string): string {
  if (status === "active") return "active";
  if (status === "notified") return "draft";
  if (status === "pending_confirmation") return "pending";
  if (status === "cancelled") return "inactive";
  return "inactive";
}

type StockAlertRow = {
  id: string;
  email: string;
  status: string;
  created_at: string;
  outbox_dedupe_key: string | null;
};

function StockAlertSection({
  title,
  rows,
  outboxByDedupe,
}: {
  title: string;
  rows: StockAlertRow[];
  outboxByDedupe: Map<
    string,
    { status: string; last_error: string | null; sent_at: string | null }
  >;
}) {
  return (
    <section className="admin-section">
      <div className="admin-section-head">
        <h2 className="admin-section-title">
          {title} ({rows.length})
        </h2>
      </div>
      {rows.length === 0 ? (
        <p className="admin-muted">Ni zapisov.</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>E-pošta</th>
                <th>Stanje</th>
                <th>Dostava</th>
                <th>Ustvarjeno</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((sub) => {
                const outbox = sub.outbox_dedupe_key
                  ? outboxByDedupe.get(sub.outbox_dedupe_key)
                  : null;
                return (
                  <tr key={sub.id}>
                    <td>{sub.email}</td>
                    <td>
                      <AdminStatusBadge tone={toneForStatus(sub.status)}>
                        {STATUS_LABEL[sub.status] ?? sub.status}
                      </AdminStatusBadge>
                    </td>
                    <td>
                      {outbox ? (
                        <span title={outbox.last_error ?? undefined}>
                          {OUTBOX_LABEL[outbox.status] ?? outbox.status}
                          {outbox.sent_at
                            ? ` · ${new Date(outbox.sent_at).toLocaleString("sl-SI")}`
                            : ""}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="admin-num">
                      {new Date(sub.created_at).toLocaleString("sl-SI")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default async function AdminStockAlertsDetailPage({ params }: Props) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return (
      <div className="admin-section">
        <p className="admin-muted">{admin.error}</p>
      </div>
    );
  }

  const { variantId: raw } = await params;
  const variantId = decodeURIComponent(raw);
  const mapped = await getVariantByIdFromDb(variantId);
  if (!mapped) notFound();

  const supabase = getServiceSupabase();
  if (!supabase) {
    return (
      <div className="admin-section">
        <p className="admin-muted">Supabase ni na voljo.</p>
      </div>
    );
  }

  const { data: subs } = await supabase
    .from("stock_alert_subscriptions")
    .select(
      "id, email, status, created_at, confirmed_at, notified_at, cancelled_at, outbox_dedupe_key"
    )
    .eq("variant_id", variantId)
    .order("created_at", { ascending: false })
    .limit(500);

  const dedupeKeys = (subs ?? [])
    .map((s) => s.outbox_dedupe_key)
    .filter((k): k is string => Boolean(k));

  const outboxByDedupe = new Map<
    string,
    { status: string; last_error: string | null; sent_at: string | null }
  >();
  if (dedupeKeys.length) {
    const { data: outbox } = await supabase
      .from("email_outbox")
      .select("dedupe_key, status, last_error, sent_at")
      .in("dedupe_key", dedupeKeys);
    for (const row of outbox ?? []) {
      outboxByDedupe.set(row.dedupe_key, row);
    }
  }

  const groups = {
    pending_confirmation: [] as typeof subs,
    active: [] as typeof subs,
    notified: [] as typeof subs,
    failed: [] as NonNullable<typeof subs>,
    cancelled: [] as typeof subs,
  };

  for (const sub of subs ?? []) {
    const outbox = sub.outbox_dedupe_key
      ? outboxByDedupe.get(sub.outbox_dedupe_key)
      : null;
    if (outbox?.status === "failed") {
      groups.failed.push(sub);
      continue;
    }
    if (sub.status === "pending_confirmation") groups.pending_confirmation!.push(sub);
    else if (sub.status === "active") groups.active!.push(sub);
    else if (sub.status === "notified") groups.notified!.push(sub);
    else if (sub.status === "cancelled") groups.cancelled!.push(sub);
  }

  const { product, variant } = mapped;

  return (
    <div>
      <div className="admin-page-header">
        <div className="admin-page-header-text">
          <p className="admin-muted">
            <Link href="/admin/zaloga" className="admin-link">
              ← Zaloga
            </Link>
          </p>
          <h1 className="admin-title">Obvestila o zalogi</h1>
          <p className="admin-lead">
            {product.brandName} — {product.name} · {variant.volumeLabel}
          </p>
          <p className="admin-helper">
            Samo pregled. Masovno pošiljanje naročnikom ni na voljo.
          </p>
        </div>
      </div>

      <StockAlertSection
        title="Nepotrjena"
        rows={groups.pending_confirmation ?? []}
        outboxByDedupe={outboxByDedupe}
      />
      <StockAlertSection
        title="Čakajoča (potrjena)"
        rows={groups.active ?? []}
        outboxByDedupe={outboxByDedupe}
      />
      <StockAlertSection
        title="Obveščena"
        rows={groups.notified ?? []}
        outboxByDedupe={outboxByDedupe}
      />
      <StockAlertSection
        title="Neuspela dostava"
        rows={groups.failed}
        outboxByDedupe={outboxByDedupe}
      />
      <StockAlertSection
        title="Preklicana"
        rows={groups.cancelled ?? []}
        outboxByDedupe={outboxByDedupe}
      />
    </div>
  );
}
