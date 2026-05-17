# Demo Script

There are now **two** demo paths:

- **Staff-outbound (Core Loop / Safety Loop, below):** a clinician picks a patient from the queue and steps through the AI-assisted workflow.
- **Crowd-inbound:** anyone dials `AGENTPHONE_FROM_NUMBER`, Aria runs intake/scheduling, and new callers fade into the queue live. See [inbound-demo.md](inbound-demo.md) for full operator notes.

## Core Loop

1. Staff opens the dashboard.
2. Staff selects the demo patient.
3. Call transcript starts.
4. OpenAI Realtime translates or transcribes the patient.
5. Dashboard shows appointment context and suggested next action.
6. Staff confirms the appointment.
7. Follow-up service sends SMS or email.
8. Dashboard marks the task complete.

## Safety Loop

1. Patient asks a clinical question.
2. Escalation rule triggers.
3. Dashboard shows a human-review warning.
4. Staff routes the issue instead of answering clinical advice.

## Crowd Intake Loop

1. Audience member dials `AGENTPHONE_FROM_NUMBER`.
2. Aria greets, asks for first + last name → `lookup_patient`.
3. If `match=false`, Aria asks for DOB + reason → `create_patient` inserts the row.
4. New row fades into the dashboard's left queue within ~1s with a green "New" badge.
5. Aria offers 2 slots via `schedule_appointment(list_only:true)` and books one.
6. Clinical questions / "talk to a human" / billing → `transfer_call` bridges to `AGENTPHONE_TRANSFER_TO_NUMBER`.
7. Run `pnpm tsx scripts/reset-crowd-patients.ts` between sessions to wipe crowd intakes.
