import * as React from "react";

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "outline" | "danger";
  size?: "sm" | "md" | "lg";
  ref?: React.Ref<HTMLButtonElement>;
};

const base =
  "inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 cursor-pointer";

const variants: Record<string, string> = {
  primary:
    "bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm",
  ghost: "bg-transparent text-zinc-700 hover:bg-zinc-100",
  outline:
    "border border-zinc-200 bg-white text-zinc-900 hover:bg-zinc-50 shadow-sm",
  danger:
    "bg-red-600 text-white hover:bg-red-700 shadow-sm",
};

const sizes: Record<string, string> = {
  sm: "h-8 px-3 text-xs",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-6 text-base",
};

export function Button({
  className = "",
  variant = "primary",
  size = "md",
  ref,
  ...rest
}: ButtonProps) {
  return (
    <button
      ref={ref}
      {...rest}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
    />
  );
}

export function Input({
  className = "",
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...rest}
      className={`h-12 w-full rounded-md border border-zinc-200 bg-white px-4 text-base text-zinc-900 placeholder:text-zinc-400 shadow-sm transition-colors focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 ${className}`}
    />
  );
}

type CardProps = React.HTMLAttributes<HTMLDivElement>;

export function Card({ className = "", ...rest }: CardProps) {
  return (
    <div
      {...rest}
      className={`rounded-xl border border-zinc-200 bg-white shadow-sm ${className}`}
    />
  );
}

type BadgeTone = "neutral" | "accent" | "success" | "warn" | "danger";

const badgeTones: Record<BadgeTone, string> = {
  neutral: "bg-zinc-100 text-zinc-700 border-zinc-200",
  accent: "bg-indigo-50 text-indigo-700 border-indigo-200",
  success: "bg-green-50 text-green-700 border-green-200",
  warn: "bg-amber-50 text-amber-700 border-amber-200",
  danger: "bg-red-50 text-red-700 border-red-200",
};

export function Badge({
  tone = "neutral",
  className = "",
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeTones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Dot({
  tone = "neutral",
  live = false,
}: {
  tone?: "neutral" | "accent" | "success" | "warn" | "danger";
  live?: boolean;
}) {
  const color: Record<string, string> = {
    neutral: "bg-zinc-300",
    accent: "bg-indigo-500",
    success: "bg-green-500",
    warn: "bg-amber-500",
    danger: "bg-red-500",
  };
  return (
    <span
      aria-hidden
      className={`inline-block h-2 w-2 rounded-full ${color[tone]} ${live ? "live-dot" : ""}`}
    />
  );
}
