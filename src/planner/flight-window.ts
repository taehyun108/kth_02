import { PLAN } from "./assemble";

/**
 * 항공편 시각 → 관광 가능 시간 환산에 쓰는 여유시간(분).
 * ⚠ 조회한 사실이 아니라 계획용 '가정값'이다. 공항·시간대별로 실제와 다를 수 있어
 * 화면에도 (추정)으로 표기한다.
 */
export const FLIGHT_BUFFER = {
  international: {
    AFTER_ARRIVAL: 120, // 입국심사·수하물 60 + 시내 이동 60
    BEFORE_DEPARTURE: 180, // 공항 이동 60 + 출국 수속 120
  },
  domestic: {
    AFTER_ARRIVAL: 60, // 수하물 15 + 시내 이동 45
    BEFORE_DEPARTURE: 120, // 공항 이동 60 + 탑승 수속 60
  },
} as const;

export interface FlightWindow {
  firstDayStartMin?: number;
  lastDayEndMin?: number;
  /** 어떤 가정으로 시간이 제한됐는지 사용자에게 보여줄 안내. */
  notes: string[];
}

/**
 * 사용자가 입력한 현지 도착/출발 시각(HH:MM)으로 그날의 일정 가능 시간을 계산한다.
 * 도착 시각은 여행 첫날, 출발 시각은 마지막 날에만 넘긴다(당일치기는 둘 다).
 */
export function flightWindow(
  flight: { arrival?: string | undefined; departure?: string | undefined },
  domestic: boolean,
): FlightWindow {
  const buffer = domestic ? FLIGHT_BUFFER.domestic : FLIGHT_BUFFER.international;
  const window: FlightWindow = { notes: [] };
  if (flight.arrival) {
    const ready = parseHHMM(flight.arrival) + buffer.AFTER_ARRIVAL;
    window.firstDayStartMin = Math.max(ready, PLAN.DAY_START_MIN);
    window.notes.push(
      `항공편 ${flight.arrival} 도착 → ${clock(ready)} 이후 일정 시작 (${domestic ? "수하물" : "입국심사·수하물"}·시내 이동 ${buffer.AFTER_ARRIVAL}분 추정)`,
    );
  }
  if (flight.departure) {
    const leave = parseHHMM(flight.departure) - buffer.BEFORE_DEPARTURE;
    window.lastDayEndMin = leave;
    window.notes.push(
      `항공편 ${flight.departure} 출발 → ${clock(leave)}까지 일정 종료 (공항 이동·수속 ${buffer.BEFORE_DEPARTURE}분 추정)`,
    );
  }
  return window;
}

function parseHHMM(t: string): number {
  return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
}

/** 자정을 넘나드는 값은 전날/다음 날을 붙여 표기한다. */
function clock(min: number): string {
  const day = min < 0 ? "전날 " : min >= 1440 ? "다음 날 " : "";
  const m = (min + 1440) % 1440;
  return `${day}${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
