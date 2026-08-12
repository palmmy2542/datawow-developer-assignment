"use client";

import type { ComponentType, InputHTMLAttributes, ReactNode } from "react";

interface FormFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  icon?: ComponentType<{ size?: number }>;
  trailing?: ReactNode;
}

export function FormField({ label, error, id, icon: Icon, trailing, ...inputProps }: FormFieldProps) {
  const inputId = id ?? inputProps.name;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-base font-normal">
        {label}
      </label>
      <div className="relative flex items-center">
        {Icon && (
          <span className="pointer-events-none absolute left-3 text-border-strong">
            <Icon size={20} />
          </span>
        )}
        <input
          id={inputId}
          className={`w-full rounded-[4px] border bg-surface px-3 py-3 text-base outline-none placeholder:text-placeholder focus:ring-2 focus:ring-accent/30 ${
            Icon ? "pl-10" : ""
          } ${trailing ? "pr-10" : ""} ${error ? "border-danger" : "border-border-strong"}`}
          {...inputProps}
        />
        {trailing && <span className="absolute right-3 text-border-strong">{trailing}</span>}
      </div>
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </div>
  );
}
