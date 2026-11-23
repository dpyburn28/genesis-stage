function desktopDialog(message: string, initial?: string): Promise<string | null> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "studio-dialog";
    const form = document.createElement("form");
    form.method = "dialog";
    const label = document.createElement("label");
    label.textContent = message;
    form.append(label);
    let input: HTMLInputElement | undefined;
    if (initial !== undefined) {
      input = document.createElement("input");
      input.type = "text";
      input.value = initial;
      label.append(input);
    }
    const actions = document.createElement("div");
    const cancel = document.createElement("button");
    cancel.type = "submit";
    cancel.value = "cancel";
    cancel.textContent = "Cancel";
    const accept = document.createElement("button");
    accept.type = "submit";
    accept.value = "accept";
    accept.textContent = "OK";
    actions.append(cancel, accept);
    form.append(actions);
    dialog.append(form);
    document.body.append(dialog);
    dialog.addEventListener("close", () => {
      const result = dialog.returnValue === "accept" ? input?.value ?? "" : null;
      dialog.remove();
      resolve(result);
    }, { once: true });
    dialog.showModal();
    if (input) { input.focus(); input.select(); }
    else cancel.focus();
  });
}

export async function promptText(message: string, initial: string): Promise<string | null> {
  return window.genStageDesktop ? desktopDialog(message, initial) : window.prompt(message, initial);
}

export async function confirmAction(message: string): Promise<boolean> {
  return window.genStageDesktop ? (await desktopDialog(message)) !== null : window.confirm(message);
}
