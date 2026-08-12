import type { ReactNode } from "react";

export function AuthSplitLayout({
  quote,
  quoteBody,
  children,
}: {
  quote: string;
  quoteBody: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <div className="flex flex-col justify-between gap-10 bg-brand px-8 py-10 text-white sm:px-16 sm:py-16 md:w-1/2 md:py-24">
        <div className="flex items-center gap-3">
          <span className="h-10 w-10 shrink-0 rounded-full bg-white" />
          <span className="text-2xl font-semibold sm:text-3xl">BRAND</span>
        </div>
        <div className="flex flex-col gap-4">
          <h2 className="text-2xl font-semibold sm:text-3xl">{quote}</h2>
          <p className="text-sm opacity-90 sm:text-base">{quoteBody}</p>
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center px-6 py-12 sm:px-16">
        <div className="w-full max-w-sm">{children}</div>
      </div>
    </div>
  );
}
