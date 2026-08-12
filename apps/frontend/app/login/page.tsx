"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/lib/toast";
import { ApiError } from "@/lib/api";
import { FormField } from "@/components/FormField";
import { AuthSplitLayout } from "@/components/AuthSplitLayout";
import { UserIcon, LockIcon, EyeOffIcon } from "@/components/icons";

function LoginForm() {
  const intent = useSearchParams().get("intent");
  const isAdmin = intent === "admin";
  const router = useRouter();
  const showToast = useToast();
  const { login } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>(
    {},
  );
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrors({});

    if (!email || !password) {
      setErrors({
        email: email ? undefined : "Email is required",
        password: password ? undefined : "Password is required",
      });
      return;
    }

    setSubmitting(true);
    try {
      await login(email, password);
      const token = localStorage.getItem("token");
      const role = token ? JSON.parse(atob(token.split(".")[1])).role : null;
      router.push(role === "ADMIN" ? "/admin/concerts" : "/concerts");
    } catch (err) {
      if (err instanceof ApiError) {
        showToast(err.message);
      } else {
        showToast("Could not reach the server. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout
      quote={
        isAdmin
          ? `“Powering the tools that power the team.”`
          : `“Your digital workspace, simplified.”`
      }
      quoteBody="Lorem ipsum dolor sit amet consectetur. Elit purus nam gravida porttitor nibh urna sit ornare a. Proin dolor morbi id ornare aenean non"
    >
      <h1 className="text-3xl font-semibold sm:text-4xl">Login</h1>
      <form
        className="mt-8 flex flex-col gap-6"
        onSubmit={handleSubmit}
        noValidate
      >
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
          autoComplete="current-password"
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
              className="pointer-events-auto"
            >
              <EyeOffIcon size={20} />
            </button>
          }
        />
        <button
          type="submit"
          className="btn btn--primary mt-2 w-full"
          disabled={submitting}
        >
          {submitting
            ? "Logging in…"
            : isAdmin
              ? "Login as Administrator"
              : "Login"}
        </button>
      </form>
      {!isAdmin && (
        <p className="mt-6 text-base">
          Don&apos;t have an account?{" "}
          <Link
            href="/signup"
            className="font-medium text-accent underline underline-offset-2"
          >
            Create an account
          </Link>
        </p>
      )}
    </AuthSplitLayout>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
