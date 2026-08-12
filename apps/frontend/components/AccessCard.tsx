// components/access-card.tsx
import Link from "next/link";

import { ArrowRightIcon } from "@/components/icons";

type AccessCardProps = {
  href: string;
  title: string;
  description: string;
  buttonText: string;
  icon: React.ReactNode;
  variant?: "default" | "brand";
};

export function AccessCard({
  href,
  title,
  description,
  buttonText,
  icon,
  variant = "default",
}: AccessCardProps) {
  const isBrand = variant === "brand";

  return (
    <Link
      href={href}
      className={`card flex h-full flex-col p-10 justify-between text-left shadow-[0_4px_11px_rgba(0,0,0,0.05)] transition hover:-translate-y-0.5 ${
        isBrand ? "bg-brand text-white" : ""
      }`}
    >
      <div className="flex flex-col items-start">
        {icon}

        <h2
          className={`mt-6 text-2xl font-semibold sm:text-3xl ${
            !isBrand ? "text-brand" : ""
          }`}
        >
          {title}
        </h2>

        <p
          className={`mt-3 text-sm sm:text-base ${
            isBrand ? "opacity-90" : "text-brand"
          }`}
        >
          {description}
        </p>
      </div>

      <span
        className={`btn mt-8 w-full ${isBrand ? "btn--inverse" : "btn--brand"}`}
      >
        {buttonText}
        <ArrowRightIcon size={20} />
      </span>
    </Link>
  );
}
