import { useState } from 'react';
import BrandLogo from './BrandLogo';

export default function Footer({ compact = false }) {
  const [currentYear] = useState(() => new Date().getFullYear());

  return (
    <footer
      className={
        compact
          ? 'w-full glass-footer px-4 py-4'
          : 'glass-footer-floating mx-4 sm:mx-6 lg:mx-8 mb-3 lg:mb-4 rounded-2xl px-4 sm:px-6 py-3.5'
      }
    >
      <div
        className={`${
          compact ? 'max-w-7xl mx-auto ' : ''
        }flex flex-col sm:flex-row items-center justify-between gap-3 text-xs`}
      >
        {/* Left: Brand & Copyright */}
        <div className="flex flex-col sm:flex-row items-center gap-1 sm:gap-2.5 text-center sm:text-left">
          <div className="flex items-center gap-2">
            <BrandLogo variant="compact" />
            <span className="text-[#7B8490]">·</span>
            <span className="text-[#5C6672] font-medium">Smart Daily Expense Tracker</span>
          </div>
          <span className="hidden sm:inline text-[#263238]/20">|</span>
          <span className="text-[#7B8490]">
            © {currentYear} FinTrack. All rights reserved.
          </span>
        </div>

        {/* Right: Developer Attribution & Official GitHub Link */}
        <div className="flex flex-wrap items-center justify-center gap-2 text-[#5C6672]">
          <span>Designed &amp; Developed by Rehan.</span>
          <a
            href="https://github.com/mrrehaan09"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Rehan GitHub profile (@mrrehaan09)"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass-btn-secondary text-[#263238] hover:text-[#C85D1A] font-semibold"
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className="w-3.5 h-3.5 shrink-0"
              aria-hidden="true"
            >
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
              />
            </svg>
            <span>@mrrehaan09</span>
          </a>
        </div>
      </div>
    </footer>
  );
}
