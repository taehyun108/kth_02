/**
 * 같은 답을 줄 수 있는 곳들에 차례로 묻는다. 앞이 실패하면 곧바로, 늦으면 waitMs 뒤에 다음을 함께 부르고
 * 가장 먼저 온 답을 쓴다. 답이 오면 나머지 요청은 끊는다. 모두 실패하면 throw.
 */
export function firstAnswer<T>(asks: ((signal: AbortSignal) => Promise<T>)[], waitMs: number): Promise<T> {
  const ctrl = new AbortController();
  return new Promise<T>((resolve, reject) => {
    let next = 0;
    let running = 0;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (end: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      end();
      ctrl.abort();
    };
    const start = () => {
      clearTimeout(timer);
      const ask = asks[next++];
      if (settled || !ask) return;
      running++;
      if (next < asks.length) timer = setTimeout(start, waitMs);
      ask(ctrl.signal).then(
        (v) => finish(() => resolve(v)),
        (e) => {
          running--;
          if (next < asks.length) start();
          else if (running === 0) finish(() => reject(e));
        },
      );
    };
    if (asks.length === 0) reject(new Error("nothing to ask"));
    else start();
  });
}
