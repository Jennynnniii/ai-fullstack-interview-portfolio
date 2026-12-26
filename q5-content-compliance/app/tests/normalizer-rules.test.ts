import { describe, expect, it } from "vitest";
import { mapNormalizedRangeToOriginal, normalizeWithOffsets } from "@/lib/core/normalizer";
import { runL1Rules } from "@/lib/core/rules";

describe("normalizer and offset map", () => {
  it("strips spaces/separators and maps range back to exact original substring", () => {
    const text = "堪称全 网 第 一 的保湿精华";
    const { normalized, spans } = normalizeWithOffsets(text);
    const idx = normalized.indexOf("全网第一");
    expect(idx).toBeGreaterThanOrEqual(0);
    const orig = mapNormalizedRangeToOriginal(spans, idx, idx + 4);
    expect(orig).not.toBeNull();
    if (orig) {
      expect(text.slice(orig.start, orig.end)).toBe("全 网 第 一");
    }
  });

  it("normalizes fullwidth digits and traditional characters", () => {
    const text = "號稱全·網·第·壹的產品";
    const { normalized } = normalizeWithOffsets(text);
    expect(normalized).toContain("全网第一");
  });
});

describe("L1 rule engine", () => {
  it("catches obfuscated absolute claims and marks them disambiguable", () => {
    const { issues } = runL1Rules("新品全 网 第 一，欢迎了解");
    const hit = issues.find((i) => i.quote === "全 网 第 一");
    expect(hit).toBeDefined();
    expect(hit?.severity).toBe("block");
    expect(hit?.disambiguable).toBe(true);
    expect(hit?.clause.length).toBeGreaterThan(2);
    expect(hit?.explanation.length).toBeGreaterThan(4);
  });

  it("catches medical and financial hard redlines with disambiguable=false", () => {
    const med = runL1Rules("坚持7天彻底治愈敏感肌");
    expect(med.issues[0]?.severity).toBe("block");
    expect(med.issues[0]?.disambiguable).toBe(false);

    const fin = runL1Rules("加入课程稳赚不赔");
    expect(fin.issues[0]?.severity).toBe("block");
    expect(fin.issues[0]?.disambiguable).toBe(false);
  });

  it("skips whitelisted phrases", () => {
    const { issues } = runL1Rules("今晚一起重温电影《最佳拍档》", ["最佳拍档"]);
    expect(issues).toHaveLength(0);
  });
});
