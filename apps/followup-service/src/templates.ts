import type {
  FollowUpChannel,
  FollowUpLanguage,
  FollowUpRequest,
} from "@readback/contracts";

export type FollowUpMessage = {
  subject?: string;
  text: string;
  html?: string;
};

// Mock clinic contact details. Real systems would pull these from a clinic
// directory keyed by clinic.id; for the demo we hard-code a plausible address.
const CLINIC_BRAND = "Ridgeline Health";
const CLINIC_ADDRESS_LINES = [
  "1280 Sequoia Ave, Suite 200",
  "Pasadena, CA 91101",
];
const CLINIC_PHONE = "(626) 555-0148";
const CLINIC_SUPPORT_EMAIL = "appointments@ridgelinehealth.org";
const CLINIC_PARKING_EN =
  "Free patient parking is available in the underground garage on Sequoia Ave. Bring your ticket to the front desk for validation. ADA-accessible spaces are on Level B1 near the elevators.";
const CLINIC_PARKING_ZH =
  "圣红尾林大道地下停车场提供免费就诊停车。请将停车票带到前台盖章验证。无障碍车位位于 B1 层电梯旁。";
const WHAT_TO_BRING_EN = [
  "Photo ID",
  "Insurance card",
  "List of current medications",
];
const WHAT_TO_BRING_ZH = ["带照片的身份证件", "保险卡", "当前正在服用的药物清单"];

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

export type PaymentConfirmationMessageInput = {
  patient_display_name: string;
  clinic_name?: string;
  provider_name: string;
  start_display: string;
  amount_paid_cents: number;
  payment_url?: string;
  language: FollowUpLanguage;
};

export function renderPaymentConfirmationMessage(
  input: PaymentConfirmationMessageInput,
  channel: FollowUpChannel,
): FollowUpMessage {
  return input.language === "zh-CN"
    ? renderChinesePaymentConfirmation(input, channel)
    : renderEnglishPaymentConfirmation(input, channel);
}

function renderEnglishPaymentConfirmation(
  input: PaymentConfirmationMessageInput,
  channel: FollowUpChannel,
): FollowUpMessage {
  const amount = formatUsd(input.amount_paid_cents);
  const clinicName = input.clinic_name ?? "Ridgeline Health";
  const receiptLine = input.payment_url
    ? ` Receipt/details: ${input.payment_url}`
    : "";
  const smsText = `${clinicName}: Payment received for your ${amount} copay for your appointment with ${input.provider_name} on ${input.start_display}.${receiptLine}`;

  if (channel === "sms") {
    return { text: smsText };
  }

  const emailText = [
    `Hi ${input.patient_display_name},`,
    "",
    `Payment received for your ${amount} copay for your appointment with ${input.provider_name} on ${input.start_display}.`,
    input.payment_url ? `Receipt/details: ${input.payment_url}` : undefined,
    "",
    "Thank you,",
    clinicName,
  ]
    .filter((line) => line !== undefined)
    .join("\n");

  return {
    subject: `Payment Confirmation - ${amount} copay`,
    text: emailText,
    html: paragraphsToHtml(emailText),
  };
}

function renderChinesePaymentConfirmation(
  input: PaymentConfirmationMessageInput,
  channel: FollowUpChannel,
): FollowUpMessage {
  const amount = formatUsd(input.amount_paid_cents);
  const clinicName = input.clinic_name ?? "Ridgeline Health";
  const receiptLine = input.payment_url
    ? `收据/详情：${input.payment_url}`
    : "";
  const smsText = `${clinicName}: 已收到您 ${amount} 的自付额付款，预约：${input.provider_name}，${input.start_display}。${receiptLine}`;

  if (channel === "sms") {
    return { text: smsText };
  }

  const emailText = [
    `${input.patient_display_name} 您好，`,
    "",
    `已收到您 ${amount} 的自付额付款。`,
    `预约：${input.provider_name}，${input.start_display}。`,
    input.payment_url ? `收据/详情：${input.payment_url}` : undefined,
    "",
    "谢谢，",
    clinicName,
  ]
    .filter((line) => line !== undefined)
    .join("\n");

  return {
    subject: `付款确认 - ${amount} 自付额`,
    text: emailText,
    html: paragraphsToHtml(emailText),
  };
}

function renderEnglishAppointmentConfirmation(
  request: FollowUpRequest,
  channel: FollowUpChannel,
): FollowUpMessage {
  const arrivalLine = renderArrivalLine(request, "en");
  const paymentLine = renderPaymentLine(request, "en");
  const smsText = [
    `${request.clinic.name}: Your appointment with ${request.appointment.provider_name} is confirmed for ${request.appointment.start_display} at ${request.appointment.location_name}.`,
    arrivalLine,
    paymentLine,
  ]
    .filter(Boolean)
    .join(" ");

  if (channel === "sms") {
    return { text: smsText };
  }

  const text = renderEnglishPlainTextEmail(request, arrivalLine, paymentLine);
  const html = renderRichEmailHtml({
    language: "en",
    patientName: request.patient_display_name,
    providerName: request.appointment.provider_name,
    when: request.appointment.start_display,
    locationName: request.appointment.location_name,
    clinicName: request.clinic.name,
    arrivalMinutes: request.clinic.arrival_minutes_early,
    paymentLine,
  });

  return {
    subject: `Appointment Confirmation · ${request.appointment.provider_name} · ${request.appointment.start_display}`,
    text,
    html,
  };
}

function renderChineseAppointmentConfirmation(
  request: FollowUpRequest,
  channel: FollowUpChannel,
): FollowUpMessage {
  const arrivalLine = renderArrivalLine(request, "zh-CN");
  const paymentLine = renderPaymentLine(request, "zh-CN");
  const smsText = [
    `${request.clinic.name}: 您与 ${request.appointment.provider_name} 的预约已确认，时间是 ${request.appointment.start_display}，地点是 ${request.appointment.location_name}。`,
    arrivalLine,
    paymentLine,
  ]
    .filter(Boolean)
    .join("");

  if (channel === "sms") {
    return { text: smsText };
  }

  const text = renderChinesePlainTextEmail(request, arrivalLine, paymentLine);
  const html = renderRichEmailHtml({
    language: "zh-CN",
    patientName: request.patient_display_name,
    providerName: request.appointment.provider_name,
    when: request.appointment.start_display,
    locationName: request.appointment.location_name,
    clinicName: request.clinic.name,
    arrivalMinutes: request.clinic.arrival_minutes_early,
    paymentLine,
  });

  return {
    subject: `预约确认 · ${request.appointment.provider_name} · ${request.appointment.start_display}`,
    text,
    html,
  };
}

function renderArrivalLine(
  request: FollowUpRequest,
  language: FollowUpRequest["language"],
): string | undefined {
  const minutes = request.clinic.arrival_minutes_early;
  if (minutes === undefined || minutes === 0) return undefined;
  return language === "zh-CN"
    ? `请提前${minutes}分钟到达。`
    : `Please arrive ${minutes} minutes early.`;
}

function renderPaymentLine(
  request: FollowUpRequest,
  language: FollowUpRequest["language"],
): string | undefined {
  const quote = request.payment_quote;
  if (!quote?.payment_url) {
    return undefined;
  }

  const amount = formatUsd(quote.copay_cents);
  return language === "zh-CN"
    ? `预估自付额：${amount}。安全付款链接：${quote.payment_url}`
    : `Estimated copay: ${amount}. Secure payment link: ${quote.payment_url}`;
}

function formatUsd(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

function paragraphsToHtml(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br />")}</p>`)
    .join("");
}

function renderEnglishPlainTextEmail(
  request: FollowUpRequest,
  arrivalLine: string | undefined,
  paymentLine: string | undefined,
): string {
  const lines = [
    `Hi ${request.patient_display_name},`,
    "",
    `Your appointment with ${request.appointment.provider_name} is confirmed.`,
    "",
    `  When:  ${request.appointment.start_display}`,
    `  Where: ${request.appointment.location_name}`,
    `         ${CLINIC_ADDRESS_LINES.join(", ")}`,
  ];
  if (arrivalLine) lines.push("", arrivalLine);
  if (paymentLine) lines.push("", paymentLine);
  lines.push(
    "",
    "Parking:",
    `  ${CLINIC_PARKING_EN}`,
    "",
    "Please bring:",
    ...WHAT_TO_BRING_EN.map((item) => `  - ${item}`),
    "",
    "Need to reschedule? Reply to this email or call us — please give 24 hours notice when possible.",
    "",
    `${request.clinic.name}`,
    ...CLINIC_ADDRESS_LINES,
    CLINIC_PHONE,
    CLINIC_SUPPORT_EMAIL,
  );
  return lines.join("\n");
}

function renderChinesePlainTextEmail(
  request: FollowUpRequest,
  arrivalLine: string | undefined,
  paymentLine: string | undefined,
): string {
  const lines = [
    `${request.patient_display_name} 您好，`,
    "",
    `您与 ${request.appointment.provider_name} 的预约已确认。`,
    "",
    `  时间：${request.appointment.start_display}`,
    `  地点：${request.appointment.location_name}`,
    `         ${CLINIC_ADDRESS_LINES.join(", ")}`,
  ];
  if (arrivalLine) lines.push("", arrivalLine);
  if (paymentLine) lines.push("", paymentLine);
  lines.push(
    "",
    "停车说明：",
    `  ${CLINIC_PARKING_ZH}`,
    "",
    "请携带：",
    ...WHAT_TO_BRING_ZH.map((item) => `  · ${item}`),
    "",
    "需要改期？请回复此邮件或致电我们 — 请尽可能提前24小时通知。",
    "",
    `${request.clinic.name}`,
    ...CLINIC_ADDRESS_LINES,
    CLINIC_PHONE,
    CLINIC_SUPPORT_EMAIL,
  );
  return lines.join("\n");
}

interface RichEmailParams {
  language: "en" | "zh-CN";
  patientName: string;
  providerName: string;
  when: string;
  locationName: string;
  clinicName: string;
  arrivalMinutes?: number;
  paymentLine?: string;
}

function renderRichEmailHtml(p: RichEmailParams): string {
  const isZh = p.language === "zh-CN";
  const L = isZh ? STRINGS_ZH : STRINGS_EN;
  const parking = isZh ? CLINIC_PARKING_ZH : CLINIC_PARKING_EN;
  const bringList = isZh ? WHAT_TO_BRING_ZH : WHAT_TO_BRING_EN;
  const greeting = isZh
    ? `${escapeHtml(p.patientName)} 您好，`
    : `Hi ${escapeHtml(p.patientName)},`;
  const arrival =
    p.arrivalMinutes && p.arrivalMinutes > 0
      ? isZh
        ? `请提前 ${p.arrivalMinutes} 分钟到达`
        : `Please arrive ${p.arrivalMinutes} minutes early`
      : null;

  return `<!doctype html>
<html lang="${isZh ? "zh-CN" : "en"}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(L.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;-webkit-font-smoothing:antialiased;">
  <div style="display:none;font-size:1px;color:#f3f4f6;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">
    ${escapeHtml(L.preheader(p))}
  </div>
  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background:#f3f4f6;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(15,23,42,0.06),0 1px 2px rgba(15,23,42,0.04);">
          <!-- Header -->
          <tr>
            <td style="background:#0f766e;padding:24px 32px;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                <tr>
                  <td>
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="padding-right:12px;vertical-align:middle;">
                          <div style="width:36px;height:36px;border-radius:9px;background:#14b8a6;text-align:center;line-height:36px;color:#ffffff;font-weight:700;font-size:16px;letter-spacing:-0.02em;">R</div>
                        </td>
                        <td style="vertical-align:middle;">
                          <div style="color:#ffffff;font-size:17px;font-weight:600;letter-spacing:-0.01em;line-height:1.2;">${escapeHtml(CLINIC_BRAND)}</div>
                          <div style="color:#99f6e4;font-size:10px;text-transform:uppercase;letter-spacing:0.14em;margin-top:3px;">${escapeHtml(p.clinicName)}</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Hero -->
          <tr>
            <td style="padding:32px 32px 8px;">
              <p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#1f2937;">${greeting}</p>
              <h1 style="margin:0 0 8px;font-size:22px;font-weight:600;letter-spacing:-0.01em;color:#0f172a;line-height:1.25;">${escapeHtml(L.heading)}</h1>
              <p style="margin:0;font-size:14px;line-height:1.6;color:#4b5563;">${escapeHtml(L.intro)}</p>
            </td>
          </tr>
          <!-- Appointment card -->
          <tr>
            <td style="padding:24px 32px 8px;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="border:1px solid #e5e7eb;border-radius:12px;">
                ${rowDetail(L.labels.provider, p.providerName)}
                ${rowDetail(
                  L.labels.when,
                  p.when,
                  arrival
                    ? `<div style="margin-top:6px;font-size:12px;color:#0f766e;font-weight:500;">${escapeHtml(arrival)}</div>`
                    : null,
                )}
                ${rowDetail(
                  L.labels.where,
                  p.locationName,
                  `<div style="margin-top:4px;font-size:13px;color:#6b7280;line-height:1.5;">${CLINIC_ADDRESS_LINES.map(escapeHtml).join("<br />")}</div>`,
                  true,
                )}
              </table>
            </td>
          </tr>
          ${p.paymentLine ? renderPaymentEmailSection(L.labels.payment, p.paymentLine) : ""}
          <!-- Parking -->
          <tr>
            <td style="padding:24px 32px 0;">
              <div style="font-size:11px;color:#6b7280;text-transform:uppercase;letter-spacing:0.12em;margin-bottom:8px;font-weight:600;">${escapeHtml(L.labels.parking)}</div>
              <div style="font-size:14px;line-height:1.6;color:#1f2937;">${escapeHtml(parking)}</div>
            </td>
          </tr>
          <!-- What to bring -->
          <tr>
            <td style="padding:20px 32px 0;">
              <div style="font-size:11px;color:#6b7280;text-transform:uppercase;letter-spacing:0.12em;margin-bottom:8px;font-weight:600;">${escapeHtml(L.labels.bring)}</div>
              <ul style="margin:0;padding:0 0 0 18px;font-size:14px;line-height:1.7;color:#1f2937;">
                ${bringList.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
              </ul>
            </td>
          </tr>
          <!-- Reschedule callout -->
          <tr>
            <td style="padding:24px 32px 0;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background:#f9fafb;border-left:3px solid #0f766e;border-radius:8px;">
                <tr>
                  <td style="padding:14px 18px;">
                    <div style="font-size:13px;font-weight:600;color:#0f172a;margin-bottom:4px;">${escapeHtml(L.labels.rescheduleTitle)}</div>
                    <div style="font-size:13px;color:#4b5563;line-height:1.55;">${escapeHtml(L.labels.rescheduleBody)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Contact -->
          <tr>
            <td style="padding:24px 32px 0;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background:#f9fafb;border-radius:10px;">
                <tr>
                  <td style="padding:18px 20px;">
                    <div style="font-size:11px;color:#6b7280;text-transform:uppercase;letter-spacing:0.12em;font-weight:600;margin-bottom:8px;">${escapeHtml(p.clinicName)}</div>
                    <div style="font-size:13px;color:#1f2937;line-height:1.65;">
                      ${CLINIC_ADDRESS_LINES.map(escapeHtml).join("<br />")}<br />
                      <a href="tel:${escapeHtml(CLINIC_PHONE.replace(/[^+\d]/g, ""))}" style="color:#0f766e;text-decoration:none;">${escapeHtml(CLINIC_PHONE)}</a><br />
                      <a href="mailto:${escapeHtml(CLINIC_SUPPORT_EMAIL)}" style="color:#0f766e;text-decoration:none;">${escapeHtml(CLINIC_SUPPORT_EMAIL)}</a>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding:24px 32px 32px;text-align:center;">
              <div style="font-size:11px;color:#9ca3af;line-height:1.6;">${escapeHtml(L.footer)}</div>
            </td>
          </tr>
        </table>
        <div style="font-size:11px;color:#9ca3af;line-height:1.6;margin-top:14px;max-width:560px;">${escapeHtml(L.legal)}</div>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderPaymentEmailSection(label: string, paymentLine: string): string {
  return `<tr>
            <td style="padding:18px 32px 0;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background:#ecfdf5;border:1px solid #99f6e4;border-radius:12px;">
                <tr>
                  <td style="padding:16px 20px;">
                    <div style="font-size:11px;color:#0f766e;text-transform:uppercase;letter-spacing:0.12em;font-weight:700;margin-bottom:6px;">${escapeHtml(label)}</div>
                    <div style="font-size:14px;color:#134e4a;line-height:1.55;">${linkifyPaymentLine(paymentLine)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>`;
}

function linkifyPaymentLine(paymentLine: string): string {
  const escaped = escapeHtml(paymentLine);
  return escaped.replace(
    /(https:\/\/[^\s<]+)/,
    '<a href="$1" style="color:#0f766e;text-decoration:underline;font-weight:600;">$1</a>',
  );
}

function rowDetail(
  label: string,
  value: string,
  extraHtml: string | null = null,
  isLast = false,
): string {
  const borderStyle = isLast ? "" : "border-bottom:1px solid #e5e7eb;";
  return `<tr>
    <td style="padding:16px 20px;${borderStyle}">
      <div style="font-size:11px;color:#6b7280;text-transform:uppercase;letter-spacing:0.12em;font-weight:600;margin-bottom:4px;">${escapeHtml(label)}</div>
      <div style="font-size:15px;font-weight:600;color:#0f172a;line-height:1.35;">${escapeHtml(value)}</div>
      ${extraHtml ?? ""}
    </td>
  </tr>`;
}

const STRINGS_EN = {
  subject: "Appointment Confirmation",
  heading: "Your appointment is confirmed",
  intro:
    "We've saved your spot. The details below should be everything you need; reply to this email if anything looks off.",
  preheader: (p: RichEmailParams) =>
    `${p.providerName} · ${p.when} · ${p.locationName}`,
  labels: {
    provider: "Provider",
    when: "When",
    where: "Where",
    payment: "Payment",
    parking: "Parking",
    bring: "Please bring",
    rescheduleTitle: "Need to reschedule?",
    rescheduleBody:
      "Reply to this email or give us a call. We appreciate at least 24 hours notice when possible.",
  },
  footer:
    "You're receiving this because you booked an appointment with Ridgeline Health.",
  legal:
    "This is a synthetic demo message from a hackathon prototype. Not real medical advice, not real PHI.",
};

const STRINGS_ZH = {
  subject: "预约确认",
  heading: "您的预约已确认",
  intro: "我们已为您保留这个时间。以下信息应可解答您的疑问；如有不符之处，请直接回复此邮件告知我们。",
  preheader: (p: RichEmailParams) =>
    `${p.providerName} · ${p.when} · ${p.locationName}`,
  labels: {
    provider: "就诊医生",
    when: "时间",
    where: "地点",
    payment: "付款",
    parking: "停车说明",
    bring: "请携带",
    rescheduleTitle: "需要改期？",
    rescheduleBody: "请回复此邮件或致电我们。如可能，请至少提前24小时告知。",
  },
  footer: "您收到此邮件是因为您在 Ridgeline Health 预约了就诊。",
  legal: "这是黑客松原型的演示邮件，仅供测试。非真实医疗建议，无真实病患信息。",
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
