"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface VariantOption {
  key: string;
  label: string;
}

export function PrototypeSwitcher({ variants }: { variants: VariantOption[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentKey = searchParams.get("variant") ?? variants[0].key;
  const currentIndex = Math.max(
    0,
    variants.findIndex((v) => v.key === currentKey)
  );
  const current = variants[currentIndex];

  const goTo = (nextIndex: number) => {
    const wrapped = (nextIndex + variants.length) % variants.length;
    const params = new URLSearchParams(searchParams.toString());
    params.set("variant", variants[wrapped].key);
    router.replace(`${pathname}?${params.toString()}`);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft") goTo(currentIndex - 1);
      if (e.key === "ArrowRight") goTo(currentIndex + 1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (process.env.NODE_ENV === "production") return null;

  return (
    <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2">
      <div className="flex items-center gap-2 rounded-full border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 shadow-lg">
        <button
          type="button"
          onClick={() => goTo(currentIndex - 1)}
          aria-label="上一个原型方案"
          className="rounded-full p-1 hover:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-400"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <span className="px-2 font-medium tracking-tight">
          原型 {current.key} · {current.label}
        </span>
        <button
          type="button"
          onClick={() => goTo(currentIndex + 1)}
          aria-label="下一个原型方案"
          className="rounded-full p-1 hover:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-400"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
