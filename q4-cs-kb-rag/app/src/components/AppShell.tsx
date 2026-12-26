"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { FaultMode } from "@/lib/core/types";

const NAV_ITEMS = [
  { href: "/docs", label: "知识库" },
  { href: "/gaps", label: "缺口" },
  { href: "/eval", label: "评测报告" },
];

const FAULT_OPTIONS: Array<{ value: FaultMode; label: string; desc: string }> = [
  { value: "none", label: "正常模式", desc: "正常走检索、生成与守卫校验" },
  {
    value: "hallucinated_citation",
    label: "伪造引用 ID",
    desc: "模拟模型引用未召回片段，验证第③层拦截",
  },
  {
    value: "missing_citation",
    label: "无引用回答",
    desc: "模拟正文不含任何引用，验证第③层降级",
  },
  {
    value: "tampered_quote",
    label: "篡改引文子串",
    desc: "模拟引文非原文连续子串，验证第③层拒答",
  },
  {
    value: "timeout",
    label: "模型超时",
    desc: "模拟上游超时，验证兜底拒答路径",
  },
  {
    value: "provider_error",
    label: "服务异常",
    desc: "模拟上游 503 异常，验证兜底拒答路径",
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [debugOpen, setDebugOpen] = useState(false);
  const [faultMode, setFaultMode] = useState<FaultMode>("none");

  useEffect(() => {
    const saved = window.localStorage.getItem("cs_kb_fault_mode") as FaultMode | null;
    if (saved) setFaultMode(saved);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (pathname !== "/") {
          router.push("/");
          setTimeout(() => {
            window.dispatchEvent(new CustomEvent("kb-focus-input"));
          }, 120);
        } else {
          window.dispatchEvent(new CustomEvent("kb-focus-input"));
        }
      } else if (e.key === "Escape") {
        setDebugOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pathname, router]);

  function handleNewChat() {
    if (pathname !== "/") {
      router.push("/");
    }
    window.dispatchEvent(new CustomEvent("kb-new-chat"));
  }

  function selectFaultMode(next: FaultMode) {
    setFaultMode(next);
    window.localStorage.setItem("cs_kb_fault_mode", next);
    window.dispatchEvent(
      new CustomEvent("kb-fault-mode-change", { detail: next })
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f7f8]">
      <header className="bg-white/95 backdrop-blur border-b border-gray-200 h-14 sticky top-0 z-30">
        <div className="max-w-[1160px] mx-auto px-5 h-full flex items-center justify-between gap-4">
          <Link
            href="/"
            className="flex items-center gap-2 text-gray-900 font-semibold text-[15px]"
          >
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-[#006665] text-white text-[11px] font-bold">
              DC
            </span>
            <span>星云数智知识助手</span>
          </Link>

          <nav className="flex items-center gap-1" aria-label="主导航">
            <button
              type="button"
              onClick={handleNewChat}
              className="px-2.5 py-1.5 rounded-md text-[13px] text-gray-600 hover:text-[#006665] hover:bg-[#e6f4f3] transition-colors"
            >
              新对话
            </button>
            {NAV_ITEMS.map((item) => {
              const active = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-2.5 py-1.5 rounded-md text-[13px] transition-colors ${
                    active
                      ? "bg-[#e6f4f3] text-[#006665] font-medium"
                      : "text-gray-600 hover:text-[#006665] hover:bg-gray-100"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setDebugOpen(true)}
              className={`px-2.5 py-1.5 rounded-md text-[13px] transition-colors inline-flex items-center gap-1.5 ${
                faultMode !== "none"
                  ? "bg-amber-50 text-amber-800 border border-amber-200 font-medium"
                  : "text-gray-600 hover:text-[#006665] hover:bg-gray-100"
              }`}
            >
              <span>调试</span>
              {faultMode !== "none" && (
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500" />
              )}
            </button>
          </nav>
        </div>
      </header>

      <main className="flex-1 flex flex-col">{children}</main>

      {debugOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[1px] flex items-start justify-center pt-24 px-4"
          onClick={() => setDebugOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-gray-200 rounded-xl shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="调试与故障注入"
          >
            <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-gray-900">
                  调试与故障注入
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  仅用于验证第③层引用守卫与异常兜底路径
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDebugOpen(false)}
                className="text-xs text-gray-400 hover:text-gray-700 px-2 py-1"
              >
                关闭
              </button>
            </div>
            <div className="p-4 space-y-2">
              {FAULT_OPTIONS.map((opt) => {
                const selected = faultMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      selectFaultMode(opt.value);
                      setDebugOpen(false);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                      selected
                        ? "border-[#006665] bg-[#e6f4f3]"
                        : "border-gray-200 hover:border-gray-300 bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-medium ${
                          selected ? "text-[#006665]" : "text-gray-800"
                        }`}
                      >
                        {opt.label}
                      </span>
                      <span className="mono text-[11px] text-gray-400">
                        {opt.value}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
