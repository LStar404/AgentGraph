// MCP Apps iframe transport. Only communicate with our embedding host.
(() => {
  let next = 0;
  const pending = new Map();
  const send = (method, params, id) =>
    window.parent.postMessage({ jsonrpc: "2.0", method, params, id }, "*");
  function request(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++next;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error("主程序没有响应"));
      }, 12000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        if (msg.error) reject(Error(msg.error.message));
        else resolve(msg.result);
      });
      send(method, params, id);
    });
  }
  function context(ctx) {
    if (ctx?.theme === "dark" || ctx?.theme === "light") {
      document.documentElement.dataset.host = ctx.theme;
      window.dispatchEvent(new Event("host-theme"));
    }
  }
  const app = (window.agentGraphApp = {
    platform: "Antigravity",
    monitor: document.documentElement.dataset.surface === "monitor",
    id: "",
    error: "",
    async api(route, body) {
      await ready;
      const res = await request("tools/call", {
        name: body ? "graph_view_edit" : "graph_view_data",
        arguments: body ? { route, body } : { route },
      });
      if (res.isError) throw Error(res.content?.[0]?.text || "读取失败");
      return res.structuredContent
        ? res.structuredContent.value
        : JSON.parse(res.content[0].text);
    },
    resize(height) {
      send("ui/notifications/size-changed", { height });
    },
  });
  window.addEventListener("message", (e) => {
    if (e.source !== window.parent || e.data?.jsonrpc !== "2.0") return;
    const m = e.data;
    if (m.method === "ui/notifications/tool-result") {
      app.id = m.params?.structuredContent?.id || "";
      app.error = m.params?.isError
        ? m.params.content?.[0]?.text || "任务未更新"
        : "";
      window.dispatchEvent(new Event("host-project"));
    } else if (m.method === "ui/notifications/host-context-changed")
      context(m.params);
    else if (!m.method && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
  });
  const ready = request("ui/initialize", {
    protocolVersion: "2026-01-26",
    appInfo: { name: "agentgraph", version: "1.5.5" },
    appCapabilities: {},
  }).then((r) => {
    context(r?.hostContext);
    send("ui/notifications/initialized", {});
  });
  ready.catch(() => {
    app.error = "无法连接 Antigravity，请重新打开插件面板";
    window.dispatchEvent(new Event("host-project"));
  });
})();
