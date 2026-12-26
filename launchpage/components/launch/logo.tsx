import { useId } from "react"

/* The Unfold mark: three hinged panels. */
export function Logo({ className }: { className?: string }) {
  /* Each copy needs its own gradients: a hidden copy would otherwise take them with it. */
  const id = useId()
  return (
    <svg className={className} viewBox="72 96 368 352" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#3763da" />
          <stop offset="1" stopColor="#132f88" />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="1" x2="1" y2="0">
          <stop stopColor="#0c1f62" />
          <stop offset="1" stopColor="#2249b8" />
        </linearGradient>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#c9d8ff" />
          <stop offset="1" stopColor="#5d82e6" />
        </linearGradient>
      </defs>
      <path className="leaf-1" d="M72 120l128 48v280L72 400z" fill={`url(#${id}c)`} />
      <path className="leaf-2" d="M200 168l128-72v280l-128 72z" fill={`url(#${id}b)`} />
      <path className="leaf-3" d="M328 96l112 48v280l-112-48z" fill={`url(#${id}a)`} />
    </svg>
  )
}
