import { describe, it, expect, vi } from "vitest";
import { firstAnswer } from "@/lib/hedge";

const after = <T>(ms: number, v: T) => () => new Promise<T>((r) => setTimeout(() => r(v), ms));
const fail = (ms: number) => () => new Promise<never>((_, r) => setTimeout(() => r(new Error("x")), ms));

describe("firstAnswer", () => {
  it("앞이 바로 실패하면 기다리지 않고 다음에 묻는다", async () => {
    const t = Date.now();
    expect(await firstAnswer([fail(5), after(5, "b")], 5_000)).toBe("b");
    expect(Date.now() - t).toBeLessThan(500);
  });

  it("앞이 빠르면 다음에는 묻지 않고, 늦으면 함께 묻고 나머지를 끊는다", async () => {
    const second = vi.fn(after(1, "b"));
    expect(await firstAnswer([after(5, "a"), second], 100)).toBe("a");
    expect(second).not.toHaveBeenCalled();
    let cut = false;
    const slow = (s: AbortSignal) => new Promise<string>(() => s.addEventListener("abort", () => (cut = true)));
    expect(await firstAnswer([slow, after(5, "b")], 10)).toBe("b");
    expect(cut).toBe(true);
  });

  it("모두 실패하면 실패한다", async () => {
    await expect(firstAnswer([fail(1), fail(20), fail(1)], 5)).rejects.toThrow("x");
  });
});
