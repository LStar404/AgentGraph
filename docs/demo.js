const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const lang = new URLSearchParams(location.search).get("lang");
let zh = lang === "zh" || (lang !== "en" && navigator.language.startsWith("zh"));
const t = (en, cn) => zh ? cn : en;
const translations = all("[data-zh]").map(el => [el, el.textContent]);

// Fictional Tidewatch deliverables in dependency order.
const tasks = [
  {
    title: ["Import readings", "接入观测数据"], needs: [],
    checkpoint: ["All 12 stations connected.", "12 个站点已全部接入。"],
    evidence: ["12 feeds passed schema checks.", "12 路数据均通过格式检查。"],
  },
  {
    title: ["Historical replay", "历史回放"], needs: [0],
    checkpoint: ["Two stations lack timestamps. Replay stopped.", "两个站点缺少时间戳，回放中断。"],
    next: ["Restore timestamps. Calibration can run in parallel. Evaluation needs both.", "补齐时间戳。潮位校准可以同时做，两项都通过才能评估预报。"],
    action: ["Restore timestamps", "补齐时间戳"],
    evidence: ["24 hours replayed for all 12 stations.", "12 个站点均完成 24 小时回放。"],
  },
  {
    title: ["Calibrate tides", "潮位校准"], needs: [0],
    checkpoint: ["All 12 station feeds are available.", "已接入全部 12 个站点。"],
    next: ["Align all tide readings to one datum.", "将所有潮位读数对齐到统一的海平面基准。"],
    action: ["Apply calibration", "应用校准"],
    evidence: ["12 stations aligned to one datum.", "12 个站点已对齐到同一基准。"],
  },
  {
    title: ["Evaluate forecast", "预报误差评估"], needs: [1, 2],
    checkpoint: ["Replay and calibration are complete.", "历史回放与潮位校准已完成。"],
    next: ["Compare the forecast with the replay. Target mean error below 5 cm.", "将预报与回放对比。目标为平均误差低于 5 厘米。"],
    action: ["Evaluate forecast", "评估预报"],
    evidence: ["Mean absolute error was 3.2 cm, below the 5 cm target.", "平均绝对误差为 3.2 厘米，低于 5 厘米目标。"],
  },
];
const nodes = all(".node");
const edges = tasks.flatMap(({needs}, i) => needs.map(n => [n, i]));
const done = new Set([0]);
let selected = 1;
let repoMinute = 0, taskMinute = 1;
function renderActivity() {
  const stale = repoMinute > taskMinute;
  const time = n => String(Math.floor(n / 60 + 9) % 24).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
  const activity = $("#activity");
  activity.dataset.stale = stale;
  activity.textContent = "Codex · Git " + time(repoMinute) + t(" · Tasks ", " · 任务 ") + time(taskMinute)
    + (stale ? t(" · New commit. Check progress. Completion count unchanged.", " · 代码有新提交，请核对进度。完成数未变。") : "");
}
$("#commit").onclick = () => {
  repoMinute = Math.max(repoMinute, taskMinute) + 1;
  renderActivity();
};
const unmet = i => tasks[i].needs.filter(n => !done.has(n));
const state = i => done.has(i) ? "done" : unmet(i).length ? "waiting" : i === 1 ? "blocked" : "ready";
const title = i => t(...tasks[i].title);
const id = i => "TW-0" + (i + 1);
const status = i => ({
  done: t("Complete", "已完成"), blocked: t("Blocked", "受阻"),
  waiting: t("Waiting", "等待依赖"), ready: t("Ready", "可执行"),
})[state(i)];

function drawEdges() {
  if (!$("#edges").clientWidth) return;
  all("#edges path").forEach((path, i) => {
    const [from, to] = edges[i];
    const a = nodes[from], b = nodes[to];
    const x = a.offsetLeft + a.offsetWidth, y = a.offsetTop + a.offsetHeight / 2;
    const end = b.offsetLeft, bottom = b.offsetTop + b.offsetHeight / 2;
    const mid = (x + end) / 2;
    path.setAttribute("d", `M${x} ${y} C${mid + 16} ${y} ${mid - 16} ${bottom} ${end} ${bottom}`);
    path.setAttribute("class", state(from));
  });
}

function render() {
  renderActivity();
  const summary = selected === tasks.length;
  const next = tasks.findIndex((_, i) => !done.has(i));
  const count = done.size + " / " + tasks.length;
  $("#progress").textContent = t(count + " complete", "已完成 " + count);
  all(".bars i").forEach((bar, i) => bar.classList.toggle("filled", i < done.size));
  nodes.forEach((node, i) => {
    node.setAttribute("aria-pressed", i === selected);
    node.dataset.state = state(i);
    const prereqs = tasks[i].needs.map(id).join(" + ");
    node.innerHTML = `<span class="code">${id(i)}</span><strong>${title(i)}</strong>
      <span class="status">${status(i)}</span>
      ${prereqs ? `<small>← ${prereqs}</small>` : ""}`;
  });
  drawEdges();

  const task = tasks[selected];
  const waiting = !summary && unmet(selected);
  const finished = done.has(selected);
  const fields = [];
  let label;
  if (summary) {
    fields.push(...tasks.map((row, i) => [title(i), t(...row.evidence)]));
    label = t("Run again", "再试一次");
  } else {
    const blockedBy = waiting.map(title).join(t(" and ", "、"));
    const checkpoint = blockedBy ? t("Waiting on ", "等待完成") + blockedBy : t(...task.checkpoint);
    fields.push([t("Checkpoint", "检查点"), finished ? t("Completed", "已完成") : checkpoint]);
    const nextStep = waiting.length ? waiting[0] : next;
    const follow = nextStep < 0 ? t("Review evidence", "查看验收证据") : t("Open ", "查看") + title(nextStep);
    let step = finished || blockedBy ? follow : t(...task.next);
    if (!finished && selected === 1 && done.has(2)) {
      step = t("Restore timestamps and replay 24 hours to unlock evaluation.", "补齐时间戳，回放 24 小时数据，就能评估预报。");
    } else if (!finished && selected === 2 && done.has(1)) {
      step = t("Align all tide readings to one datum to unlock evaluation.", "统一潮位基准，就能开始评估预报。");
    }
    fields.push([t("Next step", "下一步"), step]);
    const previous = finished ? selected : [...done].at(-1);
    fields.push([t("Sample evidence", "模拟证据"), id(previous) + " · " + t(...tasks[previous].evidence)]);
    label = finished || blockedBy ? follow : t(...task.action);
  }
  $("#fields").innerHTML = `<h3>${summary ? t("Verification summary", "验收摘要") : title(selected)}</h3>
    <dl>${fields.map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`).join("")}</dl>`;
  $("#action").innerHTML = `<span>${label}</span><span aria-hidden="true">→</span>`;
}

function reset() {
  repoMinute = 0;
  taskMinute = 1;
  done.clear();
  done.add(0);
  selected = 1;
  render();
}
$("#reset").onclick = reset;
$("#action").onclick = () => {
  if (selected === tasks.length) return reset();
  const pending = unmet(selected);
  if (pending.length) selected = pending[0];
  else {
    if (!done.has(selected)) taskMinute = Math.max(repoMinute, taskMinute) + 1;
    done.add(selected);
    selected = tasks.findIndex((_, i) => !done.has(i));
    if (selected < 0) selected = tasks.length;
  }
  render();
};
nodes.forEach((node, i) => node.onclick = () => {
  selected = i;
  render();
});

// A family of illustrative tide curves. The marked point is the second high tide.
for (let k = 12; k >= 0; k--) {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const points = [];
  for (let x = 0; x <= 400; x += 2) {
    const phase = (x - 257 - k * 1.8) * Math.PI / 100;
    const y = 94 + k * 2.4 - (48 - k * 1.4) * Math.cos(phase) + 6 * Math.cos(phase / 2);
    points.push((x + 20) + " " + y.toFixed(2));
  }
  path.setAttribute("d", "M" + points.join("L"));
  path.setAttribute("stroke-width", k ? 1 : 2.5);
  path.setAttribute("opacity", k ? 0.35 - k * 0.02 : 1);
  $("#contours").append(path);
}

$("#tide").removeAttribute("hidden");
const tabs = all("#tabs button");
function selectTab(current) {
  tabs.forEach(tab => {
    const active = tab === current;
    tab.setAttribute("aria-selected", active);
    tab.tabIndex = active ? 0 : -1;
    $("#" + tab.getAttribute("aria-controls")).hidden = !active;
  });
}
$("#tabs").setAttribute("role", "tablist");
tabs.forEach((tab, i) => {
  tab.setAttribute("role", "tab");
  const panel = $("#" + tab.getAttribute("aria-controls"));
  panel.setAttribute("role", "tabpanel");
  panel.setAttribute("aria-labelledby", tab.id);
  panel.tabIndex = 0;
  tab.onclick = () => selectTab(tab);
  tab.onkeydown = event => {
    const target = {ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1}[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = tabs[(target + tabs.length) % tabs.length];
    next.focus();
    selectTab(next);
  };
  const pre = panel.querySelector("pre");
  const button = document.createElement("button");
  button.className = "copy";
  button.setAttribute("aria-live", "polite");
  pre.append(button);
  let timeout;
  button.onclick = async () => {
    const code = pre.querySelector("code");
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = t("Copied", "已复制");
    } catch {
      const selection = window.getSelection();
      selection.selectAllChildren(code);
      button.textContent = t("Copy manually", "请手动复制");
    }
    clearTimeout(timeout);
    timeout = setTimeout(() => button.textContent = t("Copy", "复制"), 3000);
  };
});
selectTab(tabs[0]);
function translate() {
  document.documentElement.lang = zh ? "zh-CN" : "en";
  document.title = t("AgentGraph · Code landed. What’s still blocked?", "AgentGraph · 代码提交了，还有什么没验收？");
  translations.forEach(([el, en]) => el.textContent = t(en, el.dataset.zh));
  $("#lang").textContent = t("中文", "English");
  $("#lang").lang = t("zh-CN", "en");
  $("#guide").href = "https://github.com/makerY666/AgentGraph" + t("/blob/main/docs/english.md", "#readme");
  $("#tabs").setAttribute("aria-label", t("Host", "平台"));
  all(".copy").forEach(button => button.textContent = t("Copy", "复制"));
  $("h1").innerHTML = t("Code landed.<br>What’s still blocked<span>?</span>", "代码提交了，<br>还有什么没验收<span>？</span>");
  render();
}
$("#lang").onclick = () => {
  zh = !zh;
  translate();
};
$("#lang").hidden = $("#tabs").hidden = $("#demo").hidden = false;
translate();
new ResizeObserver(drawEdges).observe($("#graph"));
