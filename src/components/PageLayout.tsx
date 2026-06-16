import { useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';

interface PageLayoutProps {
  children: ReactNode;
  className?: string;
  title?: string;
  backTo?: string;
  showCoins?: boolean;
  coins?: number;
  headerRight?: ReactNode;
}

export default function PageLayout({
  children,
  className = '',
  title,
  backTo,
  showCoins,
  coins = 0,
  headerRight,
}: PageLayoutProps) {
  const navigate = useNavigate();

  return (
    <div
      className={`flex h-[100dvh] w-full justify-center overflow-hidden p-4 ${className}`}
      style={{
        backgroundImage: "url('/fundotela.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
        backgroundAttachment: 'fixed',
        fontFamily: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif",
      }}
    >
      <div className="relative flex h-full w-full max-w-sm flex-col gap-4">
        {(title || backTo || showCoins || headerRight) && (
          <header className="relative mb-2 mt-4 flex min-h-[40px] items-center justify-between">
            {backTo ? (
              <button
                type="button"
                onClick={() => navigate(backTo)}
                className="z-50 flex h-10 w-10 items-center justify-center rounded-full bg-[#dca3e8] text-xl font-black text-[#7a32a8] shadow-md transition-colors hover:bg-[#bc7bd4]"
              >
                ←
              </button>
            ) : (
              <div className="w-10" />
            )}

            {title && (
              <h1 className="pointer-events-none absolute left-1/2 w-full -translate-x-1/2 text-center text-xl font-black text-white drop-shadow-md">
                {title}
              </h1>
            )}

            {headerRight}

            {showCoins && (
              <div className="z-50 flex items-center justify-center gap-1 rounded-full bg-[#dca3e8] px-3 py-1.5 shadow-md">
                <span className="text-sm font-black text-black">{coins}</span>
                <img src="/moedas.png" alt="Moedas" className="h-4 w-4 object-contain drop-shadow-sm" />
              </div>
            )}
          </header>
        )}

        {children}
      </div>
    </div>
  );
}
