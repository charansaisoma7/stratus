"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { REGEXP_ONLY_DIGITS } from "input-otp"
import { ArrowLeft, Info, Loader2, Sparkles } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useId, useRef, useState, useTransition } from "react"
import { useForm, type Resolver } from "react-hook-form"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { signInSchema, signUpSchema } from "@/lib/validation/auth"
import { requestCodeAction, startDemoAction, verifyCodeAction } from "@/server/actions/auth"

type Mode = "sign-in" | "sign-up"
type DetailsValues = { email: string; fullName?: string }
type Challenge = { tokenId: string; demoCode?: string }

const RESEND_SECONDS = 30

const COPY: Record<Mode, { title: string; lead: string; submit: string }> = {
  "sign-in": {
    title: "Sign in",
    lead: "We'll email you a 6-digit code. No password needed.",
    submit: "Email me a code",
  },
  "sign-up": {
    title: "Create your account",
    lead: "We'll email you a 6-digit code to confirm your address.",
    submit: "Create account",
  },
}

const stepMotion = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -12 },
  transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const },
}

export function AuthForm({
  mode,
  demoMode,
  next,
  notice,
}: {
  mode: Mode
  demoMode: boolean
  next?: string
  notice?: string
}) {
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const [details, setDetails] = useState<DetailsValues | null>(null)

  return (
    <div className="rounded-3xl glass-strong p-6 sm:p-8">
      <AnimatePresence mode="wait" initial={false}>
        {challenge && details ? (
          <motion.div key="code" {...stepMotion}>
            <CodeStep
              mode={mode}
              details={details}
              challenge={challenge}
              next={next}
              onChallenge={setChallenge}
              onBack={() => setChallenge(null)}
            />
          </motion.div>
        ) : (
          <motion.div key="details" {...stepMotion}>
            <DetailsStep
              mode={mode}
              demoMode={demoMode}
              notice={notice}
              defaultValues={details ?? undefined}
              onSent={(values, c) => {
                setDetails(values)
                setChallenge(c)
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function DetailsStep({
  mode,
  demoMode,
  notice,
  defaultValues,
  onSent,
}: {
  mode: Mode
  demoMode: boolean
  notice?: string
  defaultValues?: DetailsValues
  onSent: (values: DetailsValues, challenge: Challenge) => void
}) {
  const copy = COPY[mode]
  const ids = useId()
  const [pending, startTransition] = useTransition()
  const [demoPending, startDemo] = useTransition()
  const [formError, setFormError] = useState<string | null>(null)

  const form = useForm<DetailsValues>({
    resolver: zodResolver(
      mode === "sign-up" ? signUpSchema : signInSchema,
    ) as Resolver<DetailsValues>,
    defaultValues: defaultValues ?? { email: "", fullName: "" },
    // Not on blur: leaving the empty email field (say, to tap "Explore the
    // demo account") would show an error, push the button down and lose the tap.
    mode: "onSubmit",
    reValidateMode: "onChange",
  })
  const { errors } = form.formState

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null)
    startTransition(async () => {
      const result = await requestCodeAction(
        mode === "sign-up"
          ? { mode, email: values.email, fullName: values.fullName ?? "" }
          : { mode, email: values.email },
      )
      if (!result.ok) {
        const fieldErrors = result.error.fieldErrors ?? {}
        let placed = false
        for (const field of ["email", "fullName"] as const) {
          const message = fieldErrors[field]?.[0]
          if (message) {
            form.setError(field, { message })
            placed = true
          }
        }
        setFormError(placed ? null : result.error.message)
        return
      }
      toast.success(
        result.data.demoCode
          ? "Code ready. Demo mode shows it on screen."
          : `Code sent to ${values.email}`,
      )
      onSent(values, result.data)
    })
  })

  return (
    <>
      <h2 className="text-3xl font-semibold">{copy.title}</h2>
      <p className="mt-2 text-muted-foreground">{copy.lead}</p>

      {notice && (
        <p
          role="status"
          className="mt-6 flex gap-2 rounded-xl bg-primary/10 px-4 py-3 text-sm text-foreground"
        >
          <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          {notice}
        </p>
      )}

      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
        {mode === "sign-up" && (
          <Field
            id={`${ids}-name`}
            label="Full name"
            error={errors.fullName?.message}
            input={
              <Input
                id={`${ids}-name`}
                autoComplete="name"
                autoFocus
                className="h-11 rounded-xl px-4 text-base md:text-sm"
                aria-invalid={!!errors.fullName}
                aria-describedby={errors.fullName ? `${ids}-name-error` : undefined}
                {...form.register("fullName")}
              />
            }
          />
        )}
        <Field
          id={`${ids}-email`}
          label="Email"
          error={errors.email?.message}
          input={
            <Input
              id={`${ids}-email`}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoFocus={mode === "sign-in"}
              placeholder="you@example.com"
              className="h-11 rounded-xl px-4 text-base md:text-sm"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? `${ids}-email-error` : undefined}
              {...form.register("email")}
            />
          }
        />

        <FormError message={formError} />

        <Button type="submit" size="lg" className="mt-2 h-11 rounded-xl" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {pending ? "Sending code…" : copy.submit}
        </Button>
      </form>

      {mode === "sign-in" && demoMode && (
        <>
          <div className="my-6 flex items-center gap-4 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 w-full rounded-xl"
            disabled={demoPending}
            onClick={() =>
              startDemo(async () => {
                const result = await startDemoAction()
                if (result && !result.ok) toast.error(result.error.message)
              })
            }
          >
            {demoPending ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Sparkles aria-hidden />
            )}
            Explore the demo account
          </Button>
        </>
      )}

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {mode === "sign-in" ? "New to Stratus? " : "Already have an account? "}
        <Link
          href={mode === "sign-in" ? "/sign-up" : "/sign-in"}
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          {mode === "sign-in" ? "Create an account" : "Sign in"}
        </Link>
      </p>
    </>
  )
}

function CodeStep({
  mode,
  details,
  challenge,
  next,
  onChallenge,
  onBack,
}: {
  mode: Mode
  details: DetailsValues
  challenge: Challenge
  next?: string
  onChallenge: (challenge: Challenge) => void
  onBack: () => void
}) {
  const router = useRouter()
  const labelId = useId()
  const [code, setCode] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [verifying, startVerify] = useTransition()
  const [resending, startResend] = useTransition()
  const [cooldown, setCooldown] = useState(RESEND_SECONDS)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  function verify(value: string) {
    setError(null)
    startVerify(async () => {
      const result = await verifyCodeAction({
        tokenId: challenge.tokenId,
        code: value,
        email: details.email,
        fullName: mode === "sign-up" ? details.fullName : undefined,
        next,
      })
      if (!result.ok) {
        setError(result.error.message)
        setCode("")
        inputRef.current?.focus()
        return
      }
      toast.success(mode === "sign-up" ? "Account created. Welcome to Stratus." : "Signed in")
      router.replace(result.data.redirectTo)
      router.refresh()
    })
  }

  function resend() {
    startResend(async () => {
      const result = await requestCodeAction(
        mode === "sign-up"
          ? { mode, email: details.email, fullName: details.fullName ?? "" }
          : { mode, email: details.email },
      )
      if (!result.ok) {
        toast.error(result.error.message)
        return
      }
      onChallenge(result.data)
      setCode("")
      setError(null)
      setCooldown(RESEND_SECONDS)
      toast.success("New code sent")
    })
  }

  return (
    <>
      <button
        type="button"
        onClick={onBack}
        className="mb-4 -ml-2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Use a different email
      </button>
      <h2 className="text-3xl font-semibold">Check your email</h2>
      <p className="mt-2 text-muted-foreground">
        Enter the 6-digit code we sent to{" "}
        <span className="font-medium [overflow-wrap:anywhere] text-foreground">
          {details.email}
        </span>
        .
      </p>

      {challenge.demoCode && (
        <div className="mt-6 flex items-center justify-between gap-4 rounded-xl border border-[var(--ft-media)]/30 bg-[var(--ft-media)]/10 px-4 py-3 text-sm">
          <p>
            Demo mode doesn&apos;t send email. Your code is{" "}
            <strong className="font-semibold tracking-widest tabular-nums" data-testid="demo-code">
              {challenge.demoCode}
            </strong>
          </p>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setCode(challenge.demoCode!)
              verify(challenge.demoCode!)
            }}
          >
            Use it
          </Button>
        </div>
      )}

      <form
        className="mt-6"
        onSubmit={(e) => {
          e.preventDefault()
          if (code.length === 6) verify(code)
        }}
      >
        <p id={labelId} className="sr-only">
          6-digit code
        </p>
        <InputOTP
          ref={inputRef}
          maxLength={6}
          pattern={REGEXP_ONLY_DIGITS}
          value={code}
          onChange={(value) => {
            setCode(value)
            if (error) setError(null)
          }}
          onComplete={verify}
          autoFocus
          disabled={verifying}
          inputMode="numeric"
          autoComplete="one-time-code"
          aria-labelledby={labelId}
          aria-invalid={!!error}
          containerClassName="justify-center"
        >
          <InputOTPGroup className="gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <InputOTPSlot
                key={i}
                index={i}
                className={cn(
                  "size-12 rounded-xl border text-lg font-semibold first:rounded-l-xl last:rounded-r-xl",
                  error && "border-destructive",
                )}
              />
            ))}
          </InputOTPGroup>
        </InputOTP>

        <FormError message={error} className="mt-4 text-center" />

        <Button
          type="submit"
          size="lg"
          className="mt-6 h-11 w-full rounded-xl"
          disabled={verifying || code.length !== 6}
        >
          {verifying && <Loader2 className="animate-spin" aria-hidden />}
          {verifying ? "Checking code…" : "Verify and continue"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Didn&apos;t get it? Check spam, or{" "}
        <button
          type="button"
          onClick={resend}
          disabled={cooldown > 0 || resending}
          className="font-medium text-primary underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
        >
          {cooldown > 0 ? `resend in ${cooldown}s` : resending ? "sending…" : "send a new code"}
        </button>
      </p>
    </>
  )
}

function Field({
  id,
  label,
  error,
  input,
}: {
  id: string
  label: string
  error?: string
  input: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {input}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

function FormError({ message, className }: { message: string | null; className?: string }) {
  return (
    <p
      role="alert"
      aria-live="assertive"
      className={cn("text-sm text-destructive empty:hidden", className)}
    >
      {message}
    </p>
  )
}
