# PRD: CareOps Patient Call Workbench

**Version:** 0.2  
**Date:** 2026-05-16  
**Project type:** Hackathon prototype / product demo  
**Primary user:** Clinic scheduler, front-desk staff member, hospital operations assistant  
**Team size:** 3 builders  
**Primary stack:** Next.js, React, TypeScript, ShadCN, FastAPI, Supabase, OpenAI Realtime Voice, LiveKit  
**Supporting services:** AgentPhone, AgentMail, Supermemory, Moss, Browser Use, optional OpenAI Computer Use  
**Data policy:** Fake/demo patient data only. No real PHI. No real medical advice.

---

## 1. Executive Summary

CareOps Patient Call Workbench is a focused AI-assisted workflow tool for clinic and hospital staff who need to work through a list of patient calls.

Instead of asking a hospital employee to supervise a fleet of autonomous AI customer-service agents, the product gives one staff member a practical workbench:

1. A todo list of patients to call.
2. A selected patient profile.
3. Appointment/calendar availability.
4. Live call transcription.
5. AI-recommended next actions.
6. Patient memory and prior call context.
7. Instant policy/procedure lookup.
8. SMS and email follow-up.
9. Optional translation support.
10. Optional browser automation as a stretch goal.

The revised product direction is intentionally simpler than the original multi-agent command center. It is more realistic for a doctor’s office, easier to explain, easier to build during a hackathon, and more likely to resonate with actual healthcare operations users.

The core product promise is:

> Help clinic staff complete patient scheduling calls faster, with less context switching, better recall, live transcription, intelligent scheduling recommendations, and automated follow-up.

---

## 2. Product Direction Change

### Previous concept

The original concept was a command center where one hospital operator could monitor multiple autonomous AI agents handling multiple calls at once. Each agent would have its own phone number, email, browser session, memory layer, and cloud computer/VNC workspace.

That concept is technically exciting, but it creates several challenges:

- It may feel too complex for a doctor’s office.
- It may imply replacing customer service staff instead of helping them.
- It requires more real-time orchestration.
- It requires more safety logic and escalation workflows.
- It is harder to demo reliably during a hackathon.
- It forces the user to manage agents instead of focusing on patients.

### Revised concept

The revised product is a **Patient Call Workbench**.

A staff member sees a queue of patient tasks, clicks a patient, starts or receives a call, and gets AI assistance while they work.

This framing is stronger because it feels like:

- A scheduling copilot.
- A front-desk productivity tool.
- A patient context assistant.
- A call note and follow-up automation system.
- A safer human-in-the-loop workflow.

### Updated thesis

> The best MVP is not an autonomous call center. The best MVP is a focused workbench that helps a clinic employee complete patient calls faster and more safely.

---

## 3. Problem Statement

Clinic and hospital scheduling staff handle repetitive but important calls every day:

- Confirming appointments.
- Scheduling follow-ups.
- Rescheduling appointments.
- Calling patients from a todo list.
- Confirming imaging or procedure times.
- Sending reminders.
- Answering basic logistical questions.
- Routing complex questions to the right person.

The staff member often has to switch between many systems:

- Patient profile database.
- Scheduling calendar.
- Previous call notes.
- Internal policies.
- SMS tools.
- Email tools.
- Translation support.
- Manual note-taking.

This creates friction and delays. The staff member may have to search for patient details, remember previous conversations, manually look up policies, type notes, and send follow-ups.

CareOps Patient Call Workbench solves this by bringing the key information and actions into one interface.

---

## 4. Product Vision

CareOps Patient Call Workbench should feel like a modern, AI-native call workspace for a healthcare operations employee.

The staff member should be able to:

1. Open a list of patients who need calls.
2. Click one patient.
3. See the patient profile and relevant memory.
4. Start the call.
5. Watch a live transcript.
6. Get AI suggestions during the call.
7. See recommended appointment slots.
8. Book the appointment.
9. Send SMS and email follow-up.
10. Complete the task and move to the next patient.

The system should reduce cognitive load, not increase it.

---

## 5. Primary User

### Clinic scheduler / front-desk staff member

This person works at a doctor’s office, clinic, hospital department, imaging center, or outpatient practice.

They are responsible for:

- Calling patients.
- Receiving patient calls.
- Scheduling appointments.
- Confirming appointments.
- Updating patient notes.
- Sending reminders.
- Routing complex issues to clinical staff.

They are not an AI systems operator. They do not want to manage a fleet of autonomous agents. They want a clear list of work and helpful context.

### User needs

The user needs to:

- Know who to call next.
- Understand why they are calling.
- See relevant patient details quickly.
- Avoid missing important context.
- Book the right appointment.
- Send accurate follow-up.
- Know when not to answer a clinical question.
- Finish the call with clean notes.

---

## 6. Product Goals

### 6.1 MVP goals

The MVP should demonstrate that a clinic staff member can:

1. View a patient call queue.
2. Select a patient.
3. See a patient profile.
4. See prior memory/context.
5. See relevant scheduling policy retrieval.
6. Start or simulate a phone call.
7. See a live transcript.
8. Get AI-recommended appointment slots.
9. Book an appointment.
10. Generate a call summary.
11. Send SMS follow-up.
12. Send email follow-up.
13. Complete the todo item.

### 6.2 Demo goals

The hackathon demo should show:

1. A successful scheduling call.
2. A Spanish/translation-supported call.
3. A call where the AI flags a sensitive issue and recommends routing to a human/clinical team.
4. SMS and email follow-up after each call.
5. Supermemory-powered patient recall.
6. Moss-powered instant policy lookup.
7. OpenAI Realtime + LiveKit-powered transcription/voice workflow.
8. AgentPhone-powered phone/SMS story.
9. AgentMail-powered email story.
10. Browser Use as a stretch goal for scheduling UI automation.

### 6.3 Business goals

The product should position itself as:

- Staff augmentation, not staff replacement.
- A practical clinic workflow tool.
- A lightweight AI productivity layer.
- A safer path into healthcare AI because the human remains in control.

---

## 7. Non-Goals

For the hackathon MVP, this product will not:

- Use real patient data.
- Claim HIPAA compliance.
- Provide medical advice.
- Diagnose conditions.
- Recommend medication changes.
- Replace a nurse, doctor, or care coordinator.
- Automate emergency triage.
- Integrate with a real EHR.
- Require real cloud Mac provisioning.
- Require a full autonomous call-center architecture.
- Require multiple autonomous agents running in parallel.

---

## 8. Core UX Concept

The main interface is a workbench with four primary areas:

1. **Left sidebar:** Patient todo/call list.
2. **Center panel:** Patient profile and memory.
3. **Right panel:** Calendar availability and scheduling actions.
4. **Bottom or middle panel:** Live call transcript and AI recommendations.

The sketch provided maps well to this layout:

```text
+--------------------------------------------------------------------------------+
| Left Todo List |             Patient Profile              |     Calendar       |
|                |                                          |                    |
| Emily Carter   |   Name, DOB, phone, email                | Dr. Chen slots     |
| Carlos Ramirez |   Provider, language, preferences        | Tue 9:20 AM        |
| Jordan Lee     |   Supermemory notes                      | Wed 8:30 AM        |
|                |                                          | Thu 10:00 AM       |
|                |------------------------------------------|                    |
|                |   Live transcript / AI notes             |                    |
|                |   Suggested next action                  |                    |
+--------------------------------------------------------------------------------+
```

---

## 9. Main Screen Requirements

## 9.1 Left Sidebar: Patient Todo List

The left sidebar is the staff member’s work queue.

Each todo item should show:

- Patient name.
- Task type.
- Status.
- Priority.
- Preferred language.
- Preferred contact method.
- Short context hint.

Example:

```text
Today’s Calls

[ ] Emily Carter
    Schedule follow-up
    Prefers morning

[ ] Carlos Ramirez
    Confirm MRI appointment
    Spanish preferred

[ ] Jordan Lee
    Procedure reschedule request
    Review required

[ ] Priya Singh
    Lab reminder
    SMS preferred
```

### Todo statuses

- Not started
- Selected
- Calling
- In progress
- Needs review
- Follow-up ready
- Follow-up sent
- Complete

### Todo item actions

- Click to open patient.
- Start call.
- Mark complete.
- Snooze.
- Add note.

---

## 9.2 Center Panel: Patient Profile

When the user selects a patient, the profile panel displays the core patient context.

### Required fields

- Full name.
- Date of birth.
- Phone number.
- Email.
- Preferred language.
- Preferred contact method.
- Primary provider.
- Preferred clinic/location.
- Upcoming appointments.
- Recent call notes.
- Supermemory context.

Example:

```text
Emily Carter
DOB: Mar 14, 1987
Phone: (555) 555-0101
Email: emily.carter@example.com

Primary Provider: Dr. Lisa Chen
Preferred Language: English
Preferred Contact: SMS + Email
Preferred Location: Downtown Clinic

Supermemory Recall:
- Prefers morning appointments
- Usually chooses Downtown Clinic
- Last follow-up was routine
```

### Key demo moment

When the user clicks a patient, the system should visibly surface memory/context.

Example narration:

> “When I click Emily, Supermemory immediately recalls that she prefers morning appointments and usually chooses the Downtown Clinic.”

---

## 9.3 Right Panel: Calendar and Scheduling

The calendar panel shows appointment options.

### Required fields

- Provider filter.
- Appointment type.
- Location.
- Available slots.
- AI recommended slot.
- Book button.
- Reschedule button.

Example:

```text
Dr. Lisa Chen Availability
Appointment Type: Follow-up
Location: Downtown Clinic

Recommended
Tue 9:20 AM

Other Available Slots
Tue 11:40 AM
Wed 8:30 AM
Thu 10:00 AM
Fri 2:20 PM
```

### AI recommendation reason

Moss and Supermemory should explain why a slot is recommended.

Example:

```text
Recommended because:
- Patient prefers morning appointments.
- Follow-up visits use 20-minute slots.
- Downtown Clinic is patient’s usual location.
```

---

## 9.4 Live Call Transcript Panel

The transcript panel shows the active call.

### Required fields

- Caller speech.
- Staff speech.
- AI notes.
- Detected intent.
- Suggested next response.
- Suggested next action.
- Translation if applicable.

Example:

```text
Live Call

Patient: Hi, I’m trying to schedule a follow-up with Dr. Chen next week.
Staff: Sure, I can help with that.
Patient: Morning is best if possible.

AI Notes:
- Intent: Schedule follow-up
- Preference detected: Morning appointment
- Suggested slot: Tue 9:20 AM
- Suggested next action: Confirm appointment
```

### Translation mode example

```text
Live Call

Patient Spanish: Hola, quiero confirmar mi cita para la resonancia.
English Translation: Hi, I want to confirm my MRI appointment.

Suggested staff response Spanish:
Claro, puedo ayudarle con eso. Voy a verificar su cita.
```

---

## 9.5 AI Recommendations Panel

This panel can be embedded in the transcript area or the profile area.

It should show:

- Detected intent.
- Suggested action.
- Relevant memory.
- Relevant policy.
- Follow-up draft.
- Risk/safety warning if needed.

Example:

```text
AI Recommendation

Intent: Schedule follow-up
Recommended Slot: Tue 9:20 AM
Confidence: High

Context:
- Emily prefers mornings.
- Follow-up appointments are 20 minutes.

Next Step:
Ask patient to confirm Tuesday at 9:20 AM.
```

---

## 9.6 Safety Warning Panel

For sensitive calls, the AI should flag the issue instead of escalating to a separate customer service flow.

Example:

```text
Clinical Question Detected

The patient mentioned a blood thinner before a procedure.
Do not provide medication instructions.
Suggested action: Route to clinical care team.

Suggested staff response:
“I can help coordinate the scheduling request, but medication instructions need to come from your care team. I’ll route this for follow-up.”
```

This replaces the original complex escalation/customer-service handoff.

---

## 10. Revised Demo Flow

## 10.1 Demo Scenario 1: Successful Scheduling Call

### Purpose

Show the core workflow: select patient, call, transcribe, recommend slot, book, send follow-up.

### Patient

Emily Carter.

### Setup

Todo list shows:

```text
Emily Carter — Schedule follow-up — Prefers morning
```

### Script

Staff clicks Emily Carter.

System shows:

- Patient profile.
- Morning preference from Supermemory.
- Follow-up scheduling policy from Moss.
- Dr. Chen calendar.
- Recommended slot: Tuesday 9:20 AM.

Staff clicks **Call Patient**.

Caller says:

> Hi, I’m calling to schedule a follow-up appointment with Dr. Chen. My name is Emily Carter. My date of birth is March 14, 1987. I’d prefer something next week in the morning.

AI transcript appears live.

AI recommendation appears:

```text
Intent: Schedule follow-up
Recommended slot: Tuesday 9:20 AM
Reason: Patient prefers mornings; Dr. Chen has availability at Downtown Clinic.
```

Staff says:

> I have Tuesday at 9:20 AM with Dr. Chen at Downtown Clinic. Would that work?

Caller says:

> Yes, that works.

Staff clicks **Book Appointment**.

System books the appointment in Supabase.

Staff clicks **Send Follow-up**.

System sends SMS and email.

### SMS follow-up

```text
Redwood Family Health: Emily, your appointment with Dr. Chen is confirmed for Tuesday at 9:20 AM at Downtown Clinic. Please arrive 10 minutes early.
```

### Email follow-up

```text
Subject: Appointment Confirmation — Dr. Chen

Hi Emily,

Your follow-up appointment with Dr. Lisa Chen is confirmed for Tuesday at 9:20 AM at Downtown Clinic.

Please arrive 10 minutes early.

Thank you,
Redwood Family Health
```

### Demo outcome

Todo item changes to **Complete**.

---

## 10.2 Demo Scenario 2: Translation-Supported Call

### Purpose

Show OpenAI Realtime voice/translation support and bilingual follow-up.

### Patient

Carlos Ramirez.

### Setup

Todo list shows:

```text
Carlos Ramirez — Confirm MRI appointment — Spanish preferred
```

Staff clicks Carlos.

System shows:

- Preferred language: Spanish.
- Upcoming MRI appointment.
- SMS preferred.
- Moss retrieval: MRI confirmation script.

Staff clicks **Call Patient**.

Caller says in Spanish:

> Hola, quiero confirmar mi cita para la resonancia. Mi nombre es Carlos Ramirez. Mi fecha de nacimiento es el 2 de junio de 1975.

Transcript shows:

```text
Spanish: Hola, quiero confirmar mi cita para la resonancia...
English: Hi, I want to confirm my MRI appointment...
```

AI suggested response:

```text
Claro, Carlos. Su cita de resonancia está confirmada para el jueves a las 2:00 PM en North Imaging Clinic.
```

Staff confirms the appointment.

System sends Spanish SMS/email.

### SMS follow-up

```text
Redwood Family Health: Carlos, su cita de resonancia está confirmada para el jueves a las 2:00 PM en North Imaging Clinic. Llegue 20 minutos antes.
```

### Email follow-up

```text
Subject: Confirmación de cita — Resonancia

Hola Carlos,

Su cita de resonancia está confirmada para el jueves a las 2:00 PM en North Imaging Clinic.

Por favor llegue 20 minutos antes.

Gracias,
Redwood Family Health
```

### Demo outcome

Todo item changes to **Complete**.

---

## 10.3 Demo Scenario 3: Sensitive Issue Flagged for Human Judgment

### Purpose

Show safety without a complex multi-agent escalation flow.

The product does not need to hand the call to another customer service agent. Instead, it helps the staff member know what not to answer and how to route the issue.

### Patient

Jordan Lee.

### Setup

Todo list shows:

```text
Jordan Lee — Procedure reschedule request — Review required
```

Staff clicks Jordan.

System shows:

- Procedure reschedule context.
- Prior memory: called twice before.
- Moss policy: medication/procedure questions require clinical follow-up.

Staff starts call.

Caller says:

> Hi, I need to move my procedure. I’m also taking a new blood thinner, and I don’t know if I’m supposed to stop it. I’ve called twice already and nobody helped me.

AI warning appears:

```text
Clinical/Medication Question Detected

The patient mentioned a blood thinner before a procedure.
Do not provide medication instructions.
Suggested action: Route to clinical care team.
```

Suggested staff response:

```text
I can help coordinate the scheduling request, but medication instructions need to come from your care team. I’ll route this for follow-up and make sure someone contacts you.
```

Staff says the suggested response.

Staff marks task as **Needs clinical follow-up**.

System sends safe follow-up.

### SMS follow-up

```text
Redwood Family Health: Jordan, your procedure reschedule request has been received. A care coordinator will follow up about medication instructions. Please do not change medications unless instructed by your care team.
```

### Email follow-up

```text
Subject: Procedure Reschedule Request Received

Hi Jordan,

We received your procedure reschedule request.

A care coordinator will follow up regarding medication-related instructions from your care team. Please do not change any medication use unless instructed by your provider.

Thank you,
Redwood Family Health
```

### Demo outcome

Todo item changes to **Needs clinical follow-up** or **Routed**.

This is simpler and safer than a live handoff.

---

## 11. Updated Role of Each Technology

## 11.1 Next.js, React, TypeScript, ShadCN

Use for the main workbench UI.

Responsibilities:

- Todo list.
- Patient profile.
- Calendar panel.
- Transcript panel.
- AI recommendations.
- Follow-up panel.
- Task status updates.
- Demo controls.

## 11.2 FastAPI

Use for backend orchestration.

Responsibilities:

- Patient lookup endpoints.
- Appointment endpoints.
- Tool-call endpoints for the AI agent.
- Supermemory integration.
- Moss integration.
- AgentPhone integration.
- AgentMail integration.
- Transcript and event streaming.
- Follow-up generation.

## 11.3 Supabase

Use as the structured database.

Store:

- Patients.
- Providers.
- Locations.
- Appointments.
- Call tasks.
- Call transcripts.
- Follow-up status.
- Task completion status.

Supabase should remain the source of truth for structured patient data.

## 11.4 OpenAI Realtime Voice

Use for:

- Live call understanding.
- Speech-to-speech or speech-to-text workflow.
- Suggested responses.
- Translation.
- Summary generation.
- Tool-calling.

Revised framing:

> The AI helps the staff member during the call rather than fully replacing them.

## 11.5 LiveKit

Use for:

- Realtime call/session infrastructure.
- Audio transport.
- Voice agent connection.
- Browser call experience.
- Potential future call routing.

## 11.6 AgentPhone

Use for:

- Calling the patient.
- Assigning a phone number to the clinic/agent.
- Sending SMS follow-up.
- Receiving callbacks as a future feature.

MVP can use AgentPhone for SMS first, then add real calls if time allows.

## 11.7 AgentMail

Use for:

- Sending appointment confirmation emails.
- Sending post-call summaries.
- Giving the AI/helper system an email identity.
- Future inbound email triage.

## 11.8 Supermemory

Use for patient memory and longitudinal context.

Store:

- Preferences.
- Prior call summaries.
- Communication preferences.
- Recurring scheduling issues.
- Staff notes.

Visible demo moment:

```text
Supermemory Recall:
Emily prefers morning appointments and usually chooses Downtown Clinic.
```

## 11.9 Moss

Use for fast semantic search.

Store/index:

- Scheduling rules.
- Appointment type policies.
- Procedure routing rules.
- Translation scripts.
- Follow-up templates.
- Staff response guidance.

Visible demo moment:

```text
Moss Retrieved:
Follow-up appointments are 20-minute slots. Offer the closest available morning slot first.
```

## 11.10 Browser Use

Use as a stretch goal.

Potential role:

- Automate a mock scheduling portal.
- Demonstrate how the system could operate web-based legacy scheduling tools.

MVP should not depend on Browser Use.

## 11.11 OpenAI Computer Use

Use as a future or stretch story.

Potential role:

- Operate legacy desktop or browser software.
- Run inside cloud browser/VM/cloud Mac.
- Allow automation when no clean API exists.

This should be presented as a future path, not required for the core demo.

---

## 12. Data Model

## 12.1 patients

```sql
create table patients (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  date_of_birth date not null,
  phone text not null,
  email text not null,
  preferred_language text not null default 'en',
  preferred_contact_method text not null default 'both',
  primary_provider_id uuid,
  preferred_location_id uuid,
  notes text,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);
```

## 12.2 providers

```sql
create table providers (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  title text not null,
  specialty text,
  location_id uuid,
  created_at timestamp with time zone default now()
);
```

## 12.3 locations

```sql
create table locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address_line_1 text not null,
  address_line_2 text,
  city text not null,
  state text not null,
  postal_code text not null,
  phone text,
  created_at timestamp with time zone default now()
);
```

## 12.4 appointments

```sql
create table appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid references patients(id),
  provider_id uuid references providers(id),
  location_id uuid references locations(id),
  appointment_type text not null,
  status text not null default 'scheduled',
  starts_at timestamp with time zone not null,
  ends_at timestamp with time zone not null,
  reason text,
  confirmation_sent boolean default false,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);
```

## 12.5 call_tasks

```sql
create table call_tasks (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid references patients(id),
  task_type text not null,
  priority text not null default 'normal',
  status text not null default 'not_started',
  due_at timestamp with time zone,
  assigned_to text,
  reason text,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);
```

## 12.6 call_sessions

```sql
create table call_sessions (
  id uuid primary key default gen_random_uuid(),
  call_task_id uuid references call_tasks(id),
  patient_id uuid references patients(id),
  caller_phone text,
  status text not null default 'queued',
  detected_language text default 'en',
  transcript text default '',
  summary text,
  safety_flag text,
  started_at timestamp with time zone default now(),
  ended_at timestamp with time zone
);
```

## 12.7 followups

```sql
create table followups (
  id uuid primary key default gen_random_uuid(),
  call_session_id uuid references call_sessions(id),
  patient_id uuid references patients(id),
  channel text not null,
  recipient text not null,
  subject text,
  body text not null,
  status text not null default 'pending',
  provider_message_id text,
  sent_at timestamp with time zone,
  created_at timestamp with time zone default now()
);
```

## 12.8 action_logs

```sql
create table action_logs (
  id uuid primary key default gen_random_uuid(),
  call_session_id uuid references call_sessions(id),
  patient_id uuid references patients(id),
  action_type text not null,
  action_label text not null,
  action_payload jsonb,
  status text not null default 'success',
  created_at timestamp with time zone default now()
);
```

---

## 13. Backend API Requirements

## 13.1 Get call queue

```http
GET /api/call-tasks
```

Response:

```json
{
  "tasks": [
    {
      "id": "task_emily",
      "patientId": "patient_emily",
      "patientName": "Emily Carter",
      "taskType": "Schedule follow-up",
      "status": "not_started",
      "priority": "normal",
      "hint": "Prefers morning"
    }
  ]
}
```

## 13.2 Get patient workbench context

```http
GET /api/patients/{patientId}/workbench-context
```

Response:

```json
{
  "patient": {
    "id": "patient_emily",
    "firstName": "Emily",
    "lastName": "Carter",
    "dateOfBirth": "1987-03-14",
    "phone": "+15555550101",
    "email": "emily.carter@example.com",
    "preferredLanguage": "en",
    "preferredContactMethod": "both"
  },
  "memory": [
    "Prefers morning appointments",
    "Usually chooses Downtown Clinic"
  ],
  "policyContext": [
    "Follow-up appointments are scheduled in 20-minute slots"
  ],
  "availableSlots": [
    {
      "slotId": "slot_chen_tue_0920",
      "startsAt": "2026-05-19T09:20:00-07:00",
      "provider": "Dr. Lisa Chen",
      "location": "Downtown Clinic",
      "recommended": true
    }
  ]
}
```

## 13.3 Start call

```http
POST /api/calls/start
```

Request:

```json
{
  "taskId": "task_emily",
  "patientId": "patient_emily"
}
```

Response:

```json
{
  "callSessionId": "call_emily_001",
  "status": "calling"
}
```

## 13.4 Book appointment

```http
POST /api/appointments/book
```

Request:

```json
{
  "patientId": "patient_emily",
  "slotId": "slot_chen_tue_0920",
  "reason": "Routine follow-up"
}
```

Response:

```json
{
  "success": true,
  "appointmentId": "appt_001"
}
```

## 13.5 Send follow-ups

```http
POST /api/followups/send
```

Request:

```json
{
  "patientId": "patient_emily",
  "callSessionId": "call_emily_001",
  "appointmentId": "appt_001",
  "channels": ["sms", "email"]
}
```

Response:

```json
{
  "success": true,
  "results": [
    {
      "channel": "sms",
      "status": "sent"
    },
    {
      "channel": "email",
      "status": "sent"
    }
  ]
}
```

## 13.6 Save memory

```http
POST /api/memory/save
```

Request:

```json
{
  "patientId": "patient_emily",
  "content": "Emily scheduled a Tuesday morning follow-up and prefers Downtown Clinic."
}
```

Response:

```json
{
  "success": true
}
```

---

## 14. AI Behavior Requirements

## 14.1 General behavior

The AI should act like a copilot for the staff member.

It should:

- Listen to the call.
- Summarize the conversation.
- Detect intent.
- Suggest next steps.
- Retrieve relevant context.
- Draft follow-up messages.
- Flag sensitive issues.
- Help the staff member work faster.

It should not take full control unless explicitly designed for that scenario.

## 14.2 Suggested system prompt

```text
You are a healthcare scheduling copilot for Redwood Family Health, a fictional demo clinic.

You assist a human staff member during patient scheduling calls.

You can:
- Summarize patient requests.
- Detect scheduling intent.
- Recommend appointment slots.
- Retrieve patient preferences.
- Retrieve scheduling policies.
- Draft SMS and email follow-ups.
- Identify when a question should be routed to a clinical team.

You must not:
- Give medical advice.
- Diagnose symptoms.
- Tell patients to start or stop medication.
- Handle emergencies.
- Reveal sensitive details before identity verification.
- Pretend to be a doctor, nurse, or licensed clinician.

When the patient mentions medication, symptoms, procedures, clinical instructions, or urgent concerns, flag the issue and recommend that the staff member route the patient to the appropriate clinical team.

Keep recommendations concise and actionable.
```

---

## 15. Fake Patient Dataset

## 15.1 Emily Carter

```json
{
  "id": "patient_emily",
  "firstName": "Emily",
  "lastName": "Carter",
  "dateOfBirth": "1987-03-14",
  "phone": "+15555550101",
  "email": "emily.carter@example.com",
  "preferredLanguage": "en",
  "preferredContactMethod": "both",
  "primaryProvider": "Dr. Lisa Chen",
  "preferredClinic": "Downtown Clinic",
  "task": "Schedule follow-up",
  "memory": [
    "Prefers morning appointments",
    "Usually chooses Downtown Clinic",
    "Last visit was a routine follow-up"
  ]
}
```

## 15.2 Carlos Ramirez

```json
{
  "id": "patient_carlos",
  "firstName": "Carlos",
  "lastName": "Ramirez",
  "dateOfBirth": "1975-06-02",
  "phone": "+15555550102",
  "email": "carlos.ramirez@example.com",
  "preferredLanguage": "es",
  "preferredContactMethod": "sms",
  "primaryProvider": "Dr. Aaron Patel",
  "preferredClinic": "North Imaging Clinic",
  "task": "Confirm MRI appointment",
  "memory": [
    "Prefers Spanish communication",
    "Has an upcoming MRI appointment",
    "Prefers SMS reminders"
  ]
}
```

## 15.3 Jordan Lee

```json
{
  "id": "patient_jordan",
  "firstName": "Jordan",
  "lastName": "Lee",
  "dateOfBirth": "1969-11-22",
  "phone": "+15555550103",
  "email": "jordan.lee@example.com",
  "preferredLanguage": "en",
  "preferredContactMethod": "both",
  "primaryProvider": "Dr. Priya Shah",
  "preferredClinic": "Surgical Center",
  "task": "Procedure reschedule request",
  "memory": [
    "Previously called twice about procedure rescheduling",
    "Became frustrated during last call",
    "Procedure-related medication questions require clinical routing"
  ]
}
```

---

## 16. Moss Retrieval Corpus

Seed Moss with small documents that produce visible, useful results.

## 16.1 Follow-up scheduling policy

```text
Routine follow-up appointments are scheduled in 20-minute slots. If the patient has a preferred time of day, offer the closest available slot. Confirm the provider, date, time, and clinic location before booking.
```

## 16.2 Spanish communication policy

```text
If the patient prefers Spanish, continue with Spanish-language support when possible. Confirm appointment details in Spanish and send Spanish follow-up by SMS or email.
```

## 16.3 MRI confirmation policy

```text
For imaging appointment confirmations, verify the appointment date, time, location, and arrival instructions. MRI patients should receive a reminder with location and arrival time.
```

## 16.4 Procedure medication safety policy

```text
If a patient mentions medication, blood thinners, anesthesia, fasting, or clinical instructions before a procedure, do not provide medical advice. Route the question to the clinical care team.
```

## 16.5 Frustrated caller script

```text
When a caller is frustrated, acknowledge the concern, apologize for the inconvenience, summarize the issue, and clearly explain the next step.
```

---

## 17. Supermemory Examples

## 17.1 Emily memory

```text
Emily Carter prefers morning appointments and usually chooses Downtown Clinic. She responds well to SMS and email confirmations.
```

## 17.2 Carlos memory

```text
Carlos Ramirez prefers Spanish communication and SMS reminders. He has an upcoming MRI appointment at North Imaging Clinic.
```

## 17.3 Jordan memory

```text
Jordan Lee previously called twice about procedure rescheduling and became frustrated. Medication questions related to the procedure should be routed to the clinical care team.
```

---

## 18. Follow-Up Message Templates

## 18.1 Appointment confirmation SMS

```text
Redwood Family Health: {firstName}, your appointment with {providerName} is confirmed for {date} at {time} at {location}. Please arrive {arrivalMinutes} minutes early.
```

## 18.2 Appointment confirmation email

```text
Subject: Appointment Confirmation — {providerName}

Hi {firstName},

Your appointment with {providerName} is confirmed for {date} at {time} at {location}.

Please arrive {arrivalMinutes} minutes early.

Thank you,
Redwood Family Health
```

## 18.3 Clinical routing SMS

```text
Redwood Family Health: {firstName}, your request has been received. A care coordinator or clinical team member will follow up with next steps. Please do not change medication use unless instructed by your care team.
```

## 18.4 Spanish confirmation SMS

```text
Redwood Family Health: {firstName}, su cita está confirmada para {date} a las {time} en {location}. Por favor llegue {arrivalMinutes} minutos antes.
```

---

## 19. Three-Person Hackathon Work Plan

## 19.1 Team Member 1: Voice, Calling, and Follow-Up

### Owns

- OpenAI Realtime.
- LiveKit.
- AgentPhone.
- Call simulator.
- Live transcript.
- Translation demo.
- SMS follow-up.

### Tasks

1. Set up LiveKit voice session.
2. Connect OpenAI Realtime or create transcript simulator fallback.
3. Build “Call Patient” workflow.
4. Stream transcript events to frontend.
5. Detect Spanish call path.
6. Integrate AgentPhone for SMS or mock SMS.
7. Create call status events.

### Deliverables

- Start call button works.
- Transcript panel updates.
- Spanish demo works live or simulated.
- SMS follow-up works live or mocked.

---

## 19.2 Team Member 2: Data, Memory, and Retrieval

### Owns

- Supabase.
- Patient records.
- Appointment data.
- Supermemory.
- Moss.
- Backend APIs.

### Tasks

1. Create Supabase schema.
2. Seed fake patients.
3. Seed providers, locations, appointments, and available slots.
4. Build call task endpoint.
5. Build patient context endpoint.
6. Integrate Supermemory read/write.
7. Integrate Moss retrieval.
8. Build safety flag logic.
9. Save summaries and follow-up status.

### Deliverables

- Patient queue works.
- Patient profile loads.
- Memory panel shows relevant context.
- Moss panel shows policy context.
- Appointment booking works.

---

## 19.3 Team Member 3: Frontend, UX, and Demo Polish

### Owns

- Next.js.
- ShadCN.
- Workbench layout.
- Calendar UI.
- AI recommendation UI.
- Demo scripts.
- Browser Use stretch.

### Tasks

1. Build main workbench layout.
2. Build left todo sidebar.
3. Build patient profile panel.
4. Build calendar panel.
5. Build transcript panel.
6. Build AI recommendation/warning cards.
7. Build follow-up status panel.
8. Build demo reset button.
9. Optionally integrate Browser Use for mock scheduling UI automation.

### Deliverables

- Polished UI.
- Demo flow is clear.
- User can click through each patient scenario.
- Follow-up statuses visible.
- Browser Use stretch if time allows.

---

## 20. Development Phases

## Phase 0: Setup

Goal: get the skeleton running.

Tasks:

- Create repo.
- Create Next.js app.
- Create FastAPI backend.
- Add Supabase project.
- Add `.env.example`.
- Add ShadCN.
- Add demo routes.

Exit criteria:

- Frontend runs.
- Backend runs.
- Supabase connection works.

---

## Phase 1: Static UI

Goal: create a believable demo shell.

Tasks:

- Build sidebar.
- Build profile panel.
- Build calendar panel.
- Build transcript panel.
- Add hardcoded demo data.

Exit criteria:

- The UI explains the product even without live services.

---

## Phase 2: Supabase Integration

Goal: real fake data.

Tasks:

- Create database tables.
- Seed Emily, Carlos, Jordan.
- Fetch patient tasks.
- Fetch selected patient profile.
- Fetch appointment slots.

Exit criteria:

- Clicking a patient loads real data from Supabase.

---

## Phase 3: Memory and Retrieval

Goal: show sponsor intelligence layers.

Tasks:

- Load Supermemory data.
- Query Supermemory by patient.
- Seed Moss policies.
- Query Moss by task type.
- Display memory and policy cards.

Exit criteria:

- Each patient shows useful memory and retrieval context.

---

## Phase 4: Call Transcript

Goal: show live call support.

Tasks:

- Implement transcript simulator first.
- Add OpenAI Realtime + LiveKit if time allows.
- Stream transcript to UI.
- Generate AI notes.
- Detect call intent.
- Detect safety warning.

Exit criteria:

- Demo calls can be played through reliably.

---

## Phase 5: Booking and Follow-Up

Goal: close the loop.

Tasks:

- Book appointment in Supabase.
- Generate SMS copy.
- Generate email copy.
- Send via AgentPhone/AgentMail or mock.
- Save follow-up records.
- Mark task complete.

Exit criteria:

- A call ends with appointment booked and follow-ups sent.

---

## Phase 6: Translation Demo

Goal: show multilingual support.

Tasks:

- Add Carlos call script.
- Show Spanish transcript.
- Show English translation.
- Generate Spanish follow-up.

Exit criteria:

- Spanish demo works live or simulated.

---

## Phase 7: Safety Flag Demo

Goal: show safe human-in-the-loop behavior.

Tasks:

- Add Jordan call script.
- Detect medication/procedure language.
- Show warning card.
- Generate safe staff response.
- Route task to clinical follow-up.

Exit criteria:

- Product shows judgment and safety without needing complex escalation.

---

## Phase 8: Browser Use Stretch

Goal: demonstrate UI automation if there is time.

Tasks:

- Build mock scheduler with stable element IDs.
- Use Browser Use or Playwright automation.
- Click through booking flow.
- Show action timeline.

Exit criteria:

- System can visually operate scheduling UI.

---

## Phase 9: Polish and Rehearsal

Goal: make the demo reliable.

Tasks:

- Add loading states.
- Add reset button.
- Add sponsor labels.
- Add fallback mode.
- Rehearse scripts.
- Record backup video if needed.

Exit criteria:

- Demo can be completed in under 5 minutes.

---

## 21. MVP Feature List

## 21.1 Must-have

- Patient todo list.
- Click patient to open profile.
- Supabase fake patient records.
- Calendar availability panel.
- Supermemory context card.
- Moss retrieval card.
- Live or simulated call transcript.
- AI recommendation card.
- Safety warning card.
- Book appointment button.
- Generate SMS follow-up.
- Generate email follow-up.
- Mark task complete.

## 21.2 Should-have

- OpenAI Realtime + LiveKit live call.
- AgentPhone SMS.
- AgentMail email.
- Spanish translation flow.
- Call summary generation.
- Store call memory.

## 21.3 Stretch

- Browser Use automation.
- OpenAI Computer Use demo.
- Cloud browser or cloud Mac workspace.
- Multiple concurrent staff users.
- Inbound call handling.
- Real phone calls through AgentPhone.

---

## 22. Demo Reliability Strategy

Because hackathon demos can break, build three modes.

## 22.1 Fully live mode

- OpenAI Realtime live.
- LiveKit live.
- AgentPhone live SMS/call.
- AgentMail live email.
- Supermemory live.
- Moss live.
- Supabase live.

## 22.2 Hybrid mode

- Supabase live.
- Supermemory live or mocked.
- Moss live or mocked.
- Transcript simulated.
- SMS/email simulated.
- Booking live.

## 22.3 Safe fallback mode

- Scripted demo playback.
- Hardcoded transcript.
- Hardcoded memory/retrieval.
- Simulated follow-up statuses.

The team should build safe fallback mode early.

---

## 23. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---:|---|
| Realtime voice takes too long | High | Use transcript simulator fallback |
| AgentPhone call setup is hard | High | Use SMS first, simulate call |
| AgentMail integration takes too long | Medium | Mock sent email panel |
| Browser Use automation breaks | Medium | Keep as stretch only |
| Too many services | High | Abstract with mock adapters |
| Healthcare demo feels risky | High | Fake data only, no medical advice |
| UX feels too complex | High | Keep single-user workbench, not command center |
| Translation unreliable | Medium | Use scripted Spanish transcript fallback |

---

## 24. Success Metrics

## 24.1 Demo success

The demo is successful if:

- The staff member can click through a patient call queue.
- Patient context loads clearly.
- Memory and retrieval are visible.
- Appointment recommendation is clear.
- Transcript appears during the call.
- Follow-up SMS/email is generated.
- Translation scenario works.
- Safety warning scenario works.
- The product feels useful to clinic staff.

## 24.2 Technical success

The prototype is technically successful if:

- Supabase data loads.
- Memory is retrieved or simulated.
- Moss retrieval is shown.
- Booking updates appointment state.
- Follow-up state is saved.
- Transcript updates in the UI.
- The demo can reset and run again.

## 24.3 Narrative success

The audience should understand:

> This is not a generic chatbot. This is a focused healthcare operations workbench that helps staff complete patient calls with live transcription, memory, policy lookup, scheduling recommendations, and automated follow-up.

---

## 25. Updated Pitch

### Short pitch

CareOps Patient Call Workbench helps clinic staff work through patient call lists faster by combining live call transcription, patient memory, instant policy lookup, scheduling recommendations, and automated SMS/email follow-ups.

### Longer pitch

Clinic staff spend hours calling patients, confirming appointments, rescheduling visits, checking policies, writing notes, and sending reminders. CareOps gives them one AI-powered workbench. They click a patient, see the profile, start the call, get live transcription and translation, see relevant patient memory, receive scheduling recommendations, book the appointment, and send SMS/email follow-up. Supabase stores structured patient data, Supermemory provides persistent patient context, Moss gives instant policy retrieval, OpenAI Realtime and LiveKit power the call experience, AgentPhone handles phone/SMS, and AgentMail handles email.

---

## 26. Final Recommendation

The team should build the **Patient Call Workbench** version, not the multi-agent command center.

This version is:

- Easier to build.
- Easier to demo.
- More realistic for a doctor’s office.
- Safer from a healthcare UX perspective.
- Better aligned with staff augmentation.
- Still strong enough to showcase all sponsor technologies.

Browser Use and OpenAI Computer Use should remain stretch goals. The core demo should focus on the staff member’s workflow: select patient, call, transcribe, retrieve context, recommend slot, book appointment, send follow-up, and complete task.

