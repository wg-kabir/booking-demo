// The phone on the bench stays open for hours, so today's page reloads itself to move the "now"
// line and the countdown. It holds off while anything has been typed.
if (document.querySelector("[data-live]")) {
  const busy = () =>
    document.activeElement?.closest("form") ||
    [...document.querySelectorAll("input, textarea")].some(
      (field) =>
        (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) &&
        field.value !== field.defaultValue,
    );
  setInterval(() => {
    if (document.visibilityState === "visible" && !busy()) location.reload();
  }, 60_000);
}

export {};
