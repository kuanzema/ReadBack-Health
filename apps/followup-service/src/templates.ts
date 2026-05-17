import type { FollowUpChannel, FollowUpRequest } from "@readback/contracts";

export type FollowUpMessage = {
  subject?: string;
  text: string;
  html?: string;
};

export function renderFollowUpMessage(
  request: FollowUpRequest,
  channel: FollowUpChannel,
): FollowUpMessage {
  if (request.followup_reason !== "appointment_confirmed") {
    throw new Error(`Unsupported follow-up reason: ${request.followup_reason}`);
  }

  return request.language === "zh-CN"
    ? renderChineseAppointmentConfirmation(request, channel)
    : renderEnglishAppointmentConfirmation(request, channel);
}

function renderEnglishAppointmentConfirmation(
  request: FollowUpRequest,
  channel: FollowUpChannel,
): FollowUpMessage {
  const arrivalLine = renderArrivalLine(request, "en");
  const text = [
    `${request.clinic.name}: Your appointment with ${request.appointment.provider_name} is confirmed for ${request.appointment.start_display} at ${request.appointment.location_name}.`,
    arrivalLine,
  ]
    .filter(Boolean)
    .join(" ");

  if (channel === "sms") {
    return { text };
  }

  const emailText = [
    `Hi ${request.patient_display_name},`,
    "",
    `Your appointment with ${request.appointment.provider_name} is confirmed for ${request.appointment.start_display} at ${request.appointment.location_name}.`,
    "",
    arrivalLine,
    "",
    "Thank you,",
    request.clinic.name,
  ]
    .filter((line) => line !== undefined)
    .join("\n");

  return {
    subject: `Appointment Confirmation - ${request.appointment.provider_name}`,
    text: emailText,
    html: paragraphsToHtml(emailText),
  };
}

function renderChineseAppointmentConfirmation(
  request: FollowUpRequest,
  channel: FollowUpChannel,
): FollowUpMessage {
  const arrivalLine = renderArrivalLine(request, "zh-CN");
  const text = [
    `${request.clinic.name}: 您与 ${request.appointment.provider_name} 的预约已确认，时间是 ${request.appointment.start_display}，地点是 ${request.appointment.location_name}。`,
    arrivalLine,
  ]
    .filter(Boolean)
    .join("");

  if (channel === "sms") {
    return { text };
  }

  const emailText = [
    `${request.patient_display_name} 您好，`,
    "",
    `您与 ${request.appointment.provider_name} 的预约已确认，时间是 ${request.appointment.start_display}，地点是 ${request.appointment.location_name}。`,
    "",
    arrivalLine,
    "",
    "谢谢，",
    request.clinic.name,
  ]
    .filter((line) => line !== undefined)
    .join("\n");

  return {
    subject: `预约确认 - ${request.appointment.provider_name}`,
    text: emailText,
    html: paragraphsToHtml(emailText),
  };
}

function renderArrivalLine(
  request: FollowUpRequest,
  language: FollowUpRequest["language"],
): string | undefined {
  const minutes = request.clinic.arrival_minutes_early;
  if (minutes === undefined || minutes === 0) {
    return undefined;
  }

  return language === "zh-CN"
    ? `请提前${minutes}分钟到达。`
    : `Please arrive ${minutes} minutes early.`;
}

function paragraphsToHtml(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br />")}</p>`)
    .join("");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
