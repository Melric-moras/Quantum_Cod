/**
 * Circular-clipped Government of Karnataka emblem from public/images/karnataka-logo.jpeg
 * (zoomed to crop out the outer checkerboard margin) and monochrome CheckMitra shield mark.
 */
export function KarnatakaCrest({
  className = 'h-9 w-9',
  inverted = false,
}: {
  className?: string;
  inverted?: boolean;
}) {
  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full bg-white ${
        inverted ? 'ring-2 ring-[#C99A2E]' : 'ring-1 ring-[#DCE5E9]'
      } ${className}`}
    >
      <img
        src="/images/karnataka-logo.jpeg"
        alt="Government of Karnataka emblem"
        className="h-full w-full scale-[1.72] object-cover object-center"
      />
    </div>
  );
}

export function CheckMitraLogo({
  className = 'h-8 w-8',
  inverted = false,
}: {
  className?: string;
  inverted?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M18 3L31 8.5V18C31 25.4 25.4 30.8 18 33C10.6 30.8 5 25.4 5 18V8.5L18 3Z"
        fill={inverted ? '#1F4258' : '#163244'}
        stroke="#C99A2E"
        strokeWidth="1.5"
      />
      <path
        d="M12.5 18.2L16.3 22L24 14"
        stroke="#C99A2E"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
