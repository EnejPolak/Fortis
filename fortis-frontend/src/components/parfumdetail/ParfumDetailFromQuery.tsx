"use client";

import { useSearchParams } from "next/navigation";
import {
  ParfumDetail,
  type ParfumDetailProps,
} from "@/components/parfumdetail/ParfumDetail";

/** Applies `?variant=` after static HTML so the product page can stay ISR. */
export function ParfumDetailFromQuery(props: ParfumDetailProps) {
  const searchParams = useSearchParams();
  const variantFromUrl = searchParams.get("variant")?.trim() || null;
  return (
    <ParfumDetail
      {...props}
      initialVariantId={variantFromUrl || props.initialVariantId}
    />
  );
}
