import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Tabs } from "./Tabs";

const tabs = [
  { key: "all", label: "All" },
  { key: "available", label: "Available" },
  { key: "sold-out", label: "Sold Out" },
];

describe("Tabs", () => {
  it("renders a button for each tab", () => {
    render(<Tabs tabs={tabs} active="all" onChange={vi.fn()} />);

    for (const tab of tabs) {
      expect(screen.getByRole("button", { name: tab.label })).toBeInTheDocument();
    }
  });

  it("marks the active tab as pressed", () => {
    render(<Tabs tabs={tabs} active="available" onChange={vi.fn()} />);

    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Available" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("calls onChange with the clicked tab key", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(<Tabs tabs={tabs} active="all" onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "Sold Out" }));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("sold-out");
  });
});
