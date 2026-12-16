import React, { useEffect, useLayoutEffect, useState, useRef } from "react";
import { Waypoints, X, Sun, Moon, Monitor, Plus, GitFork } from "lucide-react";
import { api } from "./model";
import { prefs } from "./host";

export function Theme() {
  const [theme, setTheme] = useState(() => prefs.getItem("theme") || "system");
  useLayoutEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    function apply() {
      document.documentElement.dataset.theme =
        theme === "system"
          ? document.documentElement.dataset.host ||
            (media.matches ? "dark" : "light")
          : theme;
    }
    apply();
    prefs.setItem("theme", theme);
    media.addEventListener("change", apply);
    window.addEventListener("host-theme", apply);
    return () => {
      media.removeEventListener("change", apply);
      window.removeEventListener("host-theme", apply);
    };
  }, [theme]);
  const Icon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  return (
    <label className="theme" title="外观">
      <Icon size={17} />
      <select
        aria-label="外观"
        value={theme}
        onChange={(e) => setTheme(e.target.value)}
      >
        <option value="system">跟随系统</option>
        <option value="light">浅色</option>
        <option value="dark">深色</option>
      </select>
    </label>
  );
}
export function NewProject({
  close,
  created,
}: {
  close?: () => void;
  created: (id: string) => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, input] = useState(""),
    [busy, submit] = useState(false),
    [message, notify] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  async function create(sample: boolean) {
    if (busy) return;
    submit(true);
    notify("");
    try {
      const { id } = await api("projects", {
        name: sample ? "示例 · 算法对照实验" : name.trim(),
        sample,
      });
      await created(id);
      close?.();
    } catch (e) {
      notify(String(e));
    } finally {
      submit(false);
    }
  }
  const form = (
    <form
      className="new-project"
      onSubmit={(e) => {
        e.preventDefault();
        create(false);
      }}
    >
      {close ? (
        <div className="dethead">
          <b>新建项目</b>
          <button type="button" onClick={close} title="关闭">
            <X />
          </button>
        </div>
      ) : (
        <>
          <Waypoints size={36} />
          <h1>开始使用 AgentGraph</h1>
          <p>
            在本机保存任务、检查点和验收记录。要关联代码仓库，可在对应的项目
            会话中说「用 AgentGraph 初始化当前项目」。
          </p>
        </>
      )}
      <label>
        独立项目名称
        <input
          autoFocus
          required
          maxLength={100}
          placeholder="例如，算法优化实验"
          value={name}
          onChange={(e) => input(e.target.value)}
        />
      </label>
      {message && <p role="alert">{message}</p>}
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => create(true)}>
          <GitFork />
          载入示例
        </button>
        <button className="primary" disabled={busy || !name.trim()}>
          <Plus />
          创建项目
        </button>
      </div>
    </form>
  );
  return close ? (
    <dialog className="create" ref={ref} onCancel={close}>
      {form}
    </dialog>
  ) : (
    <div className="welcome">
      <Theme />
      {form}
    </div>
  );
}
