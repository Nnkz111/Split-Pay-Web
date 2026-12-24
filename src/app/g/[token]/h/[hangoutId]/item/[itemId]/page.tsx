"use client";

import { use } from "react";
import { ItemFormView } from "@/components/ItemFormView";

export default function EditItemPage({
  params,
}: {
  params: Promise<{ token: string; hangoutId: string; itemId: string }>;
}) {
  const { token, hangoutId, itemId } = use(params);
  return <ItemFormView token={token} hangoutId={hangoutId} itemId={itemId} />;
}
