import { Mail } from "lucide-react";

export default function InboxIndex() {
  return (
    <section className="flex h-full flex-col items-center justify-center gap-3 bg-background text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Mail className="h-6 w-6" aria-hidden />
      </span>
      <h2 className="text-sm font-medium text-foreground">
        Select a conversation
      </h2>
      <p className="max-w-sm text-xs text-muted-foreground">
        Pick a thread from the list to read it, or compose a new message.
      </p>
    </section>
  );
}
