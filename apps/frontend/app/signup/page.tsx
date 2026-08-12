"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/lib/toast";
import { ApiError } from "@/lib/api";
import { FormField } from "@/components/FormField";
import { AuthSplitLayout } from "@/components/AuthSplitLayout";
import { UserIcon, LockIcon, EyeOffIcon } from "@/components/icons";

export default function SignupPage() {
  const router = useRouter();
  const showToast = useToast();
  const { register } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const nextErrors: typeof errors = {};
    if (!email) nextErrors.email = "Email is required";
    if (password.length < 8) nextErrors.password = "Password must be at least 8 characters";
    if (confirmPassword !== password) nextErrors.confirmPassword = "Passwords do not match";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await register(email, password);
      showToast("Account created!", "success");
      router.push("/concerts");
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) setErrors({ email: err.message });
        else showToast(err.message);
      } else {
        showToast("Could not reach the server. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout
      quote="Join in seconds."
      quoteBody="Lorem ipsum dolor sit amet consectetur. Elit purus nam gravida porttitor nibh urna sit ornare a."
    >
      <h1 className="text-3xl font-semibold sm:text-4xl">Sign Up</h1>
      <form className="mt-8 flex flex-col gap-6" onSubmit={handleSubmit} noValidate>
        <FormField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="Enter your Email Address"
          icon={UserIcon}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
        <FormField
          label="Password"
          name="password"
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          placeholder="Enter your Password"
          icon={LockIcon}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
          trailing={
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((v) => !v)}
            >
              <EyeOffIcon size={20} />
            </button>
          }
        />
        <FormField
          label="Confirm Password"
          name="confirmPassword"
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          placeholder="Re-enter your Password"
          icon={LockIcon}
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          error={errors.confirmPassword}
        />
        <button type="submit" className="btn btn--primary mt-2 w-full" disabled={submitting}>
          {submitting ? "Creating account…" : "Create an account"}
        </button>
      </form>
      <p className="mt-6 text-base">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-accent underline underline-offset-2">
          Login
        </Link>
      </p>
    </AuthSplitLayout>
  );
}
