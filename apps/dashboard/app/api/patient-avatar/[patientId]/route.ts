import { NextResponse, type NextRequest } from "next/server";

import {
  getOrGenerateAvatar,
  isGeminiAvatarError,
  isMissingEnvError,
} from "@/lib/gemini-avatar";
import { getPatient } from "@/lib/patients";

interface Context {
  params: Promise<{ patientId: string }>;
}

export async function GET(_request: NextRequest, context: Context) {
  const { patientId } = await context.params;

  let patient;
  try {
    patient = await getPatient(patientId);
  } catch (err) {
    return NextResponse.json(
      { error: "lookup_failed", message: (err as Error).message },
      { status: 500 },
    );
  }

  if (!patient) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  try {
    const png = await getOrGenerateAvatar(patient);
    return new NextResponse(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  } catch (err) {
    if (isMissingEnvError(err)) {
      return NextResponse.json(
        { error: "missing_env", envVar: err.envVar },
        { status: 503 },
      );
    }
    if (isGeminiAvatarError(err)) {
      return NextResponse.json(
        { error: "gemini_failed", message: err.message },
        { status: err.status },
      );
    }
    throw err;
  }
}
