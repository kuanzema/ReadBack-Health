(function () {
  try {
    var k = "careops-theme";
    var s = localStorage.getItem(k);
    var m = window.matchMedia("(prefers-color-scheme: dark)").matches;
    var r = s === "dark" || ((s === null || s === "system") && m);
    var d = document.documentElement;
    if (r) {
      d.classList.add("dark");
      d.style.colorScheme = "dark";
    } else {
      d.style.colorScheme = "light";
    }
  } catch (e) {}
})();
