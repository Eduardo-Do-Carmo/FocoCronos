import { type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { clsx } from "clsx";

const baseClass =
  "focus-ring w-full rounded-app border border-app-border bg-app-surface px-3 py-2 text-sm text-app-text placeholder:text-app-muted";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={clsx(baseClass, props.className)} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={clsx(baseClass, "min-h-28 resize-y", props.className)} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={clsx(baseClass, props.className)} />;
}

export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return <label className={clsx("text-xs font-semibold uppercase tracking-wide text-app-muted", className)}>{children}</label>;
}
