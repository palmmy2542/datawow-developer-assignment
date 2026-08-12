import type { ComponentType } from "react";

const TONE_CLASS = {
  brand: "bg-brand",
  success: "bg-success",
  danger: "bg-danger",
} as const;

export function StatCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: number;
  icon: ComponentType<{ size?: number }>;
  tone: keyof typeof TONE_CLASS;
}) {
  return (
    <div
      className={`flex flex-1 items-center justify-between gap-4 rounded-lg px-4 py-6 text-white ${TONE_CLASS[tone]}`}
    >
      <div>
        <p className="text-4xl font-normal sm:text-5xl">{value}</p>
        <p className="mt-1 text-base sm:text-lg">{label}</p>
      </div>
      <Icon size={36} />
    </div>
  );
}
