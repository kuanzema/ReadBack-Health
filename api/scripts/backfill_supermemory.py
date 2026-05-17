"""
Backfill Supermemory with chart notes + call-transcript summaries for every
patient in data/patients.json. Run once after wiring up the API key; safe to
re-run because each memory is keyed by metadata.backfillKey and existing
memories are skipped.

Usage (from repo root):
  uv run --directory api python scripts/backfill_supermemory.py
  uv run --directory api python scripts/backfill_supermemory.py --patient pt-0001
  uv run --directory api python scripts/backfill_supermemory.py --dry-run
  uv run --directory api python scripts/backfill_supermemory.py --llm

What gets pushed for each patient:
  - 1 chart-summary memory (the chartNote verbatim, prefixed)
  - 1 memory per callTranscript (deterministic 2-sentence summary, or LLM
    summary with --llm)

containerTags = ["patient:<pt-id>"] on every memory so the workbench recall
card pulls only that patient's memories.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

# Allow `python scripts/backfill_supermemory.py` from the api/ dir
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.clients.supermemory import SupermemoryClient  # noqa: E402
from app.config import settings  # noqa: E402


def patients_file() -> Path:
    return ROOT.parent / "data" / "patients.json"


def load_patients() -> list[dict]:
    data = json.loads(patients_file().read_text())
    return data["patients"]


def chart_memory(patient: dict) -> dict:
    name = f"{patient['demographics']['firstName']} {patient['demographics']['lastName']}"
    return {
        "backfillKey": f"chart:{patient['id']}",
        "content": f"Chart summary for {name}: {patient['chartNote']}",
        "metadata": {
            "source": "chart_note",
            "backfillKey": f"chart:{patient['id']}",
            "patientId": patient["id"],
            "patientName": name,
        },
    }


def deterministic_call_summary(patient: dict, call: dict) -> str:
    name = f"{patient['demographics']['firstName']} {patient['demographics']['lastName']}"
    turns = call.get("dialogue", [])
    patient_lines = [t for t in turns if name.split()[-1] in t.get("speaker", "")]
    clinician_lines = [t for t in turns if name.split()[-1] not in t.get("speaker", "")]

    first_patient = patient_lines[0]["text"] if patient_lines else ""
    last_clinician = clinician_lines[-1]["text"] if clinician_lines else ""

    parts = [f"{call['type']} on {call['date']} ({call.get('durationMinutes', '?')} min)."]
    if first_patient:
        parts.append(f"Patient: {truncate(first_patient, 180)}")
    if last_clinician:
        parts.append(f"Closing guidance: {truncate(last_clinician, 180)}")
    return " ".join(parts)


def truncate(s: str, n: int) -> str:
    s = s.strip()
    if len(s) <= n:
        return s
    return s[: n - 1].rstrip() + "…"


async def llm_call_summary(patient: dict, call: dict) -> str:
    """Use OpenAI to write a tight 2-sentence summary. Requires OPENAI_API_KEY."""
    from openai import AsyncOpenAI

    client = AsyncOpenAI(api_key=settings.openai_api_key)
    transcript = "\n".join(f"{t['speaker']}: {t['text']}" for t in call.get("dialogue", []))
    name = f"{patient['demographics']['firstName']} {patient['demographics']['lastName']}"
    resp = await client.chat.completions.create(
        model="gpt-4o-mini",
        temperature=0.2,
        messages=[
            {
                "role": "system",
                "content": (
                    "You write 2-sentence summaries of clinical phone calls for a patient "
                    "memory file. Capture the topic and the outcome or next step. Refer to the "
                    "patient by first name. No fluff."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Patient: {name}\nCall type: {call['type']}\nDate: {call['date']}\n\n"
                    f"Transcript:\n{transcript}"
                ),
            },
        ],
    )
    return resp.choices[0].message.content.strip()


def call_memory(patient: dict, call: dict, summary: str) -> dict:
    name = f"{patient['demographics']['firstName']} {patient['demographics']['lastName']}"
    return {
        "backfillKey": f"call:{call['id']}",
        "content": summary,
        "metadata": {
            "source": "call_transcript",
            "backfillKey": f"call:{call['id']}",
            "callId": call["id"],
            "callType": call["type"],
            "callDate": call["date"],
            "patientId": patient["id"],
            "patientName": name,
        },
    }


async def existing_keys(client: SupermemoryClient, patient_id: str) -> set[str]:
    items = await client.search_by_patient(patient_id, limit=100)
    return {
        m["metadata"]["backfillKey"]
        for m in items
        if m.get("metadata") and m["metadata"].get("backfillKey")
    }


async def backfill_one(
    client: SupermemoryClient,
    patient: dict,
    use_llm: bool,
    dry_run: bool,
) -> tuple[int, int]:
    """Returns (added, skipped) counts."""
    pid = patient["id"]
    name = f"{patient['demographics']['firstName']} {patient['demographics']['lastName']}"
    print(f"\n[{pid}] {name}")

    have = await existing_keys(client, pid)

    candidates: list[dict] = [chart_memory(patient)]
    for call in patient.get("callTranscripts", []):
        if use_llm:
            summary = await llm_call_summary(patient, call)
        else:
            summary = deterministic_call_summary(patient, call)
        candidates.append(call_memory(patient, call, summary))

    added = skipped = 0
    for mem in candidates:
        key = mem["backfillKey"]
        label = key.split(":", 1)[0]
        if key in have:
            print(f"  · skip  {label:5} ({key})")
            skipped += 1
            continue
        if dry_run:
            print(f"  ~ dry   {label:5} ({key}) {truncate(mem['content'], 80)}")
        else:
            await client.save(pid, mem["content"], metadata=mem["metadata"])
            print(f"  + add   {label:5} ({key})")
        added += 1
    return added, skipped


async def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--patient", help="Only backfill this patient id (e.g. pt-0001)")
    parser.add_argument("--dry-run", action="store_true", help="Print plan, don't write")
    parser.add_argument(
        "--llm",
        action="store_true",
        help="Use OpenAI for call summaries (requires OPENAI_API_KEY)",
    )
    args = parser.parse_args()

    if args.llm and not settings.openai_api_key:
        print("ERROR: --llm requested but OPENAI_API_KEY is not set", file=sys.stderr)
        return 2

    client = SupermemoryClient()
    if client._use_fallback:
        print(
            "WARNING: SupermemoryClient is in fallback mode (no API key) — "
            "writes are in-memory only."
        )

    patients = load_patients()
    if args.patient:
        patients = [p for p in patients if p["id"] == args.patient]
        if not patients:
            print(f"ERROR: no patient with id {args.patient}", file=sys.stderr)
            return 1

    mode = "LLM" if args.llm else "deterministic"
    print(f"Backfilling {len(patients)} patient(s) ({mode} summaries)")
    total_added = total_skipped = 0
    for p in patients:
        added, skipped = await backfill_one(client, p, args.llm, args.dry_run)
        total_added += added
        total_skipped += skipped

    print(f"\nDone. {total_added} added, {total_skipped} skipped.")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
