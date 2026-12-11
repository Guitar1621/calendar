interface AppBrandIconProps {
  className?: string;
}

export function AppBrandIcon({ className = 'w-7 h-7' }: AppBrandIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="4" y="4" width="56" height="56" rx="15" fill="#2563EB" />
      <rect x="12" y="16" width="40" height="36" rx="6" fill="#FFFFFF" />
      <path
        d="M12 22C12 18.6863 14.6863 16 18 16H46C49.3137 16 52 18.6863 52 22V27H12V22Z"
        fill="#DBEAFE"
      />
      <rect x="20" y="10" width="4" height="10" rx="2" fill="#FFFFFF" />
      <rect x="40" y="10" width="4" height="10" rx="2" fill="#FFFFFF" />
      <rect x="17" y="32" width="7" height="5.5" rx="1.5" fill="#CBD5E1" />
      <rect x="28.5" y="32" width="7" height="5.5" rx="1.5" fill="#CBD5E1" />
      <rect x="40" y="32" width="7" height="5.5" rx="1.5" fill="#CBD5E1" />
      <rect x="17" y="41" width="7" height="5.5" rx="1.5" fill="#CBD5E1" />
      <rect x="28.5" y="41" width="7" height="5.5" rx="1.5" fill="#CBD5E1" />
      <rect x="39.5" y="40.5" width="8" height="6.5" rx="2" fill="#0EA5E9" />
    </svg>
  );
}
