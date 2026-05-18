import { NextResponse, type NextRequest } from "next/server";

import { getQuote } from "@/lib/paysponge";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const quote = getQuote(id);
  if (!quote) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  return NextResponse.json(quote);
}
