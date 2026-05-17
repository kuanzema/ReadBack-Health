import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { DeleteIntakeButton } from "@/components/workbench/delete-intake-button";
import { formatDate, formatPhone } from "@/lib/format";
import type { Patient } from "@/lib/types";

interface PatientProfileProps {
  patient: Patient;
}

export function PatientProfile({ patient }: PatientProfileProps) {
  const { demographics, contact, insurance, careTeam, allergies, problemList, medications, vitals } = patient;
  const fullName = `${demographics.firstName} ${demographics.lastName}`;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Avatar className="size-14">
              <AvatarImage src={`/api/patient-avatar/${patient.id}`} alt="" />
              <AvatarFallback className="text-base">
                {(demographics.firstName[0] ?? "") + (demographics.lastName[0] ?? "")}
              </AvatarFallback>
            </Avatar>
            <div>
              <CardTitle className="text-xl">{fullName}</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                {patient.mrn} &middot; DOB {formatDate(demographics.dateOfBirth)} &middot; {demographics.age}y &middot; {demographics.sex}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2">
            <div className="flex flex-wrap justify-end gap-1.5">
              <Badge variant="outline">{demographics.preferredLanguage}</Badge>
              {insurance.provider && <Badge variant="outline">{insurance.provider}</Badge>}
              {patient.intakeSource === "crowd" && (
                <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-semibold uppercase tracking-wider">
                  Crowd intake
                </Badge>
              )}
            </div>
            {patient.intakeSource === "crowd" && (
              <DeleteIntakeButton patientId={patient.id} patientName={fullName} />
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm md:grid-cols-2">
        <Section title="Contact">
          <Field label="Phone" value={formatPhone(contact.phone)} />
          <Field label="Email" value={contact.email} />
          <Field
            label="Address"
            value={`${contact.address.street}, ${contact.address.city}, ${contact.address.state} ${contact.address.zip}`}
          />
        </Section>

        <Section title="Care Team">
          <Field label="PCP" value={careTeam.primaryCareProvider} />
          {careTeam.specialists.length > 0 && (
            <Field label="Specialists" value={careTeam.specialists.join(" · ")} />
          )}
        </Section>

        <Section title="Active Problems">
          <ul className="space-y-1 text-xs">
            {problemList.map((c) => (
              <li key={c.icd10} className="flex justify-between gap-2">
                <span className="truncate">{c.condition}</span>
                <span className="shrink-0 font-mono text-muted-foreground">{c.icd10}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Medications">
          <ul className="space-y-1 text-xs">
            {medications.slice(0, 6).map((m) => (
              <li key={`${m.name}-${m.startDate}`} className="truncate">
                <span className="font-medium">{m.name}</span> {m.dose} &middot; {m.frequency}
              </li>
            ))}
            {medications.length > 6 && (
              <li className="text-muted-foreground">+{medications.length - 6} more</li>
            )}
          </ul>
        </Section>

        <Section title="Allergies">
          {allergies.length === 0 ? (
            <p className="text-xs text-muted-foreground">None on file</p>
          ) : (
            <ul className="space-y-1 text-xs">
              {allergies.map((a) => (
                <li key={a.substance}>
                  <span className="font-medium">{a.substance}</span>{" "}
                  <span className="text-muted-foreground">
                    {a.reaction} &middot; {a.severity}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Vitals">
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            <Stat label="BP" value={vitals.bloodPressure} />
            <Stat label="HR" value={`${vitals.heartRate} bpm`} />
            <Stat label="O₂" value={`${vitals.oxygenSaturation}%`} />
            <Stat label="BMI" value={vitals.bmi.toFixed(1)} />
          </div>
          <p className="mt-2 text-[10px] text-muted-foreground">
            Recorded {formatDate(vitals.recordedDate)}
          </p>
        </Section>
      </CardContent>
      <Separator />
      <div className="px-6 py-3 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Chart note: </span>
        {patient.chartNote}
      </div>
    </Card>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h3>
      {children}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <p className="text-xs">
      <span className="text-muted-foreground">{label}: </span>
      <span>{value}</span>
    </p>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="text-muted-foreground">{label} </span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
