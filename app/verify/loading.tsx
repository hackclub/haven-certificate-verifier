export default function Loading() {
  return (
    <main className="px-4 pt-12 sm:px-12" aria-busy="true">
      <div className="animate-pulse motion-reduce:animate-none">
        <hc-heading level={1} className="block text-left">
          Name:{" "}
          <span
            aria-hidden="true"
            className="inline-block h-[0.85em] w-[8em] max-w-full rounded bg-neutral-500/30 align-middle"
          />
        </hc-heading>
        <div className="mt-2 h-6 w-24 rounded-full bg-neutral-500/30" aria-hidden="true" />
      </div>
      <span className="sr-only" role="status">Verifying certificate</span>
    </main>
  );
}
