"use client";

import { use } from "react";
import { ItemFormView } from "@/components/ItemFormView";

export default function AddItemPage({
  params,
}: {
  params: Promise<{ token: string; hangoutId: string }>;
}) {
  const { token, hangoutId } = use(params);
  return <ItemFormView token={token} hangoutId={hangoutId} />;
}
