import { useId } from 'react';

// The Orbit mark: a crescent "O".
// Keep in step with public/favicon.svg.
export function OrbitLogo({ size = 24 }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={{ flexShrink: 0 }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#6366f1" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${id})`} />
      <path fill="#fff" fillRule="evenodd" d="M32 12a20 20 0 1 0 0 40a20 20 0 1 0 0-40ZM37 19a11.5 11.5 0 1 1 0 23a11.5 11.5 0 1 1 0-23Z" />
    </svg>
  );
}
