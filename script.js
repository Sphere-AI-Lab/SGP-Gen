"use strict";

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const menu = document.querySelector("#menu");
const rail = document.querySelector("aside nav");
const links = [...rail.querySelectorAll("a")];
const headings = links.map(link => document.querySelector(link.hash));
const shortcuts = [...document.querySelectorAll(".shortcuts a")];
let current = -1;

function updateContents() {
  const bottom = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  let index = 0;
  headings.forEach((heading, i) => {
    if (bottom || heading.getBoundingClientRect().top <= 124) index = i;
  });
  if (index !== current) {
    document.querySelectorAll("nav a[aria-current]").forEach(a => a.removeAttribute("aria-current"));
    document.querySelectorAll(`aside a[href="${links[index].hash}"], #menu a[href="${links[index].hash}"]`).forEach(a => a.setAttribute("aria-current", "location"));
    const section = shortcuts.findLast(a => headings.indexOf(document.querySelector(a.hash)) <= index);
    section?.setAttribute("aria-current", "location");
    current = index;
  }
  rail.style.setProperty("--marker", `${links[index].offsetTop}px`);
}

addEventListener("scroll", updateContents, { passive: true });
addEventListener("resize", updateContents);
document.fonts.ready.then(updateContents);
document.addEventListener("click", event => {
  if (!menu.contains(event.target) || event.target.closest("a")) menu.open = false;
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && menu.open) {
    menu.open = false;
    menu.querySelector("summary").focus();
  }
});

for (const image of document.querySelectorAll("article figure img")) {
  const link = document.createElement("a");
  link.href = image.src;
  link.target = "_blank";
  link.rel = "noopener";
  image.replaceWith(link);
  link.append(image);
}

const copy = document.querySelector("#copy");
const citation = document.querySelector("#bibtex-content");
let resetCopy;
copy.hidden = false;
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(citation.textContent);
    copy.textContent = "Copied";
  } catch {
    const range = document.createRange();
    range.selectNodeContents(citation);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    copy.textContent = "Selected — copy manually";
  }
  clearTimeout(resetCopy);
  resetCopy = setTimeout(() => { copy.textContent = "Copy"; }, 2300);
};

// Each SVG is an original program embedded in the paper's teaser, in display order.
const groups = [...document.querySelectorAll(".samples")];
const controls = document.querySelector(".gallery-controls");
const promptLine = document.querySelector("#prompt");
const inspector = document.querySelector("#inspector");
const slider = inspector.querySelector("input");
const code = inspector.querySelector("code");
let activeGroup = groups[0];

function replay() {
  if (reducedMotion.matches) return;
  activeGroup.querySelectorAll("svg").forEach((svg, i) => {
    [...svg.children].forEach((shape, j) => {
      shape.getAnimations().forEach(animation => animation.cancel());
      shape.animate([{ opacity: 0 }, { opacity: shape.getAttribute("opacity") || 1 }], {
        duration: 210, delay: i * 85 + j * 590 / svg.childElementCount, fill: "backwards"
      });
    });
  });
}

function inspect(button, index) {
  const svg = button.querySelector("svg").cloneNode(true);
  inspector.querySelector(".drawing").replaceChildren(svg);
  inspector.querySelector("h2").textContent = `${activeGroup.dataset.name} · ${index + 1} / ${activeGroup.childElementCount}`;
  const shapes = [...svg.children];
  slider.max = shapes.length;
  slider.oninput = () => {
    svg.replaceChildren(...shapes.slice(0, slider.valueAsNumber));
    inspector.querySelector("output").value = `${slider.value} / ${slider.max}`;
    // Serialize only the visible elements so the program matches the preview.
    code.textContent = new XMLSerializer().serializeToString(svg).replace(/></g, ">\n<");
    code.parentElement.scrollTop = code.parentElement.scrollHeight;
  };
  slider.value = slider.max;
  inspector.showModal();
  slider.oninput();
  code.parentElement.scrollTop = 0;
}

for (const group of groups) {
  const option = document.createElement("button");
  option.textContent = group.dataset.name;
  option.setAttribute("aria-pressed", group === activeGroup);
  option.onclick = () => {
    activeGroup = group;
    for (const item of groups) item.hidden = item !== group;
    for (const item of option.parentElement.children) item.setAttribute("aria-pressed", item === option);
    promptLine.textContent = `“${group.dataset.prompt}”`;
    replay();
  };
  controls.querySelector("div").append(option);
  [...group.children].forEach((button, index) => {
    button.onclick = () => inspect(button, index);
  });
}
controls.hidden = false;
document.querySelector("#replay").onclick = replay;
if (!location.hash || location.hash === "#top") replay();
