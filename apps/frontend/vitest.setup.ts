import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Without `globals: true`, @testing-library/react does not auto-register its
// cleanup hook, so we do it explicitly to keep the DOM isolated per test.
afterEach(() => {
  cleanup();
});
