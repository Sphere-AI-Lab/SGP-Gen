"use strict";

(() => {
  // The original tables are the only source of scores. Indices include the model column.
  const boards = {
    "object-scene": {
      metrics: { VQA: 9, CLIP: 3, DINO: 6, HPS: 12 },
      splits: { Average: 0, Scene: -2, Object: -1 },
      decimals: 3
    },
    composition: {
      metrics: { Overall: 13, Attribute: 4, Spatial: 8, Numeracy: 12 },
      decimals: 1
    }
  };
  const models = {
    "GPT-4o-mini": ["openai", "GPT", "4o mini", "#939398"],
    "GPT-4o": ["openai", "GPT", "4o", "#707074"],
    "o1-mini": ["openai", "OpenAI", "o1 mini", "#828286"],
    o1: ["openai", "OpenAI", "o1", "#59595c"],
    "o3-mini": ["openai", "OpenAI", "o3 mini", "#48484a"],
    o3: ["openai", "OpenAI", "o3", "#101010"],
    "o4-mini": ["openai", "OpenAI", "o4 mini", "#26262b"],
    "Gemini 2.0 Flash": ["google", "Gemini", "2.0 Flash", "#40ae75"],
    "Gemini 2.5 Flash Preview": ["google", "Gemini", "2.5 Flash", "#137645"],
    "Gemini 2.5 Pro Preview": ["google", "Gemini", "2.5 Pro", "#0b5230"],
    "Claude 3.5 Sonnet": ["claude", "Claude", "3.5 Sonnet", "#eb7166"],
    "Claude 3.7 Sonnet": ["claude", "Claude", "3.7 Sonnet", "#dc5148"],
    "Claude 3.7 Thinking": ["claude", "Claude", "3.7 Think", "#bf3839"],
    "QwQ-32B": ["qwen", "QwQ", "32B", "#e57921"],
    "Qwen-2.5-7B": ["qwen", "Qwen 2.5", "7B", "#f48632"],
    "Qwen-2.5-7B w/ RL (ours)": ["qwen", "Qwen 2.5", "7B + RL", "#e4640e"],
    "DeepSeek-R1": ["deepseek", "DeepSeek", "R1", "#4757dc"]
  };
  const aliases = {
    "Qwen-2.5-7B - RL (Ours)": "Qwen-2.5-7B w/ RL (ours)",
    "Claude 3.7 Sonnet Thinking": "Claude 3.7 Thinking"
  };
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = n => Math.max(0, Math.min(1, n));

  // Invert the time coordinate to match CSS cubic-bezier easing in the rank animation.
  function bezier(x1, y1, x2, y2) {
    const sample = (t, a, b) => 3 * t * (1 - t) * ((1 - t) * a + t * b) + t ** 3;
    return time => {
      if (time <= 0 || time >= 1) return clamp(time);
      let low = 0, high = 1;
      for (let i = 0; i < 16; i++) {
        const mid = (low + high) / 2;
        if (sample(mid, x1, x2) < time) low = mid;
        else high = mid;
      }
      return sample((low + high) / 2, y1, y2);
    };
  }
  const swap = bezier(.2, .95, .28, 1);
  const resize = bezier(.22, 1, .36, 1);
  const fade = bezier(0, 0, .58, 1);

  function axisLimit(maximum, fractional) {
    // Choose round intervals in hundredths for the fractional metrics.
    const scale = fractional ? 100 : 1;
    const max = maximum * scale;
    const step = max <= 10 ? 2 : max <= 25 ? 5 : max <= 50 ? 10 : 20;
    return Math.max(4, Math.ceil(max / step)) * step / scale;
  }

  function sortable(table) {
    const body = table.tBodies[0];
    const headers = [...table.tHead.rows[1].cells];
    if (table.id === "composition-results-table") headers.push(table.tHead.rows[0].lastElementChild);
    headers.forEach((header, i) => {
      const button = document.createElement("button");
      button.textContent = header.textContent;
      header.replaceChildren(button);
      button.onclick = () => {
        const ascending = header.getAttribute("aria-sort") === "descending";
        headers.forEach(th => th.removeAttribute("aria-sort"));
        header.setAttribute("aria-sort", ascending ? "ascending" : "descending");
        for (const group of body.querySelectorAll(".group-header")) {
          const rows = [];
          let row = group.nextElementSibling;
          while (row && !row.classList.contains("group-header")) {
            rows.push(row);
            row = row.nextElementSibling;
          }
          const score = tr => Number(tr.cells[i + 1].textContent);
          rows.sort((a, b) => (score(a) - score(b)) * (ascending ? 1 : -1));
          group.after(...rows);
        }
      };
    });
  }

  function switches(label, values, change) {
    const group = document.createElement("div");
    group.className = "switch";
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", label);
    const highlight = document.createElement("i");
    group.append(highlight);
    function align() {
      const active = group.querySelector("[aria-pressed=true]");
      highlight.style.transform = `translateX(${active.offsetLeft}px)`;
      highlight.style.width = `${active.offsetWidth}px`;
    }
    const observer = new ResizeObserver(() => {
      align();
      highlight.classList.add("ready");
    });
    Object.keys(values).forEach((key, i) => {
      const btn = document.createElement("button");
      btn.textContent = key;
      btn.setAttribute("aria-pressed", i === 0);
      btn.onclick = () => {
        if (btn.getAttribute("aria-pressed") === "true") return;
        group.querySelector("[aria-pressed=true]").setAttribute("aria-pressed", false);
        btn.setAttribute("aria-pressed", true);
        align();
        change(key);
      };
      group.append(btn);
      observer.observe(btn);
    });
    return group;
  }

  function mount(board) {
    const id = board.getAttribute("aria-labelledby");
    const { metrics, splits, decimals } = boards[id];
    const table = board.querySelector("table");
    const chart = board.querySelector(".chart");
    const controls = document.createElement("div");
    controls.className = "controls";
    board.querySelector(".board-head").append(controls);
    chart.innerHTML = `<div class="readout" aria-live="polite"></div>
      <div class="plot-scroll"><div class="stage"><div class="plot" role="group" aria-labelledby="${id}"></div></div></div>`;
    const plot = chart.querySelector(".plot");
    const readout = chart.querySelector(".readout");
    const rows = [...table.querySelectorAll("tbody tr:not(.group-header)")].map(row => {
      const name = row.cells[0].textContent.trim();
      const [brand, primary, version, color] = models[aliases[name] || name];
      const node = document.createElement("div");
      node.className = "column";
      node.style.setProperty("--color", color);
      node.innerHTML = `<div class="bar"><span></span></div>
        <button class="model"><img src="assets/logos/${brand}.svg" width="21" height="21" alt="">
        <strong>${primary}</strong><small>${version}</small></button>`;
      plot.append(node);
      const button = node.querySelector("button");
      const bar = node.querySelector(".bar");
      return { name, color, row, node, button, bar, number: bar.firstChild, x: 0, height: 0, value: 0 };
    });
    plot.parentElement.style.setProperty("--n", rows.length);
    const count = document.createElement("small");
    count.textContent = `${rows.length} models`;
    board.querySelector(".scores summary").append(count);
    let metric = Object.keys(metrics)[0];
    let split = "Average";
    let selected = null;
    let playing = 0;
    let entered = motion.matches;

    function select(item) {
      if (item === selected) return;
      selected?.node.classList.remove("selected");
      selected = item;
      plot.classList.toggle("inspecting", !!item);
      item?.node.classList.add("selected");
      readout.replaceChildren();
      if (!item) return;
      const name = document.createElement("strong");
      name.textContent = item.name;
      name.style.setProperty("--color", item.color);
      readout.append(name);
      for (const [label, index] of Object.entries(splits || metrics)) {
        const entry = document.createElement("span");
        if (label === (splits ? split : metric)) entry.className = "current";
        const score = document.createElement("b");
        score.textContent = item.row.cells[splits ? metrics[metric] + index : index].textContent.trim();
        entry.append(`${label} `, score);
        readout.append(entry);
      }
    }

    // Use the current rendered centers, including horizontal scroll and interrupted moves.
    function probe(event) {
      const bounds = plot.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width * rows.length - .5;
      const nearest = rows.reduce((a, b) => Math.abs(a.x - x) <= Math.abs(b.x - x) ? a : b);
      const top = nearest.bar.getBoundingClientRect().top - (nearest.outside ? 24 : 8) * bounds.height / 360;
      select(event.clientY >= top && event.clientY <= bounds.bottom ? nearest : null);
    }
    plot.addEventListener("pointermove", probe);
    plot.addEventListener("pointerdown", probe);
    plot.addEventListener("pointerleave", e => { if (e.pointerType !== "touch") select(null); });
    plot.addEventListener("pointercancel", () => select(null));
    document.addEventListener("pointerdown", e => { if (!plot.contains(e.target)) select(null); });
    plot.addEventListener("focusout", () => select(null));
    for (const item of rows) {
      item.button.onfocus = () => select(item);
      item.button.onclick = () => select(item);
      item.button.onkeydown = e => {
        if (e.key === "Escape") select(null);
        if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
        e.preventDefault();
        const step = e.key === "ArrowLeft" ? -1 : 1;
        rows.find(other => other.rank === item.rank + step)?.button.focus();
      };
    }

    function draw(intro = false) {
      cancelAnimationFrame(playing);
      select(null);
      const column = metrics[metric] + (splits ? splits[split] : 0);
      const title = splits ? `${metric} · ${split}` : metric;
      const scores = rows.map(item => {
        const raw = item.row.cells[column].textContent.trim();
        return { item, raw, score: Number(raw) };
      }).sort((a, b) => b.score - a.score);
      const ceiling = axisLimit(scores[0].score, !!splits);
      const stagger = Math.min(45, 630 / Math.max(1, rows.length - 1));
      const duration = intro ? 900 : 780;
      const immediate = motion.matches || !entered;
      scores.forEach(({ item, score, raw }, rank) => {
        item.rank = rank;
        item.node.classList.toggle("rising", !intro && item.x > rank);
        item.target = 244 * score / ceiling;
        item.outside = item.target < 38;
        item.bar.classList.toggle("outside", item.outside);
        item.button.setAttribute("aria-label", `${item.name} · ${title} ${raw}`);
        item.startX = intro ? rank : item.x;
        item.startHeight = intro ? 0 : item.height;
        item.startScore = intro ? 0 : item.value;
        item.delay = intro ? rank * stagger : 0;
      });
      const start = performance.now();
      function frame(now) {
        let more = false;
        const progress = immediate ? 1 : clamp((now - start) / duration);
        const horizontal = swap(progress);
        const vertical = resize(progress);
        scores.forEach(({ item, score, raw }, rank) => {
          const elapsed = now - start - item.delay;
          const t = intro && !immediate ? 1 - (1 - clamp(elapsed / duration)) ** 3 : vertical;
          const blend = (from, to) => from + (to - from) * t;
          item.x = item.startX + (rank - item.startX) * horizontal;
          item.height = entered ? blend(item.startHeight, item.target) : 0;
          item.value = blend(item.startScore, score);
          item.node.style.transform = `translateX(${100 * item.x}%)`;
          item.bar.style.setProperty("--height", item.height);
          item.number.textContent = t === 1 ? raw : item.value.toFixed(decimals);
          const alpha = !entered ? 0 : intro && !immediate ? fade((elapsed - 90) / 220) : 1;
          item.number.style.opacity = item.button.style.opacity = alpha;
          more ||= !immediate && elapsed < duration;
        });
        if (more) playing = requestAnimationFrame(frame);
        else {
          // Keep the tab sequence in rank order without moving a focused element.
          if (!plot.contains(document.activeElement)) plot.append(...scores.map(({item}) => item.node));
          playing = 0;
        }
      }
      frame(start);
    }

    function reveal() {
      if (entered) return;
      observer.disconnect();
      entered = true;
      draw(true);
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.intersectionRatio >= .45)) reveal();
    }, { threshold: .45 });
    controls.append(switches("Metric", metrics, key => { metric = key; draw(); }));
    if (splits) controls.append(switches("Examples", splits, key => { split = key; draw(); }));
    board.addEventListener("focusin", reveal);
    controls.addEventListener("click", reveal);
    sortable(table);
    board.querySelector("details").open = false;
    if (!entered) observer.observe(chart.querySelector(".plot-scroll"));
    motion.addEventListener("change", () => {
      if (motion.matches) {
        observer.disconnect();
        entered = true;
        draw();
      }
    });
    draw();
  }

  document.querySelectorAll(".board").forEach(mount);
})();
