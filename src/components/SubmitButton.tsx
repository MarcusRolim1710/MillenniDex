'use client';

import { useFormStatus } from 'react-dom';

type Props = {
  children: React.ReactNode;
  confirmMessage?: string;
  className?: string;
  pendingLabel?: string;
};

export function SubmitButton({ children, confirmMessage, className, pendingLabel }: Props) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      onClick={(event) => {
        if (confirmMessage && !window.confirm(confirmMessage)) {
          event.preventDefault();
        }
      }}
      className={
        className ??
        'rounded-lg border border-line bg-panel-2 px-3 py-2 text-xs font-semibold text-white transition hover:border-gold/40 disabled:opacity-50'
      }
    >
      {pending ? (pendingLabel ?? 'Aguarde…') : children}
    </button>
  );
}
