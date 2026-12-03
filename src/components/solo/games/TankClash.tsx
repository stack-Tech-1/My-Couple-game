"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { isLevel, newTank, scoreOf, soloRoster, step, type TankEvent, type TankState } from "@/lib/solo/games/tank";
import type { SoloApi } from "../SoloShell";
import { setTankResult } from "../tank/TankDoneTop";
import { TANK_TASTE_SECONDS } from "@/lib/plus/plans";
import { CountOverlay, TankArena, type ArenaDriver } from "@/components/tank/TankArena";
import { TankSideways } from "@/components/tank/TankSideways";

/** Tank Clash on your own: you against three computer tanks, with the rules running on your phone. */
export function TankClash({ api }: { api: SoloApi<TankState> }) {
  const level = isLevel(api.mode) ? api.mode : "medium";
  const state = useRef<TankState>(api.saved ?? newTank(api.seed, level, soloRoster("You"), api.free ? TANK_TASTE_SECONDS : undefined));
  const apiRef = useRef(api);
  apiRef.current = api;
  const [count, setCount] = useState(api.saved ? 0 : 3);
  const counting = useRef(count > 0);
  counting.current = count > 0;
  const ended = useRef(false);

  // Ready, steady, go.
  useEffect(() => {
    if (count <= 0) return;
    const id = setTimeout(() => setCount((n) => n - 1), 650);
    return () => clearTimeout(id);
  }, [count]);

  const driver = useMemo<ArenaDriver>(
    () => ({
      state: () => state.current,
      running: () => !apiRef.current.paused && !counting.current && !state.current.over,
      paused: () => apiRef.current.paused,
      tick: (dt, c) => step(state.current, { 0: { x: c.x, y: c.y, aim: c.shot ? c.shot.aim : c.aim, fire: !!c.shot || c.hold } }, dt),
    }),
    [],
  );

  const onFrame = (s: TankState, _events: TankEvent[]) => {
    apiRef.current.save(s);
    if (s.over && !ended.current) {
      ended.current = true;
      const me = s.tanks[0]!;
      const won = s.winner === me.team;
      setTankResult({ won, draw: s.winner === null, hits: me.hits, kos: me.kos, taste: apiRef.current.free });
      setTimeout(() => {
        apiRef.current.sound(won ? "win" : "lose");
        apiRef.current.end(scoreOf(s, 0), { won, hits: me.hits, kos: me.kos, level: s.level });
      }, 1300);
    }
  };

  return (
    <TankSideways>
      <TankArena driver={driver} meId={0} soundOn={api.soundOn} overlay={<CountOverlay n={count} />} onFrame={onFrame} pauseCtl={api.pause && api.resume ? { pause: api.pause, resume: api.resume } : undefined} />
    </TankSideways>
  );
}
