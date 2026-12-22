// Everything here is a nicety. The pages work the same without it.

// A second tap while the first is still on its way would book the time, then report it as taken.
const sent = new WeakSet<EventTarget>();
document.addEventListener("submit", (event) => {
  if (!event.target) return;
  if (sent.has(event.target)) event.preventDefault();
  sent.add(event.target);
});
// Coming back with the Back button can restore the page as it was, guard and all.
window.addEventListener("pageshow", (event) => {
  if (event.persisted) window.location.reload();
});

// A print button is only worth showing where script can make it work.
const after = document.querySelector(".c-tag ~ .c-after");
if (after) {
  const print = document.createElement("button");
  print.type = "button";
  print.className = "button plain c-print";
  print.textContent = "Print the tag";
  print.addEventListener("click", () => window.print());
  after.firstElementChild?.after(print);
}

export {};
