/**
 * Line marks for the seven platforms a restaurant can link, drawn on the same 24px grid and 2px stroke as the rest of the
 * console's icons (lucide). They are recognisable outlines, not the platforms' official logos.
 */
const PATHS: Record<string, React.ReactNode> = {
  Facebook: <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />,
  Instagram: (
    <>
      <rect width="20" height="20" x="2" y="2" rx="5.5" />
      <circle cx="12" cy="12" r="4.2" />
      <path d="M17.5 6.5h.01" />
    </>
  ),
  Twitter: (
    <>
      <path d="M4 4l11.7 16H20L8.3 4z" />
      <path d="M4 20l6.8-6.8M13.2 10.8 20 4" />
    </>
  ),
  TikTok: <path d="M10 11.5a4.5 4.5 0 1 0 4 4.47V3c.6 2.7 2.8 4.7 5.5 5" />,
  WhatsApp: (
    <>
      <path d="M3.5 20.5l1.3-4.2A8.9 8.9 0 1 1 8 19.4z" />
      <path d="M9.2 8.6c-.4 0-.9.4-.9 1.3 0 2.3 3.2 5.6 5.8 5.6.9 0 1.4-.6 1.4-1l-.1-.6-1.8-.8-.9.9c-1-.4-2.1-1.4-2.6-2.5l.9-.9-.7-1.8z" />
    </>
  ),
  YouTube: (
    <>
      <path d="M2.5 17a24 24 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.6 49.6 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24 24 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.6 49.6 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
      <path d="m10 15 5-3-5-3z" />
    </>
  ),
  Snapchat: <path d="M12 3c3 0 5 2.2 5 5v2.4l2-.6c.4.8-.3 1.5-1.6 2 .5 1.6 1.9 2.7 3.3 3.1-.8 1-2.2 1.1-3.3 1.3l-.4 1.8c-1.6-.3-2.9.3-5 1.6-2.1-1.3-3.4-1.9-5-1.6l-.4-1.8c-1.1-.2-2.5-.3-3.3-1.3 1.4-.4 2.8-1.5 3.3-3.1-1.3-.5-2-1.2-1.6-2l2 .6V8c0-2.8 2-5 5-5z" />,
};

/** Each platform's own colour, used only on its mark's tile (never as a fill of the console's chrome). */
export const PLATFORM_HUE: Record<string, string> = {
  Facebook: "#1877F2", Instagram: "#C13584", Twitter: "#14171A", TikTok: "#14171A", WhatsApp: "#1FAF55", YouTube: "#E62117", Snapchat: "#E8B600",
};

export function PlatformIcon({ name, className }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      {PATHS[name] ?? <circle cx="12" cy="12" r="9" />}
    </svg>
  );
}
