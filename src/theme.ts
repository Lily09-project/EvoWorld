import "./theme.css";

const key = "EvoWorld-theme";
const root = document.documentElement;
function apply(dark: boolean) {
  root.classList.toggle("dark", dark);
  const button = document.getElementById("theme");
  if (button) {
    button.textContent = dark ? "淺色" : "深色";
    button.title = "切換為" + button.textContent + "模式";
  }
}
function restore() {
  let dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  try {
    const saved = localStorage.getItem(key);
    if (saved !== null) dark = saved === "dark";
  } catch {
    /* Private browsing can block storage. */
  }
  apply(dark);
}
restore();
document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element && event.target.closest("#theme")))
    return;
  const dark = !root.classList.contains("dark");
  apply(dark);
  try {
    localStorage.setItem(key, dark ? "dark" : "light");
  } catch {
    /* Keep in memory. */
  }
});
const observer = new MutationObserver(() => {
  if (document.getElementById("theme")) {
    observer.disconnect();
    apply(root.classList.contains("dark"));
  }
});
if (!document.getElementById("theme"))
  observer.observe(document.body, { childList: true, subtree: true });
