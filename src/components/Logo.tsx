/** App-Zeichen "Wir drei unterm Dach" (gleiches Motiv wie das Homescreen-Icon) */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 180 180" aria-hidden="true" className="shrink-0">
      <rect width="180" height="180" rx="44" fill="#FF6B4A" />
      <path d="M34 82 90 40l56 42" stroke="#FFF6EA" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <circle cx="62" cy="86" r="13" fill="#FFF6EA" />
      <rect x="45" y="106" width="34" height="34" rx="17" fill="#FFF6EA" />
      <circle cx="118" cy="86" r="13" fill="#FFF6EA" />
      <rect x="101" y="106" width="34" height="34" rx="17" fill="#FFF6EA" />
      <circle cx="90" cy="110" r="8" fill="#2A0E06" />
      <rect x="79" y="122" width="22" height="22" rx="11" fill="#2A0E06" />
    </svg>
  )
}
