/** Slow-drifting accent blobs + film grain. Purely decorative. */
export default function AnimatedBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className="absolute -left-40 -top-40 h-[540px] w-[540px] transform-gpu animate-blob rounded-full bg-brand/25 blur-3xl dark:bg-brand/[0.13]" />
      <div className="absolute -right-48 top-1/4 h-[500px] w-[500px] transform-gpu animate-blob rounded-full bg-brand-2/20 blur-3xl [animation-delay:-8s] dark:bg-brand-2/[0.10]" />
      <div className="absolute -bottom-48 left-1/3 h-[560px] w-[560px] transform-gpu animate-blob rounded-full bg-amber-300/25 blur-3xl [animation-delay:-15s] dark:bg-amber-500/[0.06]" />
      <div className="noise-overlay" />
    </div>
  );
}
