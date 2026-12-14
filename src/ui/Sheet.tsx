import {useEffect, useRef, type ReactNode} from 'react';
import {X} from 'lucide-react';

type SheetProps = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  closeLabel?: string;
  busy?: boolean;
};

export function Sheet({title, onClose, children, footer, closeLabel = '关闭面板', busy}: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  return <dialog ref={dialog} className="sheet" aria-label={title}
    onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}
    onClick={e => { if (!busy && e.target === e.currentTarget) onClose(); }}>
    <div className="sheet-content">
      <header>
        <h2>{title}</h2>
        <button type="button" className="icon-button" aria-label={closeLabel} disabled={busy} onClick={onClose}><X size={21}/></button>
      </header>
      <div className="sheet-body">{children}</div>
      {footer && <div className="sheet-footer">{footer}</div>}
    </div>
  </dialog>;
}
