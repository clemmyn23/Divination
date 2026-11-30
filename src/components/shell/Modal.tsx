import { type ComponentProps, useEffect, useRef } from "react";

/**
 * A dialog that is open when it is told to be. It opens as a modal, so the page behind
 * it cannot be pressed, and closing it any way (its button, Escape) is reported once.
 */
export function Modal({
  open,
  onClose,
  children,
  ...rest
}: { open: boolean; onClose: () => void } & Omit<ComponentProps<"dialog">, "open" | "onClose">) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);
  return (
    <dialog
      ref={ref}
      {...rest}
      onClose={() => {
        // Closed by the page itself (it was told to shut) is not news to whoever told it.
        if (open) {
          onClose();
        }
      }}
    >
      {children}
    </dialog>
  );
}
