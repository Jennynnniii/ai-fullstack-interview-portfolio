import { NextResponse } from "next/server";
import { listTraces } from "@/lib/core/store";

export async function GET() {
  return NextResponse.json({ traces: listTraces(50) });
}
