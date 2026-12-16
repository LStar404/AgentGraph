window.agentGraphApp = {
  platform: "DeepSeek Harness",
  id: new URLSearchParams(location.search).get("id") || "",
  monitor: false,
  error: "",
  async api(route, body) {
    const result = await fetch("/api/agentgraph", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-AgentGraph-Client": "dsh",
      },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ route, body }),
    });
    const data = await result.json();
    if (!result.ok) throw Error(data.error || "无法读取任务");
    return data;
  },
};
