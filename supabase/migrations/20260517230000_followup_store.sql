create table if not exists public.followup_idempotency_keys (
  idempotency_key text primary key,
  kind text not null check (kind in ('followup_result', 'payment_quote')),
  created_at timestamptz not null default now()
);

create table if not exists public.followup_results (
  idempotency_key text primary key references public.followup_idempotency_keys(idempotency_key) on delete cascade,
  result_id text not null,
  patient_id text not null,
  appointment_id text not null,
  result jsonb not null,
  created_at timestamptz not null,
  sent_at timestamptz
);

create index if not exists followup_results_patient_id_idx
  on public.followup_results(patient_id);

create table if not exists public.followup_payment_quotes (
  idempotency_key text primary key references public.followup_idempotency_keys(idempotency_key) on delete cascade,
  payment_quote_id text not null,
  patient_id text not null,
  appointment_id text not null,
  status text not null,
  payment_status text,
  amount_due_cents integer not null,
  amount_paid_cents integer not null default 0,
  currency text not null default 'USD',
  payment_url text,
  provider text,
  provider_payment_id text unique,
  provider_customer_id text,
  quote jsonb not null,
  created_at timestamptz,
  paid_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists followup_payment_quotes_patient_updated_idx
  on public.followup_payment_quotes(patient_id, updated_at desc);

create index if not exists followup_payment_quotes_appointment_id_idx
  on public.followup_payment_quotes(appointment_id);
