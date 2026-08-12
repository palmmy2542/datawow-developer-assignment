import type { ReactNode } from "react";
import { UserIcon } from "./icons";

export function ConcertCard({
  name,
  description,
  seatsLabel,
  action,
}: {
  name: string;
  description: string;
  seatsLabel: string;
  action: ReactNode;
}) {
  return (
    <div className="card flex flex-col gap-6 p-6 sm:p-10">
      <div className="flex flex-col gap-4">
        <h2 className="text-2xl font-semibold text-accent sm:text-[32px]">{name}</h2>
        <hr className="border-border" />
        <p className="text-base text-foreground/80 sm:text-lg">{description}</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-base sm:text-lg">
          <UserIcon size={22} />
          {seatsLabel}
        </span>
        {action}
      </div>
    </div>
  );
}
