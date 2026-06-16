import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from 'react';

interface ToastItem {
  id: number;
  message: string;
}

interface ToastContextValue {
  showToast: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string) => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, message }]);

    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="pointer-events-none fixed left-1/2 top-5 z-[9999] flex w-[90%] max-w-[350px] -translate-x-1/2 flex-col gap-2.5">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="toast-msg pointer-events-auto animate-[slideDown_0.3s_ease-out] rounded-full border-[3px] border-[#7a32a8] bg-[#dca3e8] px-5 py-3 text-center text-sm font-black text-[#7a32a8] shadow-lg"
            dangerouslySetInnerHTML={{ __html: toast.message }}
          />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
