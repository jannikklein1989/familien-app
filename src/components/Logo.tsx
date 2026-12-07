/** App-Zeichen "Haus mit K" (gleiches Motiv wie das Homescreen-Icon) */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 180 180" aria-hidden="true" className="shrink-0">
      <rect width="180" height="180" rx="44" fill="#C8F031" />
      <path d="M38 86 90 42l52 44v54H38z" fill="#0F5D4C" />
      <path d="M76 72v50M76 100l26-28M84 94l20 28" stroke="#C8F031" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  )
}
