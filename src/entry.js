// Keep the two themes and input handlers separate, including on offline reload.
if (new URLSearchParams(location.search).has("tutor")) {
  await import("./main.tsx");
} else {
  await import("./battle/game.js");
}
