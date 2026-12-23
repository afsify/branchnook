export function BrandMark() {
  return (
    <svg
      className="bn-demo-brand-svg"
      width="24"
      height="24"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="14" fill="#1E3A2F" />
      <path
        d="M32 46V30M32 30L20 20M32 30L44 20"
        stroke="#E2A454"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="46" r="5.5" fill="#E2A454" />
      <circle cx="20" cy="20" r="5.5" fill="#E2A454" />
      <circle cx="44" cy="20" r="5.5" fill="#E2A454" />
    </svg>
  );
}
