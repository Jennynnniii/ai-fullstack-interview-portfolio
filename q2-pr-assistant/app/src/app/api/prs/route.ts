import { NextResponse } from "next/server";
import { ensureHydratedStore } from "@/lib/store";

export async function GET() {
  const store = await ensureHydratedStore();
  return NextResponse.json(store);
}
