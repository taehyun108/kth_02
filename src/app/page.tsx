import { Agency } from "@/components/agency/Agency";
import { Poster } from "@/components/agency/Poster";
import { addDays } from "@/lib/trip";

// 기본 출발일이 과거로 밀리지 않도록 한 시간마다 다시 만든다.
export const revalidate = 3600;

export default function Home() {
  const defaultStart = addDays(new Date().toISOString().slice(0, 10), 30);

  return (
    <main>
      <header className="bg-[#0a4b56] text-white">
        <div className="mx-auto max-w-6xl px-4 pt-5 pb-10 sm:pb-14">
          <p className="font-bold tracking-tight">TripVerify 여행사</p>
          <div className="items-center justify-between gap-10 lg:flex">
          <div>
          <h1 className="mt-8 text-3xl leading-tight font-bold tracking-tight text-balance sm:mt-10 sm:text-5xl">
            전통 명소부터 요즘 뜨는 곳까지
          </h1>
          <p className="mt-3 max-w-2xl text-white/85 sm:text-lg">
            국내 모든 시·군과 해외 직항 도시 중에 고르면 가는 방법, 하루하루 일정, 예산을 한 번에 짜 드립니다.
          </p>
          <a
            href="#destinations"
            className="mt-6 inline-flex h-12 items-center rounded-md bg-cta px-6 font-bold text-white"
          >
            여행지 고르기
          </a>
          </div>
          <div className="mt-6 hidden shrink-0 gap-3 lg:flex" aria-hidden="true">
            {["osaka-kyoto", "paris", "bangkok"].map((id) => (
              <Poster key={id} id={id} className="h-60 w-32 rounded-lg" />
            ))}
          </div>
          </div>
        </div>
      </header>

      <Agency defaultStart={defaultStart} />

      <footer className="border-t border-line px-4 py-8 pb-32 text-xs text-muted lg:pb-8">
        <div className="mx-auto max-w-6xl space-y-1">
          <p>예약·결제를 대행하지 않습니다. 요금과 운영시간은 출발 전에 각 링크에서 다시 확인해 주세요.</p>
          <p>
            일정 데이터: Open-Meteo, OpenStreetMap, OSRM, frankfurter, Nager.Date, GeoNames, date-holidays. 출처를 확인하지
            못한 값은 표시하지 않습니다.
          </p>
        </div>
      </footer>
    </main>
  );
}
