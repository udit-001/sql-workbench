export interface ConfirmDialogElements {
  overlay: HTMLElement;
  title: HTMLElement;
  message: HTMLElement;
  cancelButton: HTMLButtonElement;
  okButton: HTMLButtonElement;
}

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
}

export interface ConfirmDialog {
  ask(request: ConfirmRequest): Promise<boolean>;
  isOpen(): boolean;
  dispose(): void;
}

export function createConfirmDialog(elements: ConfirmDialogElements): ConfirmDialog {
  const { overlay, title, message, cancelButton, okButton } = elements;
  let pending: ((value: boolean) => void) | null = null;
  let opener: HTMLElement | null = null;

  function root(): Document | ShadowRoot {
    return overlay.getRootNode() as Document | ShadowRoot;
  }

  function finish(value: boolean): void {
    if (!pending) return;
    const resolve = pending;
    pending = null;
    overlay.classList.remove("on");
    const returnTo = opener;
    opener = null;
    returnTo?.focus();
    resolve(value);
  }

  function trapTab(event: KeyboardEvent): void {
    const focusables = [cancelButton, okButton].filter(
      (el) => !el.disabled && !el.hidden,
    ) as HTMLElement[];
    if (focusables.length === 0) return;
    const first = focusables[0] as HTMLElement;
    const last = focusables[focusables.length - 1] as HTMLElement;
    const active = root().activeElement as Element | null;
    const inside = active !== null && overlay.contains(active);
    if (event.shiftKey && (!inside || active === first)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (!inside || active === last)) {
      event.preventDefault();
      first.focus();
    }
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!pending) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      finish(false);
      return;
    }
    if (event.key === "Tab") {
      event.stopPropagation();
      trapTab(event);
    }
  };

  const onOverlayClick = (event: MouseEvent): void => {
    if (event.target === overlay) finish(false);
  };
  const onCancel = (): void => finish(false);
  const onConfirm = (): void => finish(true);

  document.addEventListener("keydown", onKeyDown, true);
  overlay.addEventListener("click", onOverlayClick);
  cancelButton.addEventListener("click", onCancel);
  okButton.addEventListener("click", onConfirm);

  function ask(request: ConfirmRequest): Promise<boolean> {
    if (pending) finish(false);
    title.textContent = request.title;
    message.textContent = request.message;
    okButton.textContent = request.confirmLabel;
    opener = (root().activeElement ?? document.activeElement) as HTMLElement | null;
    overlay.classList.add("on");
    cancelButton.focus();
    return new Promise((resolve) => {
      pending = resolve;
    });
  }

  return {
    ask,
    isOpen: () => pending !== null,
    dispose() {
      if (pending) finish(false);
      document.removeEventListener("keydown", onKeyDown, true);
      overlay.removeEventListener("click", onOverlayClick);
      cancelButton.removeEventListener("click", onCancel);
      okButton.removeEventListener("click", onConfirm);
    },
  };
}
