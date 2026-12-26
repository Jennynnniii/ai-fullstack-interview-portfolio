"use client";

import { useEffect, useRef, useState } from "react";
import type { AskResponse, FaultMode } from "@/lib/core/types";
import { AssistantMessage } from "@/components/AssistantMessage";

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  text?: string;
  result?: AskResponse;
}

const SUGGESTED_PROMPTS = [
  {
    title: "七天无理由退货条件",
    query: "七天无理由退货需要满足什么条件？",
    tag: "精准规则",
  },
  {
    title: "PAY-302 支付风控报错",
    query: "客户遇到 PAY-302 错误怎么办？",
    tag: "错误码直查",
  },
  {
    title: "退货后的运费和发票",
    query: "退货后的运费和发票怎么处理？",
    tag: "跨文档综合",
  },
  {
    title: "ERR-201 Checkpoint 失败",
    query: "实时任务报错 ERR-201 怎么排查？",
    tag: "星云数智平台",
  },
  {
    title: "我们平台支持比特币支付吗？",
    query: "我们平台支持比特币支付吗？",
    tag: "拒答验证",
  },
];

export default function ChatHomePage() {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [faultMode, setFaultMode] = useState<FaultMode>("none");
  const [toast, setToast] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("cs_kb_fault_mode") as FaultMode | null;
    if (saved) setFaultMode(saved);

    const onNewChat = () => {
      setTurns([]);
      setInput("");
      inputRef.current?.focus();
    };
    const onFocus = () => inputRef.current?.focus();
    const onFaultChange = (e: Event) => {
      const detail = (e as CustomEvent<FaultMode>).detail;
      setFaultMode(detail ?? "none");
    };

    window.addEventListener("kb-new-chat", onNewChat);
    window.addEventListener("kb-focus-input", onFocus);
    window.addEventListener("kb-fault-mode-change", onFaultChange);
    return () => {
      window.removeEventListener("kb-new-chat", onNewChat);
      window.removeEventListener("kb-focus-input", onFocus);
      window.removeEventListener("kb-fault-mode-change", onFaultChange);
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, loading]);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }

  async function sendQuestion(rawQuery: string) {
    const q = rawQuery.trim();
    if (!q || loading) return;

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: "user",
      text: q,
    };
    setTurns((prev) => [...prev, userTurn]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, faultMode }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error ?? "请求失败");
        return;
      }
      setTurns((prev) => [
        ...prev,
        { id: data.traceId, role: "assistant", result: data },
      ]);
    } catch {
      showToast("网络请求异常，请重试");
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  return (
    <div className="flex-1 flex flex-col">
      {/* 居中聊天流容器 */}
      <div className="flex-1 w-full max-w-[860px] mx-auto px-5 pt-8 pb-36">
        {turns.length === 0 ? (
          <div className="py-12 space-y-8">
            <div className="text-center space-y-2.5">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#006665] text-white text-base font-bold shadow-sm">
                DC
              </div>
              <h1 className="text-2xl font-semibold text-gray-900 tracking-tight">
                有什么可以帮您？
              </h1>
              <p className="text-sm text-gray-500">
                基于生效知识库回答，每条结论附原文引用，查不到时明确拒答
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {SUGGESTED_PROMPTS.map((item) => (
                <button
                  key={item.query}
                  type="button"
                  onClick={() => sendQuestion(item.query)}
                  className="text-left p-4 rounded-xl bg-white border border-gray-200 hover:border-[#006665] hover:shadow-sm transition-all space-y-1.5 group"
                >
                  <div className="text-[11px] font-medium text-[#006665]">
                    {item.tag}
                  </div>
                  <div className="text-[13.5px] font-medium text-gray-800 group-hover:text-[#006665]">
                    {item.title}
                  </div>
                  <div className="text-xs text-gray-400 line-clamp-1">
                    {item.query}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {turns.map((turn) =>
              turn.role === "user" ? (
                <div key={turn.id} className="flex justify-end">
                  <div className="max-w-[78%] rounded-2xl rounded-tr-sm px-4 py-2.5 bg-[#006665] text-white text-[14.5px] leading-[22px] shadow-sm">
                    {turn.text}
                  </div>
                </div>
              ) : turn.result ? (
                <AssistantMessage
                  key={turn.id}
                  result={turn.result}
                  onToast={showToast}
                />
              ) : null
            )}

            {loading && (
              <div className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg bg-[#006665] text-white flex items-center justify-center text-[11px] font-bold shrink-0">
                  AI
                </div>
                <div className="rounded-2xl rounded-tl-sm px-4 py-3 bg-white border border-gray-200 flex items-center gap-2 text-xs text-gray-500">
                  <span className="b-spin" />
                  <span>正在检索生效文档并校验引用…</span>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* 底部固定输入框 */}
      <div className="fixed bottom-0 inset-x-0 bg-gradient-to-t from-[#f7f7f8] via-[#f7f7f8] to-transparent pt-6 pb-4 px-5 z-20">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(input);
          }}
          className="max-w-[860px] mx-auto"
        >
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm focus-within:border-[#006665] focus-within:ring-2 focus-within:ring-[#006665]/15 flex items-center gap-2 pl-4 pr-2 py-2 transition-all">
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="输入客服问题、错误码（PAY-302 / ERR-201）或配置疑问…（⌘K 聚焦）"
              className="flex-1 text-[14.5px] bg-transparent outline-none text-gray-800 placeholder:text-gray-400"
              aria-label="对话输入框"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="h-9 px-4 rounded-xl bg-[#006665] text-white text-sm font-medium hover:bg-[#0a7f7e] disabled:opacity-40 transition-colors shrink-0"
            >
              发送
            </button>
          </div>
          {faultMode !== "none" && (
            <div className="text-center text-[11px] text-amber-700 mt-1.5 mono">
              当前已开启调试故障注入：{faultMode}（可在右上角「调试」切回正常模式）
            </div>
          )}
        </form>
      </div>

      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-gray-900 text-white text-xs px-4 py-2 rounded-full shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
