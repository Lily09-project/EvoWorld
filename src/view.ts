const screenButton = document.querySelector<HTMLButtonElement>("#fullscreen")!;
const title = screenButton.querySelector("span")!;
const root = document.documentElement;

function updateView(full: boolean) {
  root.classList.toggle("immersive", full);
  screenButton.setAttribute("aria-pressed", String(full));
  title.textContent = full
    ? "退出"
    : document.fullscreenEnabled
      ? "全螢幕"
      : "專注";
  window.scrollTo(0, 0);
  window.dispatchEvent(new Event("resize"));
}

if (!document.fullscreenEnabled) title.textContent = "專注";
document.addEventListener("fullscreenchange", () =>
  updateView(!!document.fullscreenElement),
);
screenButton.onclick = async () => {
  if (document.fullscreenElement) {
    await document.exitFullscreen();
  } else if (root.classList.contains("immersive")) {
    updateView(false);
  } else {
    try {
      await root.requestFullscreen();
    } catch {
      // Embedded previews and some mobile browsers only allow an in-page view.
      updateView(true);
    }
  }
};
document.addEventListener("keydown", (event) => {
  if (
    event.key === "Escape" &&
    root.classList.contains("immersive") &&
    !document.fullscreenElement &&
    !document.querySelector("dialog[open]")
  ) {
    updateView(false);
    screenButton.focus();
  }
});

document
  .querySelectorAll<HTMLButtonElement>(".view-options [aria-controls]")
  .forEach((button) => {
    const panel = document.getElementById(
      button.getAttribute("aria-controls")!,
    )!;
    button.onclick = () => {
      panel.hidden = !panel.hidden;
      button.setAttribute("aria-expanded", String(!panel.hidden));
      window.dispatchEvent(new Event("resize"));
    };
  });
