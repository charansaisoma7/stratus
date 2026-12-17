/**
 * The signature backdrop: soft horizontal cloud layers that drift very slowly.
 * Pure CSS, fixed behind the app, disabled under prefers-reduced-motion by the
 * global reduced-motion rule.
 */
export function StrataBackground() {
  const bands = [
    { top: "-8%", height: "38%", color: "var(--strata-1)", duration: "48s" },
    { top: "30%", height: "30%", color: "var(--strata-2)", duration: "64s" },
    { top: "62%", height: "34%", color: "var(--strata-3)", duration: "80s" },
  ]

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {bands.map((band, i) => (
        <div
          key={i}
          className="absolute -inset-x-[10%] rounded-[50%] blur-3xl"
          style={{
            top: band.top,
            height: band.height,
            background: `radial-gradient(ellipse 70% 60% at ${30 + i * 20}% 50%, ${band.color}, transparent 70%)`,
            animation: `strata-drift ${band.duration} ease-in-out ${i * -12}s infinite alternate`,
          }}
        />
      ))}
      {/* Fine grain keeps the gradients from banding on 8-bit displays */}
      <div
        className="absolute inset-0 opacity-[0.035] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  )
}
