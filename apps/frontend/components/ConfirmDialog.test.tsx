import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ConfirmDialog } from "./ConfirmDialog";

describe("ConfirmDialog", () => {
  it("renders nothing when closed", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    const { container } = render(
      <ConfirmDialog open={false} title="Delete?" onCancel={onCancel} onConfirm={onConfirm} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("renders the title and default action labels when open", () => {
    render(
      <ConfirmDialog open title="Delete concert?" onCancel={vi.fn()} onConfirm={vi.fn()} />,
    );

    expect(screen.getByText("Delete concert?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Yes, Delete" })).toBeInTheDocument();
  });

  it("uses a custom confirm label when provided", () => {
    render(
      <ConfirmDialog
        open
        title="Delete?"
        confirmLabel="Delete it"
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Delete it" })).toBeInTheDocument();
  });

  it("calls onConfirm when the confirm button is clicked", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    render(<ConfirmDialog open title="Delete?" onCancel={onCancel} onConfirm={onConfirm} />);

    await user.click(screen.getByRole("button", { name: "Yes, Delete" }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("calls onCancel when the cancel button is clicked", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    render(<ConfirmDialog open title="Delete?" onCancel={onCancel} onConfirm={onConfirm} />);

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("calls onCancel when the backdrop is clicked", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    const { container } = render(
      <ConfirmDialog open title="Delete?" onCancel={onCancel} onConfirm={onConfirm} />,
    );

    // The overlay has no accessible role, so we target the rendered root element.
    // It is a justified exception to the "query by role" guidance: backdrop
    // dismissal is the exact behavior under test.
    await user.click(container.firstChild as Element);

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("disables both buttons and shows a pending label while pending", () => {
    render(
      <ConfirmDialog open title="Delete?" pending onCancel={vi.fn()} onConfirm={vi.fn()} />,
    );

    const cancel = screen.getByRole("button", { name: "Cancel" });
    const confirm = screen.getByRole("button", { name: "Deleting…" });

    expect(cancel).toBeDisabled();
    expect(confirm).toBeDisabled();
  });
});
