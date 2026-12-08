import type { SupabaseClient } from "@supabase/supabase-js";
import {
  mapOutboxToInvoiceSendStatus,
  type InvoiceSendDisplayStatus,
} from "@/lib/commerce/invoice";

export type AdminInvoiceVersionView = {
  id: string;
  version: number;
  originalFilename: string;
  byteSize: number;
  uploadedAt: string;
};

export type AdminInvoiceSendView = {
  id: string;
  status: InvoiceSendDisplayStatus;
  createdAt: string;
  providerAcceptedAt: string | null;
  versionId: string;
  versionNumber: number;
  filename: string;
};

export async function loadOrderInvoiceAdminState(
  supabase: SupabaseClient,
  orderId: string,
  currentInvoiceVersionId: string | null
): Promise<{
  current: AdminInvoiceVersionView | null;
  history: AdminInvoiceVersionView[];
  lastSend: AdminInvoiceSendView | null;
}> {
  const { data: versions } = await supabase
    .from("order_invoice_versions")
    .select("id, version, original_filename, byte_size, uploaded_at")
    .eq("order_id", orderId)
    .order("version", { ascending: false });

  const history: AdminInvoiceVersionView[] = (versions ?? []).map((v) => ({
    id: v.id,
    version: v.version,
    originalFilename: v.original_filename,
    byteSize: v.byte_size,
    uploadedAt: v.uploaded_at,
  }));

  const current =
    history.find((v) => v.id === currentInvoiceVersionId) ??
    history[0] ??
    null;

  const { data: sends } = await supabase
    .from("order_invoice_sends")
    .select(
      "id, status, created_at, provider_accepted_at, invoice_version_id, email_outbox_id"
    )
    .eq("order_id", orderId)
    .order("created_at", { ascending: false })
    .limit(5);

  const latest = sends?.[0] ?? null;
  if (!latest) {
    return { current, history, lastSend: null };
  }

  let status: InvoiceSendDisplayStatus =
    latest.status === "provider_accepted"
      ? "provider_accepted"
      : latest.status === "failed"
        ? "failed"
        : "queued";

  if (latest.email_outbox_id) {
    const { data: outbox } = await supabase
      .from("email_outbox")
      .select("status, sent_at, provider_message_id")
      .eq("id", latest.email_outbox_id)
      .maybeSingle();
    if (outbox) {
      status = mapOutboxToInvoiceSendStatus(outbox.status);
    }
  }

  const versionMeta =
    history.find((v) => v.id === latest.invoice_version_id) ?? null;

  const lastSend: AdminInvoiceSendView = {
    id: latest.id,
    status,
    createdAt: latest.created_at,
    providerAcceptedAt:
      latest.provider_accepted_at ??
      (status === "provider_accepted" ? latest.created_at : null),
    versionId: latest.invoice_version_id,
    versionNumber: versionMeta?.version ?? 0,
    filename: versionMeta?.originalFilename ?? "",
  };

  return { current, history, lastSend };
}
