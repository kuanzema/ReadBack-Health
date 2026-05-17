import "server-only";

import { AgentMailClient, AgentMailError } from "agentmail";

export class MissingEnvError extends Error {
  constructor(public readonly envVar: string) {
    super(`Missing required environment variable: ${envVar}`);
    this.name = "MissingEnvError";
  }
}

export class AgentMailRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "AgentMailRequestError";
  }
}

let _client: AgentMailClient | null = null;

function getAgentMail(): AgentMailClient {
  if (_client) return _client;
  const apiKey = process.env.AGENTMAIL_API_KEY;
  if (!apiKey) throw new MissingEnvError("AGENTMAIL_API_KEY");
  _client = new AgentMailClient({ apiKey });
  return _client;
}

export function getInboxId(): string {
  const id =
    process.env.AGENTMAIL_INBOX_ID ||
    process.env.AGENTMAIL_FROM_EMAIL ||
    process.env.AGENTMAIL_FROM_ADDRESS;
  if (!id) throw new MissingEnvError("AGENTMAIL_INBOX_ID");
  return id;
}

export interface InboxThreadSummary {
  threadId: string;
  subject: string;
  preview: string;
  senders: readonly string[];
  recipients: readonly string[];
  labels: readonly string[];
  lastMessageId: string;
  messageCount: number;
  timestamp: string;
  isOutgoing: boolean;
}

export interface InboxMessage {
  messageId: string;
  threadId: string;
  from: string;
  to: readonly string[];
  cc: readonly string[];
  subject: string;
  text: string;
  html: string;
  extractedText: string;
  timestamp: string;
  isOutgoing: boolean;
}

export interface InboxThread {
  threadId: string;
  subject: string;
  labels: readonly string[];
  messages: readonly InboxMessage[];
  lastMessageId: string;
  inboxAddress: string;
}

export type FolderKey = "inbox" | "sent";

function isOutgoingAddress(address: string | undefined, inboxAddress: string): boolean {
  if (!address) return false;
  return address.toLowerCase().includes(inboxAddress.toLowerCase());
}

function isOutgoingThread(
  senders: readonly string[],
  inboxAddress: string,
): boolean {
  const last = senders[senders.length - 1];
  return isOutgoingAddress(last, inboxAddress);
}

function toIso(value: Date | string | undefined): string {
  if (!value) return new Date(0).toISOString();
  if (value instanceof Date) return value.toISOString();
  return value;
}

async function callSdk<T>(label: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof AgentMailError) {
      throw new AgentMailRequestError(
        `${label} failed: ${err.message}`,
        err.statusCode ?? 500,
        err,
      );
    }
    throw err;
  }
}

export async function listThreads(opts: {
  folder?: FolderKey;
  limit?: number;
  cursor?: string;
}): Promise<{ threads: InboxThreadSummary[]; nextCursor: string | null }> {
  const client = getAgentMail();
  const inboxId = getInboxId();
  const labels = opts.folder === "sent" ? ["sent"] : undefined;
  const response = await callSdk("listThreads", () =>
    client.inboxes.threads.list(inboxId, {
      limit: opts.limit ?? 50,
      pageToken: opts.cursor,
      labels,
    }),
  );

  const inboxAddress = inboxId;
  const threads = response.threads.map<InboxThreadSummary>((t) => ({
    threadId: t.threadId,
    subject: t.subject ?? "(no subject)",
    preview: t.preview ?? "",
    senders: t.senders ?? [],
    recipients: t.recipients ?? [],
    labels: t.labels ?? [],
    lastMessageId: t.lastMessageId,
    messageCount: t.messageCount,
    timestamp: toIso(t.timestamp),
    isOutgoing: isOutgoingThread(t.senders ?? [], inboxAddress),
  }));

  return { threads, nextCursor: response.nextPageToken ?? null };
}

export async function getThread(threadId: string): Promise<InboxThread> {
  const client = getAgentMail();
  const inboxId = getInboxId();
  const thread = await callSdk("getThread", () =>
    client.inboxes.threads.get(inboxId, threadId),
  );

  const inboxAddress = inboxId;
  const messages = thread.messages.map<InboxMessage>((m) => ({
    messageId: m.messageId,
    threadId: m.threadId,
    from: m.from,
    to: m.to ?? [],
    cc: m.cc ?? [],
    subject: m.subject ?? "",
    text: m.text ?? "",
    html: m.html ?? "",
    extractedText: m.extractedText ?? m.text ?? "",
    timestamp: toIso(m.timestamp),
    isOutgoing: isOutgoingAddress(m.from, inboxAddress),
  }));

  return {
    threadId: thread.threadId,
    subject: thread.subject ?? "(no subject)",
    labels: thread.labels ?? [],
    messages,
    lastMessageId: thread.lastMessageId,
    inboxAddress,
  };
}

export async function sendMessage(input: {
  to: string[];
  subject: string;
  text: string;
}): Promise<{ messageId: string; threadId: string }> {
  const client = getAgentMail();
  const inboxId = getInboxId();
  const res = await callSdk("sendMessage", () =>
    client.inboxes.messages.send(inboxId, {
      to: input.to,
      subject: input.subject,
      text: input.text,
    }),
  );
  return { messageId: res.messageId, threadId: res.threadId };
}

export async function replyToLastMessage(input: {
  threadId: string;
  lastMessageId: string;
  text: string;
}): Promise<{ messageId: string; threadId: string }> {
  const client = getAgentMail();
  const inboxId = getInboxId();
  const res = await callSdk("replyToMessage", () =>
    client.inboxes.messages.reply(inboxId, input.lastMessageId, {
      text: input.text,
    }),
  );
  return { messageId: res.messageId, threadId: res.threadId };
}

export function isMissingEnvError(err: unknown): err is MissingEnvError {
  return err instanceof MissingEnvError;
}

export function isAgentMailRequestError(
  err: unknown,
): err is AgentMailRequestError {
  return err instanceof AgentMailRequestError;
}
