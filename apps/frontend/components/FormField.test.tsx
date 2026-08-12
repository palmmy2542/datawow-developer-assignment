import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { FormField } from "./FormField";

describe("FormField", () => {
  it("renders the label and associates it with the input", () => {
    render(<FormField label="Email" name="email" type="email" />);

    const input = screen.getByLabelText("Email");
    expect(input).toHaveAttribute("name", "email");
    expect(input).toHaveAttribute("type", "email");
  });

  it("does not render an error message when there is no error", () => {
    render(<FormField label="Email" name="email" />);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("renders the error message when provided", () => {
    render(<FormField label="Email" name="email" error="Email is required" />);

    expect(screen.getByRole("alert")).toHaveTextContent("Email is required");
    // The field is still labelled so the input remains queryable.
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
  });

  it("lets the user type into the input", async () => {
    const user = userEvent.setup();
    render(<FormField label="Email" name="email" />);

    const input = screen.getByLabelText("Email");
    await user.type(input, "hello@example.com");

    expect(input).toHaveValue("hello@example.com");
  });

  it("forwards arbitrary input props such as placeholder and disabled", () => {
    render(<FormField label="Email" name="email" placeholder="you@example.com" disabled />);

    const input = screen.getByLabelText("Email");
    expect(input).toHaveAttribute("placeholder", "you@example.com");
    expect(input).toBeDisabled();
  });
});
