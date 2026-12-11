export default function Logo({ className = "w-6 h-6" }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="7" fill="#0F231F" stroke="#2A4D45" strokeWidth="1" />
      {/* Incident white light ray */}
      <path d="M4.5 17.5L11.2 15.6" stroke="#F4F0E8" strokeWidth="1.6" strokeLinecap="round" />
      {/* Minimalist optical prism */}
      <path
        d="M16 7.5L23.2 22.2H8.8L16 7.5Z"
        stroke="#F4F0E8"
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
      {/* Refracted visible spectrum beams */}
      <path d="M19.4 14.3L27.5 11.6" stroke="#60A5FA" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M20.4 16.5L27.5 16.5" stroke="#34D399" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M21.4 18.7L27.5 21.4" stroke="#E07A5F" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
